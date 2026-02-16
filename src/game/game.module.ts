import { Module } from '@nestjs/common';
import { GameService } from './game.service';
import { GameController } from './game.controller';
import { TypeOrmModule } from '@nestjs/typeorm';
import { User } from 'src/user/entities/user.entity';
import { Game } from './entities/game.entity';
import { GameChat } from './entities/game-chat.entity';
import { LlmService } from 'src/llm/llm.service';
import { GameChapterCompletions } from './entities/game-chapter-completions';

@Module({
  imports: [
    TypeOrmModule.forFeature([Game, GameChat, GameChapterCompletions, User]),
  ],
  controllers: [GameController],
  providers: [GameService, LlmService],
})
export class GameModule {}
