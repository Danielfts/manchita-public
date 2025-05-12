import BaseTimestampsDto from './base-timestamps.dto';

class MedalDto extends BaseTimestampsDto {
  name!: string;
  dateAcquired!: Date;
}

export default MedalDto;
