import { BaseTimestampsEntity } from 'src/shared';
import { User } from 'src/user/entities/user.entity';
import { Column, Entity, JoinColumn, ManyToOne, OneToMany } from 'typeorm';
import { GameChat } from './game-chat.entity';
import { GameChapterCompletions } from './game-chapter-completions';

@Entity()
export class Game extends BaseTimestampsEntity {
  @Column({ type: 'varchar', length: 255, nullable: true })
  name!: string | null;

  @Column({ type: 'timestamp', nullable: true })
  unlockedStory2At!: Date | null;

  /** Set the first time chapter 20 is completed; null while Thesina is unfinished. */
  @Column({ type: 'timestamp', nullable: true })
  completedStory2At!: Date | null;

  @Column({ type: 'uuid', name: 'user_id' })
  userId!: string;

  @ManyToOne(() => User, (user) => user.chats, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user!: User;

  @OneToMany(() => GameChat, (gameChat) => gameChat.game, {})
  chats!: GameChat[];

  @OneToMany(
    () => GameChapterCompletions,
    (completedChapter) => completedChapter.game,
  )
  completedChapters!: GameChapterCompletions[];

  @Column({ type: 'integer', default: 0 })
  points!: number;

  @Column({ type: 'jsonb', default: {} })
  journal!: Record<string, unknown>;

  @Column({ type: 'jsonb', default: {} })
  persistentState!: Record<string, unknown>;

  @Column({ type: 'jsonb', default: '[]' })
  mofidTransactions!: Array<{
    amount: number;
    reason: string;
    timestamp: number;
  }>;
}
