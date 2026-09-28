import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { User } from 'src/user/entities/user.entity';
import { toContentOwner } from 'src/user/dto/content-owner.dto';
import { SupervisionService } from 'src/user/supervision.service';
import { ALL_AREAS, ALL_VIEWS, AppArea, AppView, areaOfView } from './app-view';
import { ViewActivitySession } from './entities/view-activity-session.entity';
import { ActivitySummaryDto } from './dto/activity-summary.dto';

/** A gap longer than this ends the current stretch and starts a new one. */
export const ACTIVITY_TTL_SECONDS = 60 * 5;

@Injectable()
export class ActivityService {
  constructor(
    @InjectRepository(ViewActivitySession)
    private readonly repo: Repository<ViewActivitySession>,
    @InjectRepository(User)
    private readonly userRepository: Repository<User>,
    private readonly supervision: SupervisionService,
  ) {}

  private getSecondsDifference(date1: Date, date2: Date): number {
    return Math.floor(Math.abs(date2.getTime() - date1.getTime()) / 1000);
  }

  /**
   * Records a heartbeat. The elapsed time since the last ping on the same view
   * is what gets credited, so the stored total tracks real presence rather than
   * the number of pings — changing the heartbeat interval does not change it.
   */
  async recordPing(userId: string, view: AppView): Promise<void> {
    const now = new Date();
    const latest = await this.repo.findOne({
      where: { userId, view },
      order: { lastSeenAt: 'DESC' },
    });

    if (latest !== null) {
      const gap = this.getSecondsDifference(now, latest.lastSeenAt);
      if (gap <= ACTIVITY_TTL_SECONDS) {
        latest.totalActiveSeconds = (
          BigInt(latest.totalActiveSeconds) + BigInt(gap)
        ).toString();
        latest.lastSeenAt = now;
        await this.repo.save(latest);
        return;
      }
    }

    // Gap exceeded threshold or no previous row: start a new continuous stretch
    const session = this.repo.create({
      userId,
      view,
      startedAt: now,
      lastSeenAt: now,
      totalActiveSeconds: '0',
    });
    await this.repo.save(session);
  }

  /** The signed-in user reading their own numbers. */
  async getSummary(userId: string): Promise<ActivitySummaryDto> {
    return this.buildSummary(userId);
  }

  /**
   * A ROOT/ADMIN reading someone else's numbers. The rank check is part of the
   * lookup, so a user the actor may not supervise 404s rather than 403s — the
   * same rule the journal and conversation browsers follow.
   *
   * @throws ForbiddenException - If the actor supervises nobody
   * @throws EntityNotFoundError - If no visible user has that id
   */
  async getSummaryForActor(
    targetUserId: string,
    actorId: string,
  ): Promise<ActivitySummaryDto> {
    const roles = await this.supervision.resolveSupervisedRoles(actorId);
    const owner = await this.userRepository.findOneOrFail({
      where: { id: targetUserId, role: In(roles) },
    });
    return {
      ...(await this.buildSummary(owner.id)),
      owner: toContentOwner(owner),
    };
  }

  /**
   * Totals are summed in Postgres rather than by loading every stretch: the
   * table keeps one row per continuous visit, so a single user accumulates far
   * more rows than a summary has buckets.
   */
  private async buildSummary(userId: string): Promise<ActivitySummaryDto> {
    const rows = await this.repo
      .createQueryBuilder('activity')
      .select('activity.view', 'view')
      .addSelect('SUM(activity.totalActiveSeconds)', 'seconds')
      .addSelect('MAX(activity.lastSeenAt)', 'lastSeenAt')
      .where('activity.userId = :userId', { userId })
      .groupBy('activity.view')
      .getRawMany<{
        view: string;
        seconds: string;
        lastSeenAt: Date | string;
      }>();

    const views = Object.fromEntries(
      ALL_VIEWS.map((view) => [view, 0]),
    ) as Record<AppView, number>;
    const areas = Object.fromEntries(
      ALL_AREAS.map((area) => [area, 0]),
    ) as Record<AppArea, number>;

    let totalSeconds = 0;
    let lastActiveAt: Date | null = null;

    for (const row of rows) {
      const seconds = Number(row.seconds ?? 0);
      totalSeconds += seconds;
      areas[areaOfView(row.view)] += seconds;
      // Views retired from the enum keep their rows but have no bucket to land
      // in; their time still counts towards the total and their area.
      if (row.view in views) views[row.view as AppView] += seconds;

      const seen = row.lastSeenAt ? new Date(row.lastSeenAt) : null;
      if (seen !== null && (lastActiveAt === null || seen > lastActiveAt)) {
        lastActiveAt = seen;
      }
    }

    return { userId, totalSeconds, lastActiveAt, areas, views };
  }
}
