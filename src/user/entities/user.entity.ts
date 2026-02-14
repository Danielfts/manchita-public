import { Chat } from 'src/chats/entities/chat.entity';
import { UsersMedals } from 'src/medal/entities/users-medals.entity';
import { BaseTimestampsEntity } from 'src/shared';
import { Column, Entity, OneToMany } from 'typeorm';

export enum UserRole {
  ROOT = 'ROOT',
  ADMIN = 'ADMIN',
  USER = 'USER',
}

@Entity()
export class User extends BaseTimestampsEntity {
  @Column({ type: 'varchar', length: 255 })
  ldapUsername!: string;

  @Column({
    type: 'enum',
    enum: UserRole,
    default: UserRole.USER,
  })
  role!: UserRole;

  @Column({ type: 'varchar', length: 255 })
  givenName!: string;

  @Column({ type: 'varchar', length: 255 })
  lastName!: string;

  @Column({ type: 'varchar', length: 255 })
  email!: string;

  @Column({ type: 'varchar', length: 255 })
  program!: string;

  @Column({ type: 'integer' })
  semester!: number;

  @Column({ type: 'varchar', length: 511 })
  password!: string;

  @Column({ type: 'varchar', length: 255, nullable: true })
  imageUrl!: string | null;

  @OneToMany(() => Chat, (chat) => chat.user)
  chats!: Chat[];

  @OneToMany(() => UsersMedals, (userMedal) => userMedal.user)
  acquiredMedals!: UsersMedals[];
}
