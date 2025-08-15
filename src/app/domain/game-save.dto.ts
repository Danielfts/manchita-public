import BaseTimestampsDto from './base-timestamps.dto';

interface GameSaveDTO extends BaseTimestampsDto {
  id: string;
  name: string;
  userId: string;
}
export default GameSaveDTO;
