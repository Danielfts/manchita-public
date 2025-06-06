import { Entity, Column, ManyToOne, JoinColumn } from 'typeorm';
import { BaseTimestampsEntity } from '../../shared';
import { User } from 'src/user/entities/user.entity';

@Entity({ name: 'chats' })
export class Chat extends BaseTimestampsEntity {
  @Column({ type: 'varchar', length: 255 })
  name!: string;
  @Column({ type: 'uuid', name: 'user_id' })
  userId!: string;

  @ManyToOne(() => User, (user) => user.chats)
  @JoinColumn({ name: 'user_id' })
  users!: User;
}
