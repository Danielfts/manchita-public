import { Module } from '@nestjs/common';
import { GameService } from './game.service';
import { GameController } from './game.controller';
import { TypeOrmModule } from '@nestjs/typeorm';
import { User } from 'src/user/entities/user.entity';
import { Game } from './entities/game.entity';
import { GameChat } from './entities/game-chat.entity';
import { LlmService } from 'src/llm/llm.service';
import { GameChapterUnlocks } from './entities/game-chapter-unlocks';

@Module({
  imports: [
    TypeOrmModule.forFeature([Game, GameChat, GameChapterUnlocks, User]),
  ],
  controllers: [GameController],
  providers: [GameService, LlmService],
})
export class GameModule {}
