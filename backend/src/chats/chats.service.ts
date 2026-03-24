import { Injectable, NotFoundException } from '@nestjs/common';
import { CreateChatDto } from './dto/create-chat.dto';
import { Repository } from 'typeorm';
import { Chat } from './entities/chat.entity';
import { InjectRepository } from '@nestjs/typeorm';
import { LlmService } from 'src/llm/llm.service';
import { filter, finalize, tap } from 'rxjs';
import { Interaction } from './dto/interaction';
import { ReactionType } from './dto/reaction.dto';
import { UpdateChatDto } from './dto/update-chat.dto';

@Injectable()
export class ChatsService {
  constructor(
    @InjectRepository(Chat)
    private readonly chatRepository: Repository<Chat>,
    private readonly llmService: LlmService,
  ) {}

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
      tap((value) => {
        buffer.push(value);
        if (value.name === 'title') newTitle = value.content;
      }),
      finalize(() => void this.pushInteractions(thread.id, buffer, newTitle)),
    );
    return responseObservable;
  }

  async autoGenerateResponse(chatId: string) {
    const thread = await this.chatRepository.findOneByOrFail({ id: chatId });
    const threadContext = this.formatThreadContext(thread.thread);
    const responseObservable = (
      await this.llmService.invokeAutoGenerate(threadContext, chatId)
    ).pipe(filter((value) => value.content.trim().length > 0));
    return responseObservable;
  }

  private formatThreadContext(thread: Interaction[]): string {
    return thread
      .map((interaction) => {
        const role = interaction.type === 'human' ? 'User' : 'Assistant';
        return `${role}: ${interaction.content}`;
      })
      .join('\n\n');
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
