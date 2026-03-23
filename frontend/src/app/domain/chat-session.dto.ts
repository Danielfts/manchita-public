import BaseTimestampsDto from './base-timestamps.dto';

class ChatSessionDTO extends BaseTimestampsDto {
  name!: string;
  userId!: string;
}
export default ChatSessionDTO;
