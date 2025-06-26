import { Injectable } from '@nestjs/common';
import { CreateChatDto } from './dto/create-chat.dto';
import { UpdateChatDto } from './dto/update-chat.dto';
import { Repository } from 'typeorm';
import { Chat } from './entities/chat.entity';
import { InjectRepository } from '@nestjs/typeorm';
import { LlmService } from 'src/llm/llm.service';
import { filter, finalize, tap } from 'rxjs';
import { Interaction } from './dto/interaction';

@Injectable()
export class ChatsService {
  constructor(
    @InjectRepository(Chat)
    private readonly chatRepository: Repository<Chat>,
    private readonly llmService: LlmService,
  ) {}

  async prompt(chatId: string, prompt: string, isDummy: boolean = false) {
    const thread = await this.chatRepository.findOneByOrFail({ id: chatId });
    const promptFunction = isDummy
      ? this.llmService.dummyInvoke
      : this.llmService.invoke;
    const buffer: Interaction[] = [];
    let newTitle: string | null = null;
    const responseObservable = (await promptFunction(prompt, chatId)).pipe(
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

  update(id: number, updateChatDto: UpdateChatDto) {
    return `This action updates a #${id} chat`;
  }

  async remove(id: string, userId: string) {
    const chat = await this.chatRepository.findOneByOrFail({ id, userId });
    return this.chatRepository.remove(chat);
  }
}
