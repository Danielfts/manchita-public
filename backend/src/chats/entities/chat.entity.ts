import { Entity, Column, ManyToOne, JoinColumn } from 'typeorm';
import { BaseTimestampsEntity } from '../../shared';
import { User } from 'src/user/entities/user.entity';
import { Interaction } from '../dto/interaction';

@Entity({ name: 'chats' })
export class Chat extends BaseTimestampsEntity {
  @Column({ type: 'varchar', length: 255, nullable: true })
  name!: string | null;

  @Column({ type: 'json', default: [], nullable: true })
  thread!: Interaction[];

  @Column({ type: 'uuid', name: 'user_id' })
  userId!: string;

  @ManyToOne(() => User, (user) => user.chats, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user!: User;
}
