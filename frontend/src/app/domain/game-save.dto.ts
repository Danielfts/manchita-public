import BaseTimestampsDto from './base-timestamps.dto';
import { Interaction } from './chat-detail.dto';

interface GameChatDto extends BaseTimestampsDto {
  id: string;
  thread: Interaction[];
  gameId: string;
  chapterId: string;
}

interface CompletedGameChapter extends BaseTimestampsDto {
  gameId: string;
  chapterId: string;
}

interface GameSaveDTO extends BaseTimestampsDto {
  id: string;
  story: number;
  name: string;
  userId: string;
  points: number;
  chats: GameChatDto[];
  completedChapters: CompletedGameChapter[];
  journal?: Record<string, Record<string, unknown>>;
}
export default GameSaveDTO;
export { GameChatDto };
