import { BaseTimestampsEntity } from 'src/shared';
import { User } from 'src/user/entities/user.entity';
import { Column, Entity, Index, JoinColumn, ManyToOne } from 'typeorm';

export enum AppMode {
  QNA = 'QNA',
  GUIDE = 'GUIDE',
  EXPLORE = 'EXPLORE',
}

@Entity()
export class ModeActivitySession extends BaseTimestampsEntity {
  @Index()
  @Column({ type: 'uuid', name: 'user_id' })
  userId!: string;

  @Column({ type: 'enum', enum: AppMode })
  mode!: AppMode;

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
