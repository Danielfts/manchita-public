import { BaseTimestampsEntity } from 'src/shared';
import { Column, Entity, ManyToOne, JoinColumn } from 'typeorm';
import { Chapter } from 'src/chapter/entities/chapter.entity';

@Entity()
export class Medal extends BaseTimestampsEntity {
  @Column()
  name!: string;

  @Column()
  icon!: string;

  @Column({ name: 'chapter_id' })
  chapterId!: number;

  @ManyToOne(() => Chapter)
  @JoinColumn({ name: 'chapter_id' })
  chapter!: Chapter;
}
