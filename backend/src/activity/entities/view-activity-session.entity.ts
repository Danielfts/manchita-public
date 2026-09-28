import { BaseTimestampsEntity } from 'src/shared';
import { User } from 'src/user/entities/user.entity';
import { Column, Entity, Index, JoinColumn, ManyToOne } from 'typeorm';
import { AppView } from '../app-view';

/**
 * Values the pre-view tracker wrote into `mode`. Nothing writes them any more,
 * but the enum has to stay so TypeORM keeps the column's Postgres enum type
 * instead of dropping it out from under the archived rows.
 *
 * @deprecated Superseded by {@link AppView}; see `backend/sql/activity-views.sql`
 * for how these three values were mapped onto view ids.
 */
export enum AppMode {
  QNA = 'QNA',
  GUIDE = 'GUIDE',
  EXPLORE = 'EXPLORE',
}

/**
 * One continuous stretch of time a user spent on one view.
 *
 * A ping within {@link ACTIVITY_TTL_SECONDS} of the row's `lastSeenAt` extends
 * that row; a longer gap opens a new one, so the table keeps full per-session
 * detail rather than a running total.
 *
 * The table name lags the class on purpose: these rows predate the move from
 * three hard-coded modes to per-view tracking, and renaming the table would
 * strand the history that was migrated into it.
 */
@Entity('mode_activity_session')
@Index(['userId', 'view'])
export class ViewActivitySession extends BaseTimestampsEntity {
  @Index()
  @Column({ type: 'uuid', name: 'user_id' })
  userId!: string;

  /**
   * Which screen the time was spent on. Named `app_view` in the database
   * because `view` is a reserved word in SQL and would need quoting in every
   * hand-written query.
   */
  @Column({
    type: 'varchar',
    length: 64,
    name: 'app_view',
    default: AppView.UNKNOWN,
  })
  view!: AppView;

  /** @deprecated Legacy column, read-only. Kept so the archived rows survive. */
  @Column({ type: 'enum', enum: AppMode, nullable: true })
  mode!: AppMode | null;

  @Column({ type: 'timestamp with time zone', name: 'started_at' })
  startedAt!: Date;

  @Column({ type: 'timestamp with time zone', name: 'last_seen_at' })
  lastSeenAt!: Date;

  @Column({ type: 'bigint', name: 'total_active_seconds' })
  totalActiveSeconds!: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user!: User;
}
