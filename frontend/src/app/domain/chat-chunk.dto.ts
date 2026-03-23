import { Interaction } from './chat-detail.dto';

export default interface ChatChunkDto {
  data: Interaction | string;
}
