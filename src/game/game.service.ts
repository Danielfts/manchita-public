import { Injectable, NotFoundException } from '@nestjs/common';
import { CreateGameDto } from './dto/create-game.dto';
import { UpdateGameDto } from './dto/update-game.dto';
import { InjectRepository } from '@nestjs/typeorm';
import { Game } from './entities/game.entity';
import { Repository } from 'typeorm';

@Injectable()
export class GameService {
  constructor(
    @InjectRepository(Game) private readonly gameRepository: Repository<Game>,
  ) {}

  create(createGameDto: CreateGameDto, userId: string) {
    const { name } = createGameDto;
    return this.gameRepository.save(
      this.gameRepository.create({ name: name || undefined, userId }),
    );
  }

  findAll(userId: string) {
    return this.gameRepository.find({
      where: { userId },
      order: { updatedAt: 'DESC' },
    });
  }

  findOne(id: number) {
    return `This action returns a #${id} game`;
  }

  async update(id: string, updateGameDto: UpdateGameDto, userId: string) {
    let game = await this.gameRepository.findOneByOrFail({ id, userId });
    game = { ...game, ...updateGameDto };
    return await this.gameRepository.save(game);
  }

  async remove(id: string) {
    const value = await this.gameRepository.existsBy({ id });
    if (value) {
      return this.gameRepository.delete({ id });
    } else {
      throw new NotFoundException();
    }
  }
}
