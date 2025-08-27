import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Param,
  Delete,
  Put,
} from '@nestjs/common';
import { GameService } from './game.service';
import { CreateGameDto } from './dto/create-game.dto';
import { UpdateGameDto } from './dto/update-game.dto';
import { RequestUserId } from 'src/shared/decorators/request-user-id.decorator';
import { RenameGameDto } from './dto/rename-game.dto';

@Controller('games')
export class GameController {
  constructor(private readonly gameService: GameService) {}

  @Post()
  create(
    @Body() createGameDto: CreateGameDto,
    @RequestUserId() doneBy: string,
  ) {
    return this.gameService.create(createGameDto, doneBy);
  }

  @Get()
  findAll() {
    return this.gameService.findAll();
  }

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.gameService.findOne(+id);
  }

  @Patch(':id')
  update(@Param('id') id: string, @Body() updateGameDto: UpdateGameDto) {
    return this.gameService.update(id, updateGameDto);
  }

  @Put(':id/name')
  rename(@Param('id') id: string, @Body() renameGameDto: RenameGameDto) {
    return this.gameService.update(id, renameGameDto);
  }

  @Delete(':id')
  async remove(@Param('id') id: string) {
    await this.gameService.remove(id);
  }
}
