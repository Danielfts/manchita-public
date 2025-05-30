import { Chat } from 'src/chats/entities/chat.entity';
import { BaseTimestampsEntity } from 'src/shared';
import { Column, Entity, OneToMany } from 'typeorm';

@Entity()
export class User extends BaseTimestampsEntity {
  @Column({ type: 'varchar', length: 255 })
  ldapUsername!: string;

  @Column({ type: 'varchar', length: 255 })
  givenName!: string;

  @Column({ type: 'varchar', length: 255 })
  lastName!: string;

  @Column({ type: 'varchar', length: 511 })
  password!: string;

  @OneToMany(() => Chat, (chat) => chat.users)
  chats!: Chat[];
}
