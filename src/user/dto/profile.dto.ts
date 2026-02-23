import { OmitType } from '@nestjs/swagger';
import { User } from '../entities/user.entity';
import { UsersMedals } from 'src/medal/entities/users-medals.entity';

export class AqcuiredMedalDto extends UsersMedals {
  name!: string;
  icon!: string;
}

export class ProfileDto extends OmitType(User, [
  'password',
  'acquiredMedals',
  'chats',
]) {
  medals!: AqcuiredMedalDto[];
  aiInteractions!: number;
}
