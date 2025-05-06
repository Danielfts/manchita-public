import { Entity, Column } from 'typeorm';
import { BaseTimestampsEntity } from '../../shared';

@Entity({ name: 'chats' })
export class Chat extends BaseTimestampsEntity {
  @Column({ type: 'varchar', length: 255 })
  name!: string;
  @Column({ type: 'uuid' })
  userId!: string;
}
