import { Interaction } from 'src/chats/dto/interaction';
import { ContentOwnerDto } from 'src/user/dto/content-owner.dto';

/** One row of the cross-user game conversation browser: a game and its owner. */
export interface GameConversationSummaryDto {
  gameId: string;
  gameName: string | null;
  points: number;
  /** Chapter attempts that contain at least one message. */
  attemptCount: number;
  messageCount: number;
  completedChapterCount: number;
  unlockedStory2At: Date | null;
  createdAt: Date;
  updatedAt: Date;
  /** Latest write to any of the game's chapter chats. */
  lastActivityAt: Date | null;
  owner: ContentOwnerDto;
}

/** One chapter attempt, without its thread. */
export interface GameConversationAttemptDto {
  id: string;
  chapterId: string;
  createdAt: Date;
  updatedAt: Date;
  messageCount: number;
}

/**
 * A game as the admin conversation viewer navigates it: every attempt of every
 * chapter (threads are fetched one at a time) plus which chapters are done.
 */
export interface GameConversationDetailDto {
  gameId: string;
  gameName: string | null;
  points: number;
  unlockedStory2At: Date | null;
  createdAt: Date;
  updatedAt: Date;
  completedChapterIds: string[];
  chats: GameConversationAttemptDto[];
  owner: ContentOwnerDto;
}

export interface GameChatConversationDto extends GameConversationAttemptDto {
  gameId: string;
  thread: Interaction[];
}

/** One chapter attempt with chapter and owner context, for reports. */
export interface GameAttemptSummary {
  attemptId: string;
  gameId: string;
  gameName: string | null;
  chapterId: string;
  chapterIndex: number;
  chapterStory: number;
  chapterTitle: string;
  /** 1-based, in creation order within the game's chapter. */
  attemptNumber: number;
  messageCount: number;
  chapterCompleted: boolean;
  createdAt: Date;
  updatedAt: Date;
  owner: ContentOwnerDto;
}
