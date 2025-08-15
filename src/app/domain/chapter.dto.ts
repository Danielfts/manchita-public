import BaseTimestampsDto from './base-timestamps.dto';

export default interface Chapter extends BaseTimestampsDto {
  id: string;
  index: number;
  title: string;
  subtitle: string | null;
  image: string | null;
}
