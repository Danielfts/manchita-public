import { Interaction } from './chat-detail.dto';
import { UserRole } from './user.dto';

/** The student (or lower-ranked account) who owns a supervised conversation. */
export interface ContentOwnerDto {
  id: string;
  ldapUsername: string;
  givenName: string;
  lastName: string;
  email: string;
  program: string;
  semester: number;
  role: UserRole;
}

export interface FindConversationsQuery {
  userId?: string;
  /** Hides conversations with no student or AI messages yet. */
  onlyWithMessages?: boolean;
}

/** One row of the QnA ("Manchita Responde") conversation browser. */
export interface ChatConversationSummaryDto {
  chatId: string;
  chatName: string | null;
  messageCount: number;
  createdAt: string;
  updatedAt: string;
  owner: ContentOwnerDto;
}

export interface ChatConversationDetailDto extends ChatConversationSummaryDto {
  thread: Interaction[];
}

/** One row of the game conversation browser: a game plus its owner. */
export interface GameConversationSummaryDto {
  gameId: string;
  gameName: string | null;
  points: number;
  /** Chapter attempts with at least one message. */
  attemptCount: number;
  messageCount: number;
  completedChapterCount: number;
  unlockedStory2At: string | null;
  createdAt: string;
  updatedAt: string;
  lastActivityAt: string | null;
  owner: ContentOwnerDto;
}

/** One attempt at a chapter, without its thread. */
export interface GameConversationAttemptDto {
  id: string;
  chapterId: string;
  createdAt: string;
  updatedAt: string;
  messageCount: number;
}

export interface GameConversationDetailDto {
  gameId: string;
  gameName: string | null;
  points: number;
  unlockedStory2At: string | null;
  createdAt: string;
  updatedAt: string;
  completedChapterIds: string[];
  chats: GameConversationAttemptDto[];
  owner: ContentOwnerDto;
}

export interface GameChatConversationDto extends GameConversationAttemptDto {
  gameId: string;
  thread: Interaction[];
}
