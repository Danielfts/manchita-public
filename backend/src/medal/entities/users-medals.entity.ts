import {
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryColumn,
} from 'typeorm';
import { Medal } from './medal.entity';
import { User } from 'src/user/entities/user.entity';

@Entity()
@Index(['userId', 'medalId'], { unique: true })
export class UsersMedals {
  @PrimaryColumn({ name: 'user_id', type: 'uuid' })
  userId!: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user!: User;

  @PrimaryColumn({ name: 'medal_id', type: 'uuid' })
  medalId!: string;

  @ManyToOne(() => Medal)
  @JoinColumn({ name: 'medal_id' })
  medal!: Medal;

  @CreateDateColumn()
  dateAcquired!: Date;
}
