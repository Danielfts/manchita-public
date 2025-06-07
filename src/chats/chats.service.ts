import { Injectable } from '@nestjs/common';
import { CreateChatDto } from './dto/create-chat.dto';
import { UpdateChatDto } from './dto/update-chat.dto';
import { Repository } from 'typeorm';
import { Chat } from './entities/chat.entity';
import { InjectRepository } from '@nestjs/typeorm';
import { interval, map, take } from 'rxjs';

@Injectable()
export class ChatsService {
  constructor(
    @InjectRepository(Chat)
    private readonly chatRepository: Repository<Chat>,
  ) {}
  async prompt(id: string, prompt: string) {
    const thread = await this.chatRepository.findOneByOrFail({ id });
    return interval(1000).pipe(
      take(10),
      map((i) => `Message ${i + 1}: Hello from stream!`),
    );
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
