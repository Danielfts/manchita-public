import { Injectable, NotFoundException } from '@nestjs/common';
import { CreateChatDto } from './dto/create-chat.dto';
import { Repository } from 'typeorm';
import { Chat } from './entities/chat.entity';
import { InjectRepository } from '@nestjs/typeorm';
import { LlmService } from 'src/llm/llm.service';
import { filter, finalize, tap } from 'rxjs';
import { Interaction } from './dto/interaction';
import { ReactionType } from './dto/reaction.dto';

@Injectable()
export class ChatsService {
  constructor(
    @InjectRepository(Chat)
    private readonly chatRepository: Repository<Chat>,
    private readonly llmService: LlmService,
  ) {}

  async prompt(chatId: string, prompt: string, isDummy: boolean = false) {
    const thread = await this.chatRepository.findOneByOrFail({ id: chatId });
    const hasTitle = !!thread.name.trim();
    const promptFunction = isDummy
      ? this.llmService.dummyInvoke
      : this.llmService.invoke;
    const buffer: Interaction[] = [];
    let newTitle: string | null = null;
    const responseObservable = (
      await promptFunction(prompt, chatId, hasTitle)
    ).pipe(
      tap((value) => {
        if (value.content.trim().length !== 0) buffer.push(value);
        if (value.type === 'title') newTitle = value.content;
      }),
      filter((value) => value.content.trim().length > 0),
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
    thread.thread.push(...interactions);
    thread.name = newTitle || thread.name;
    await this.chatRepository.save(thread);
  }

  async create(dto: CreateChatDto, userId: string) {
    let chatName = dto.name || '';
    if (!chatName.trim()) {
      const today = new Date();
      const formattedDate = today.toLocaleDateString('es-ES', {
        month: 'short',
        day: 'numeric',
      });
      chatName = `Nuevo chat - ${formattedDate}`;
    }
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
}
