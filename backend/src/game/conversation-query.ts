import { Repository } from 'typeorm';
import { visibleMessageCountSql } from 'src/chats/thread.utils';
import {
  CONTENT_OWNER_RAW_SELECT,
  contentOwnerFromRaw,
} from 'src/user/dto/content-owner.dto';
import { UserRole } from 'src/user/entities/user.entity';
import { Game } from './entities/game.entity';
import { GameChat } from './entities/game-chat.entity';
import {
  GameAttemptSummary,
  GameConversationSummaryDto,
} from './dto/game-conversation-overview.dto';

const GAME_CHATS_OF_GAME = `FROM game_chat gc WHERE gc.game_id = game.id AND gc.deleted_at IS NULL`;

/**
 * Counted as distinct chapters: a chapter replayed to completion leaves one
 * completion row per run (points depend on the run number).
 */
const COMPLETED_CHAPTERS_OF_GAME = `(SELECT COUNT(DISTINCT gcc.chapter_id)::int FROM game_chapter_completions gcc WHERE gcc.game_id = game.id AND gcc.deleted_at IS NULL)`;

/**
 * Games owned by users with one of `roles`, one raw row per game with its
 * conversation counts. Callers add their own ordering.
 */
export function gameConversationQuery(
  repository: Repository<Game>,
  roles: UserRole[],
  filters: { userId?: string; onlyWithMessages?: boolean } = {},
) {
  const attemptMessages = visibleMessageCountSql('gc.thread');
  const query = repository
    .createQueryBuilder('game')
    .innerJoin('game.user', 'owner')
    .select([
      'game.id AS game_id',
      'game.name AS game_name',
      'game.points AS points',
      'game.unlocked_story2_at AS unlocked_story2_at',
      'game.created_at AS created_at',
      'game.updated_at AS updated_at',
      ...CONTENT_OWNER_RAW_SELECT,
    ])
    .addSelect(
      `(SELECT COUNT(*)::int ${GAME_CHATS_OF_GAME} AND ${attemptMessages} > 0)`,
      'attempt_count',
    )
    .addSelect(
      `(SELECT COALESCE(SUM(${attemptMessages}), 0)::int ${GAME_CHATS_OF_GAME})`,
      'message_count',
    )
    .addSelect(
      `(SELECT MAX(gc.updated_at) ${GAME_CHATS_OF_GAME})`,
      'last_activity_at',
    )
    .addSelect(COMPLETED_CHAPTERS_OF_GAME, 'completed_chapter_count')
    .where('owner.role IN (:...roles)', { roles });

  if (filters.userId) {
    query.andWhere('owner.id = :userId', { userId: filters.userId });
  }
  if (filters.onlyWithMessages) {
    query.andWhere(
      `EXISTS (SELECT 1 ${GAME_CHATS_OF_GAME} AND ${attemptMessages} > 0)`,
    );
  }
  return query;
}

export function gameConversationFromRaw(
  row: Record<string, unknown>,
): GameConversationSummaryDto {
  return {
    gameId: row.game_id as string,
    gameName: row.game_name as string | null,
    points: Number(row.points),
    attemptCount: Number(row.attempt_count),
    messageCount: Number(row.message_count),
    completedChapterCount: Number(row.completed_chapter_count),
    unlockedStory2At: row.unlocked_story2_at as Date | null,
    createdAt: row.created_at as Date,
    updatedAt: row.updated_at as Date,
    lastActivityAt: row.last_activity_at as Date | null,
    owner: contentOwnerFromRaw(row),
  };
}

/**
 * Every chapter attempt of the games owned by users with one of `roles`,
 * ordered by owner, game, chapter and attempt.
 *
 * Filters only ever narrow by whole games (owner or game id), never by
 * attempt: the attempt number is a window over the chapter's attempts, so
 * filtering attempts out in SQL would renumber the ones left.
 */
export function gameAttemptQuery(
  repository: Repository<GameChat>,
  roles: UserRole[],
  filters: { userId?: string; gameId?: string } = {},
) {
  const query = repository
    .createQueryBuilder('attempt')
    .innerJoin('attempt.game', 'game')
    .innerJoin('game.user', 'owner')
    .innerJoin('attempt.chapter', 'chapter')
    .select([
      'attempt.id AS attempt_id',
      'attempt.game_id AS game_id',
      'attempt.chapter_id AS chapter_id',
      'attempt.created_at AS created_at',
      'attempt.updated_at AS updated_at',
      'game.name AS game_name',
      'chapter.index AS chapter_index',
      'chapter.story AS chapter_story',
      'chapter.title AS chapter_title',
      ...CONTENT_OWNER_RAW_SELECT,
    ])
    .addSelect(
      'ROW_NUMBER() OVER (PARTITION BY attempt.game_id, attempt.chapter_id ORDER BY attempt.created_at ASC, attempt.id ASC)',
      'attempt_number',
    )
    .addSelect(visibleMessageCountSql('attempt.thread'), 'message_count')
    .addSelect(
      'EXISTS (SELECT 1 FROM game_chapter_completions gcc WHERE gcc.game_id = attempt.game_id AND gcc.chapter_id = attempt.chapter_id AND gcc.deleted_at IS NULL)',
      'chapter_completed',
    )
    .where('owner.role IN (:...roles)', { roles });

  if (filters.userId) {
    query.andWhere('owner.id = :userId', { userId: filters.userId });
  }
  if (filters.gameId) {
    query.andWhere('game.id = :gameId', { gameId: filters.gameId });
  }

  return query
    .orderBy('owner.last_name', 'ASC')
    .addOrderBy('owner.given_name', 'ASC')
    .addOrderBy('owner.ldap_username', 'ASC')
    .addOrderBy('game.created_at', 'ASC')
    .addOrderBy('game.id', 'ASC')
    .addOrderBy('chapter.index', 'ASC')
    .addOrderBy('attempt_number', 'ASC');
}

export function gameAttemptFromRaw(
  row: Record<string, unknown>,
): GameAttemptSummary {
  return {
    attemptId: row.attempt_id as string,
    gameId: row.game_id as string,
    gameName: row.game_name as string | null,
    chapterId: row.chapter_id as string,
    chapterIndex: Number(row.chapter_index),
    chapterStory: Number(row.chapter_story),
    chapterTitle: row.chapter_title as string,
    attemptNumber: Number(row.attempt_number),
    messageCount: Number(row.message_count),
    chapterCompleted: row.chapter_completed === true,
    createdAt: row.created_at as Date,
    updatedAt: row.updated_at as Date,
    owner: contentOwnerFromRaw(row),
  };
}
