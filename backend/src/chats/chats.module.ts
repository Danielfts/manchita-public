import { Module } from '@nestjs/common';
import { ChatsService } from './chats.service';
import { ChatsController } from './chats.controller';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Chat } from './entities/chat.entity';
import { LlmModule } from 'src/llm/llm.module';
import { LlmService } from 'src/llm/llm.service';
import { User } from 'src/user/entities/user.entity';
import { SupervisionService } from 'src/user/supervision.service';

@Module({
  imports: [TypeOrmModule.forFeature([Chat, User]), LlmModule],
  controllers: [ChatsController],
  providers: [ChatsService, LlmService, SupervisionService],
})
export class ChatsModule {}
