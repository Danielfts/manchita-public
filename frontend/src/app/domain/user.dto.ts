import BaseTimestampsDto from './base-timestamps.dto';
import MedalDto from './medal.dto';

export enum UserRole {
  ROOT = 'ROOT',
  ADMIN = 'ADMIN',
  USER = 'USER',
}

class UserDto extends BaseTimestampsDto {
  ldapUsername!: string;
  givenName!: string;
  lastName!: string;
  email!: string;
  program!: string;
  semester!: string;
  aiInteractions!: number;
  points!: number;
  imageUrl!: string | null;
  medals!: Array<MedalDto>;
  role!: UserRole;
}

export default UserDto;
