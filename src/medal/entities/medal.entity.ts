import { BaseTimestampsEntity } from 'src/shared';
import { Column, Entity } from 'typeorm';

@Entity()
export class Medal extends BaseTimestampsEntity {
  @Column()
  name!: string;
}
