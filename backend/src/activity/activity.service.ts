import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import {
  AppMode,
  ModeActivitySession,
} from './entities/mode-activity-session.entity';

const ACTIVITY_TTL = 60 * 5; // 5 minutes – gap larger than this starts a new interval

@Injectable()
export class ActivityService {
  constructor(
    @InjectRepository(ModeActivitySession)
    private readonly repo: Repository<ModeActivitySession>,
  ) {}

  private getSecondsDifference(date1: Date, date2: Date): number {
    return Math.floor(Math.abs(date2.getTime() - date1.getTime()) / 1000);
  }

  async recordPing(userId: string, mode: AppMode): Promise<void> {
    const now = new Date();
    const latest = await this.repo.findOne({
      where: { userId, mode },
      order: { lastSeenAt: 'DESC' },
    });

    if (latest !== null) {
      const gap = this.getSecondsDifference(now, latest.lastSeenAt);
      if (gap <= ACTIVITY_TTL) {
        latest.totalActiveSeconds = (
          BigInt(latest.totalActiveSeconds) + BigInt(gap)
        ).toString();
        latest.lastSeenAt = now;
        await this.repo.save(latest);
        return;
      }
    }

    // Gap exceeded threshold or no previous row: start a new continuous interval
    const session = this.repo.create({
      userId,
      mode,
      startedAt: now,
      lastSeenAt: now,
      totalActiveSeconds: '0',
    });
    await this.repo.save(session);
  }

  async getModeSummary(
    userId: string,
  ): Promise<Record<AppMode, number> & { userId: string }> {
    const rows = await this.repo.find({ where: { userId } });
    const totals: Record<AppMode, bigint> = {
      [AppMode.QNA]: 0n,
      [AppMode.GUIDE]: 0n,
      [AppMode.EXPLORE]: 0n,
    };
    for (const row of rows) {
      totals[row.mode] += BigInt(row.totalActiveSeconds);
    }
    return {
      userId,
      [AppMode.QNA]: Number(totals[AppMode.QNA]),
      [AppMode.GUIDE]: Number(totals[AppMode.GUIDE]),
      [AppMode.EXPLORE]: Number(totals[AppMode.EXPLORE]),
    };
  }
}
