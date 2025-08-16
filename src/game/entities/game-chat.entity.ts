import { Interaction } from 'src/chats/dto/interaction';
import { BaseTimestampsEntity } from 'src/shared';
import { User } from 'src/user/entities/user.entity';
import { Column, Entity, JoinColumn, ManyToOne } from 'typeorm';
import { Game } from './game.entity';
import { Chapter } from 'src/chapter/entities/chapter.entity';

@Entity()
export class GameChat extends BaseTimestampsEntity {
  @Column({ type: 'varchar', length: 255, nullable: true })
  name!: string | null;

  @Column({ type: 'json', default: [], nullable: true })
  thread!: Interaction[];

  @Column({ type: 'uuid', name: 'user_id' })
  userId!: string;

  @Column({ type: 'uuid', name: 'game_id' })
  gameId!: string;

  @Column({ type: 'uuid', name: 'chapter_id' })
  chapterId: string | undefined;

  @ManyToOne(() => User, (user) => user.chats)
  @JoinColumn({ name: 'user_id' })
  user!: User;

  @ManyToOne(() => Game) // (game) => game.chats)
  @JoinColumn({ name: 'game_id' })
  game!: Game;

  @ManyToOne(() => Chapter) // (game) => game.chats)
  @JoinColumn({ name: 'chapter_id' })
  chapter!: Chapter;
}
