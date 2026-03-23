import { BaseTimestampsEntity } from 'src/shared';
import { Column, Entity } from 'typeorm';

@Entity()
export class Chapter extends BaseTimestampsEntity {
  @Column({ type: 'smallint', default: 1 })
  story!: number;

  @Column({ type: 'smallint' })
  index!: number;

  @Column({ type: 'varchar', length: 255, default: '' })
  shortTitle!: string;

  @Column({ type: 'varchar', length: 255 })
  title!: string;

  @Column({ type: 'varchar', length: 255, nullable: true, default: null })
  subtitle!: string | null;

  @Column({ type: 'varchar', length: 255, nullable: true, default: null })
  image!: string | null;

  @Column({ type: 'jsonb', default: [10, 5] })
  pointAwards!: number[];
}
