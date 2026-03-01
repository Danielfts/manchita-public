import { OmitType } from '@nestjs/swagger';
import { User } from '../entities/user.entity';
import { UsersMedals } from 'src/medal/entities/users-medals.entity';
import { Medal } from 'src/medal/entities/medal.entity';

export class AqcuiredMedalDto extends UsersMedals {
  name!: string;
  icon!: string;
}

export class ProfileDto extends OmitType(User, [
  'password',
  'acquiredMedals',
  'chats',
  'games',
]) {
  medals!: AqcuiredMedalDto[];
  aiInteractions!: number;
  points!: number;
}

export class BestMedalDto extends OmitType(Medal, ['chapter'] as const) {}

export class RankingEntryDto {
  position!: number;
  name!: string;
  program!: string;
  points!: number;
  bestMedal!: BestMedalDto | null;
}
