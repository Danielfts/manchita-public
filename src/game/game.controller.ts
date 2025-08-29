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
  findAll(@RequestUserId() doneBy: string) {
    return this.gameService.findAll(doneBy);
  }

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.gameService.findOne(+id);
  }

  @Patch(':id')
  update(
    @Param('id') id: string,
    @Body() updateGameDto: UpdateGameDto,
    @RequestUserId() doneBy: string,
  ) {
    return this.gameService.update(id, updateGameDto, doneBy);
  }

  @Put(':id/name')
  rename(
    @Param('id') id: string,
    @Body() renameGameDto: RenameGameDto,
    @RequestUserId() doneBy: string,
  ) {
    return this.gameService.update(id, renameGameDto, doneBy);
  }

  @Delete(':id')
  async remove(@Param('id') id: string) {
    await this.gameService.remove(id);
  }
}
