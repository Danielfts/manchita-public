import { Module } from '@nestjs/common';
import { GameService } from './game.service';
import { GameController } from './game.controller';
import { TypeOrmModule } from '@nestjs/typeorm';
import { User } from 'src/user/entities/user.entity';
import { Game } from './entities/game.entity';
import { GameChat } from './entities/game-chat.entity';
import { LlmService } from 'src/llm/llm.service';
import { GameChapterCompletions } from './entities/game-chapter-completions';
import { UsersMedals } from 'src/medal/entities/users-medals.entity';
import { Medal } from 'src/medal/entities/medal.entity';
import { Chapter } from 'src/chapter/entities/chapter.entity';
import { SupervisionService } from 'src/user/supervision.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      Game,
      GameChat,
      GameChapterCompletions,
      User,
      UsersMedals,
      Medal,
      Chapter,
    ]),
  ],
  controllers: [GameController],
  providers: [GameService, LlmService, SupervisionService],
})
export class GameModule {}
