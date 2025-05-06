import BaseTimestampsDto from './base-timestamps.dto';

class ChatSessionDTO extends BaseTimestampsDto {
  id!: string;
  name!: string;
  userId!: string;
}
export default ChatSessionDTO;
