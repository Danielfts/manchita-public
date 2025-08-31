import { Module } from '@nestjs/common';
import { GameService } from './game.service';
import { GameController } from './game.controller';
import { TypeOrmModule } from '@nestjs/typeorm';
import { User } from 'src/user/entities/user.entity';
import { Game } from './entities/game.entity';
import { GameChat } from './entities/game-chat.entity';

@Module({
  imports: [TypeOrmModule.forFeature([Game, GameChat, User])],
  controllers: [GameController],
  providers: [GameService],
})
export class GameModule {}
