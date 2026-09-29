import { Injectable, NotFoundException } from '@nestjs/common';
import { CreateChatDto } from './dto/create-chat.dto';
import { In, Repository } from 'typeorm';
import { Chat } from './entities/chat.entity';
import { InjectRepository } from '@nestjs/typeorm';
import { LlmService } from 'src/llm/llm.service';
import { catchError, filter, finalize, of, tap } from 'rxjs';
import { Interaction } from './dto/interaction';
import {
  contentFilterCategories,
  contentFilterInteraction,
  isContentFilterError,
} from 'src/llm/content-filter';
import { ReactionType } from './dto/reaction.dto';
import { UpdateChatDto } from './dto/update-chat.dto';
import { SupervisionService } from 'src/user/supervision.service';
import { toContentOwner } from 'src/user/dto/content-owner.dto';
import { FindConversationsQueryDto } from './dto/find-conversations-query.dto';
import {
  ChatConversationDetailDto,
  ChatConversationSummaryDto,
} from './dto/conversation-overview.dto';
import {
  chatConversationFromRaw,
  chatConversationQuery,
} from './conversation-query';
import { countVisibleMessages } from './thread.utils';

@Injectable()
export class ChatsService {
  constructor(
    @InjectRepository(Chat)
    private readonly chatRepository: Repository<Chat>,
    private readonly llmService: LlmService,
    private readonly supervision: SupervisionService,
  ) {}

  /**
   * Lists the QnA conversations of every user the actor outranks, most
   * recently active first. Every visible row is returned; the browser
   * searches, sorts and pages client-side.
   *
   * @throws ForbiddenException - If the actor outranks nobody
   */
  async findConversationsForActor(
    query: FindConversationsQueryDto,
    actorId: string,
  ): Promise<ChatConversationSummaryDto[]> {
    const roles = await this.supervision.resolveSupervisedRoles(actorId);
    const rows = await chatConversationQuery(this.chatRepository, roles, query)
      .orderBy('chat.updated_at', 'DESC')
      .addOrderBy('chat.id', 'ASC')
      .getRawMany<Record<string, unknown>>();
    return rows.map(chatConversationFromRaw);
  }

  /**
   * Reads one QnA conversation of a user the actor outranks. The rank check is
   * part of the lookup, so a conversation the actor may not read 404s.
   *
   * @throws ForbiddenException - If the actor outranks nobody
   * @throws EntityNotFoundError - If no such chat belongs to a visible user
   */
  async findConversationForActor(
    chatId: string,
    actorId: string,
  ): Promise<ChatConversationDetailDto> {
    const roles = await this.supervision.resolveSupervisedRoles(actorId);
    const chat = await this.chatRepository.findOneOrFail({
      where: { id: chatId, user: { role: In(roles) } },
      relations: { user: true },
    });
    const thread = chat.thread ?? [];
    return {
      chatId: chat.id,
      chatName: chat.name,
      messageCount: countVisibleMessages(thread),
      createdAt: chat.createdAt,
      updatedAt: chat.updatedAt,
      owner: toContentOwner(chat.user),
      thread,
    };
  }

  async promptQnA(chatId: string, prompt: string, isDummy: boolean = false) {
    const thread = await this.chatRepository.findOneByOrFail({ id: chatId });
    const hasTitle = !!thread.name;
    const promptFunction = isDummy
      ? this.llmService.dummyInvoke
      : this.llmService.invokeQnA;
    const buffer: Interaction[] = [];
    let newTitle: string | null = null;
    const responseObservable = (
      await promptFunction(prompt, chatId, hasTitle)
    ).pipe(
      filter((value) => value.content.trim().length > 0),
      // Same false-positive recovery as the gamified stream: a rejected prompt
      // becomes a request to rephrase rather than a dead SSE connection.
      catchError((error: unknown) => {
        if (!isContentFilterError(error)) throw error;
        console.warn(
          `Azure content filter rejected a prompt on chat ${chatId}: ` +
            contentFilterCategories(error),
        );
        return of(contentFilterInteraction());
      }),
      tap((value) => {
        buffer.push(value);
        if (value.name === 'title') newTitle = value.content;
      }),
      finalize(() => void this.pushInteractions(thread.id, buffer, newTitle)),
    );
    return responseObservable;
  }

  async pushInteractions(
    chatId: string,
    interactions: Interaction[],
    newTitle: string | null,
  ) {
    const thread = await this.chatRepository.findOneByOrFail({ id: chatId });
    const filteredInteractions = interactions.filter(
      (i) => i.type !== 'ai-chunk',
    );
    thread.thread.push(...filteredInteractions);
    thread.name = newTitle || thread.name;
    await this.chatRepository.save(thread);
  }

  async create(dto: CreateChatDto, userId: string) {
    const chatName = dto.name || null;
    const chat = this.chatRepository.create({ name: chatName, userId });
    return this.chatRepository.save(chat);
  }

  async findAll(userId: string) {
    return await this.chatRepository.find({
      where: { userId },
      order: { updatedAt: 'DESC' },
    });
  }

  findOne(id: string) {
    const thread = this.chatRepository.findOneByOrFail({ id });
    return thread;
  }

  async remove(id: string, userId: string) {
    const chat = await this.chatRepository.findOneByOrFail({ id, userId });
    return this.chatRepository.remove(chat);
  }

  async setMessageReaction(
    chatId: string,
    messageId: string,
    reaction: ReactionType,
    userId: string,
  ) {
    const chat = await this.chatRepository.findOneOrFail({
      where: { id: chatId, userId },
    });
    let modified = false;
    for (const interaction of chat.thread) {
      if (interaction.id === messageId) {
        interaction.reaction = reaction;
        modified = true;
        break;
      }
    }
    if (modified) {
      await this.chatRepository.save(chat);
      return;
    }
    throw new NotFoundException('Message not found');
  }

  async setMessageCommment(
    chatId: string,
    messageId: string,
    comment: string,
    userId: string,
  ) {
    const chat = await this.chatRepository.findOneOrFail({
      where: { id: chatId, userId },
    });
    let modified = false;
    for (const interaction of chat.thread) {
      if (interaction.id === messageId) {
        interaction.reaction = ReactionType.DISLIKE;
        interaction.comment = comment;
        modified = true;
        break;
      }
    }
    if (modified) {
      await this.chatRepository.save(chat);
      return;
    }
    throw new NotFoundException('Message not found');
  }

  async updateChat(id: string, chat: UpdateChatDto) {
    let existing = await this.chatRepository.findOneByOrFail({ id });
    existing = { ...existing, ...chat };
    return this.chatRepository.save(existing);
  }
}
