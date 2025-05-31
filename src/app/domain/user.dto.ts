import BaseTimestampsDto from './base-timestamps.dto';
import MedalDto from './medal.dto';

class UserDto extends BaseTimestampsDto {
  ldapUsername!: string;
  givenName!: string;
  lastName!: string;
  email!: string;
  program!: string;
  semester!: string;
  aiInteractions!: number;
  imageUrl!: string | null;
  medals!: Array<MedalDto>;
}

export default UserDto;
