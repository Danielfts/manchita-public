import BaseTimestampsDto from './base-timestamps.dto';

class MedalDto extends BaseTimestampsDto {
  name!: string;
  icon!: string;
  dateAcquired!: Date;
}

export default MedalDto;
