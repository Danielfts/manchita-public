import { Injectable } from '@nestjs/common';
import { CreateChatDto } from './dto/create-chat.dto';
import { UpdateChatDto } from './dto/update-chat.dto';
import { Repository } from 'typeorm';
import { Chat } from './entities/chat.entity';
import { InjectRepository } from '@nestjs/typeorm';
import { interval, map, take } from 'rxjs';
import { LlmService } from 'src/llm/llm.service';

@Injectable()
export class ChatsService {
  constructor(
    @InjectRepository(Chat)
    private readonly chatRepository: Repository<Chat>,
    private readonly llmService: LlmService,
  ) {}
  async prompt(id: string, prompt: string, isDummy: boolean = false) {
    const thread = await this.chatRepository.findOneByOrFail({ id });
    const promptFunction = isDummy
      ? this.llmService.dummyInvoke
      : this.llmService.invoke;
    return promptFunction(prompt);
  }
  create(createChatDto: CreateChatDto) {
    return 'This action adds a new chat';
  }

  async findAll(userId: string) {
    return await this.chatRepository.findBy({ userId });
  }

  findOne(id: number) {
    return `This action returns a #${id} chat`;
  }

  update(id: number, updateChatDto: UpdateChatDto) {
    return `This action updates a #${id} chat`;
  }

  remove(id: number) {
    return `This action removes a #${id} chat`;
  }
}
