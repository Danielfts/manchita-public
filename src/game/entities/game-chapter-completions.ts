import { BaseTimestampsEntity } from 'src/shared';
import { Column, Entity, Index, JoinColumn, ManyToOne } from 'typeorm';
import { Game } from './game.entity';
import { Chapter } from 'src/chapter/entities/chapter.entity';

@Entity()
@Index(['gameId', 'chapterId'], { unique: true })
export class GameChapterCompletions extends BaseTimestampsEntity {
  @Column({ type: 'uuid', name: 'game_id' })
  gameId!: string;

  @Column({ type: 'uuid', name: 'chapter_id' })
  chapterId: string | undefined;

  @ManyToOne(() => Game, (game) => game.chats, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'game_id' })
  game!: Game;

  @ManyToOne(() => Chapter)
  @JoinColumn({ name: 'chapter_id' })
  chapter!: Chapter;
}
