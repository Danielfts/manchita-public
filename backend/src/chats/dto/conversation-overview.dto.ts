import { ContentOwnerDto } from 'src/user/dto/content-owner.dto';
import { Interaction } from './interaction';

/** One row of the cross-user QnA conversation browser. */
export interface ChatConversationSummaryDto {
  chatId: string;
  chatName: string | null;
  /** Student and AI messages; tool entries are not counted. */
  messageCount: number;
  createdAt: Date;
  updatedAt: Date;
  owner: ContentOwnerDto;
}

/** A single QnA conversation, as served to an admin reading someone else's. */
export interface ChatConversationDetailDto extends ChatConversationSummaryDto {
  thread: Interaction[];
}
