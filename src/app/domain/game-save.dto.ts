import BaseTimestampsDto from './base-timestamps.dto';
import { Interaction } from './chat-detail.dto';

interface GameChatDto extends BaseTimestampsDto {
  id: string;
  thread: Interaction[];
  gameId: string;
  chapterId: string;
}

interface GameSaveDTO extends BaseTimestampsDto {
  id: string;
  story: number;
  name: string;
  userId: string;
  chats: GameChatDto[];
}
export default GameSaveDTO;
export { GameChatDto };
