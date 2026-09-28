import { BaseTimestampsEntity } from 'src/shared';
import { User } from 'src/user/entities/user.entity';
import { Column, Entity, Index, JoinColumn, ManyToOne } from 'typeorm';

/**
 * FROZEN ARCHIVE — nothing reads or writes this table any more.
 *
 * It holds what the retired request-driven tracker recorded: one row per user,
 * carrying the total seconds inferred from the gaps between their API calls.
 * That approach was replaced by the heartbeat tracker in `src/activity`, which
 * measures presence per view instead of guessing it from request timing.
 *
 * The class stays declared, and stays registered in `AppModule`'s
 * `TypeOrmModule.forFeature`, for one reason: `synchronize` is on whenever
 * `NODE_ENV=development`, and TypeORM drops any table it no longer knows about.
 * Deleting this file would take the archive with it on the next boot. Leave it
 * until the rows have been exported and you have decided to drop the table by
 * hand.
 */
@Entity()
export class Session extends BaseTimestampsEntity {
  @Index()
  @Column({ type: 'uuid', name: 'user_id' })
  userId!: string;

  @Column({ type: 'varchar', length: 255 })
  ldapUsername!: string;

  @Column({ type: 'varchar', length: 255 })
  givenName!: string;

  @Column({ type: 'varchar', length: 255 })
  lastName!: string;

  @Column({ type: 'bigint' })
  totalActiveSeconds!: string;

  @ManyToOne(() => User, (user) => user.sessions, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user!: User;
}
