import { Repository } from 'typeorm';
import { UserRole } from 'src/user/entities/user.entity';
import {
  CONTENT_OWNER_RAW_SELECT,
  contentOwnerFromRaw,
} from 'src/user/dto/content-owner.dto';
import { Chat } from './entities/chat.entity';
import { ChatConversationSummaryDto } from './dto/conversation-overview.dto';
import { visibleMessageCountSql } from './thread.utils';

export interface ChatConversationFilters {
  userId?: string;
  onlyWithMessages?: boolean;
}

/**
 * QnA conversations owned by users with one of `roles`, one raw row per chat.
 * Shared by the admin browser and the Excel reports so both apply the same
 * rank scoping and message counting; callers add their own ordering.
 */
export function chatConversationQuery(
  repository: Repository<Chat>,
  roles: UserRole[],
  filters: ChatConversationFilters = {},
) {
  const messageCount = visibleMessageCountSql('chat.thread');
  const query = repository
    .createQueryBuilder('chat')
    .innerJoin('chat.user', 'owner')
    .select([
      'chat.id AS chat_id',
      'chat.name AS chat_name',
      'chat.created_at AS created_at',
      'chat.updated_at AS updated_at',
      ...CONTENT_OWNER_RAW_SELECT,
    ])
    .addSelect(messageCount, 'message_count')
    .where('owner.role IN (:...roles)', { roles });

  if (filters.userId) {
    query.andWhere('owner.id = :userId', { userId: filters.userId });
  }
  if (filters.onlyWithMessages) {
    query.andWhere(`${messageCount} > 0`);
  }
  return query;
}

export function chatConversationFromRaw(
  row: Record<string, unknown>,
): ChatConversationSummaryDto {
  return {
    chatId: row.chat_id as string,
    chatName: row.chat_name as string | null,
    messageCount: Number(row.message_count),
    createdAt: row.created_at as Date,
    updatedAt: row.updated_at as Date,
    owner: contentOwnerFromRaw(row),
  };
}
