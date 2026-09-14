import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Chapter } from 'src/chapter/entities/chapter.entity';
import { Chat } from 'src/chats/entities/chat.entity';
import { GameChat } from 'src/game/entities/game-chat.entity';
import { Game } from 'src/game/entities/game.entity';
import { User } from 'src/user/entities/user.entity';
import { SupervisionService } from 'src/user/supervision.service';
import { ReportsController } from './reports.controller';
import { ReportsService } from './reports.service';

@Module({
  imports: [TypeOrmModule.forFeature([User, Game, GameChat, Chat, Chapter])],
  controllers: [ReportsController],
  providers: [ReportsService, SupervisionService],
})
export class ReportsModule {}
