import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Param,
  Delete,
  Put,
  Sse,
  ParseUUIDPipe,
  Query,
  MessageEvent,
  ParseIntPipe,
} from '@nestjs/common';
import { GameService } from './game.service';
import { CreateGameDto } from './dto/create-game.dto';
import { UpdateGameDto } from './dto/update-game.dto';
import { RequestUserId } from 'src/shared/decorators/request-user-id.decorator';
import { RenameGameDto } from './dto/rename-game.dto';
import { PromptDto } from 'src/chats/dto/prompt.dto';
import { FindJournalsQueryDto } from './dto/find-journals-query.dto';
import { FindConversationsQueryDto } from 'src/chats/dto/find-conversations-query.dto';
import { Roles } from 'src/auth/decorators/roles.decorator';
import { UserRole } from 'src/user/entities/user.entity';
import { concat, map, of } from 'rxjs';

@Controller('games')
export class GameController {
  constructor(private readonly gameService: GameService) {}

  @Sse(':gameId/chats/:chatId/prompt')
  async promptGameAgent(
    @Param('chatId', ParseUUIDPipe) id: string,
    @Query() query: PromptDto,
    @RequestUserId() doneBy: string,
  ) {
    const stream = (
      await this.gameService.prompt(id, query.prompt, doneBy)
    ).pipe(map((data) => ({ data }) as MessageEvent));
    return concat(stream, of({ data: 'END' }));
  }

  @Sse(':gameId/chats/:chatId/auto-generate')
  @Roles(UserRole.ROOT, UserRole.ADMIN)
  async autoGenerateResponse(
    @Param('chatId', ParseUUIDPipe) chatId: string,
    @RequestUserId() doneBy: string,
  ) {
    const stream = (
      await this.gameService.autoGenerateResponse(chatId, doneBy)
    ).pipe(map((data) => ({ data }) as MessageEvent));
    return concat(stream, of({ data: 'END' }));
  }

  @Sse(':gameId/chats/:chatId/prologue')
  async invokePrologue(
    @Param('chatId', ParseUUIDPipe) id: string,
    @RequestUserId() doneBy: string,
    @Query('index', new ParseIntPipe({ optional: true })) index?: number,
  ) {
    const stream = (
      await this.gameService.invokeIntro(
        doneBy,
        id,
        index !== null ? index : undefined,
      )
    ).pipe(map((data) => ({ data }) as MessageEvent));
    return concat(stream, of({ data: 'END' }));
  }

  @Sse(':gameId/chats/:chatId/ending')
  async invokeEnding(
    @Param('chatId', ParseUUIDPipe) id: string,
    @RequestUserId() doneBy: string,
  ) {
    const stream = (await this.gameService.invokeEnding()).pipe(
      map((data) => ({ data }) as MessageEvent),
    );
    return concat(stream, of({ data: 'END' }));
  }

  @Post()
  create(
    @Body() createGameDto: CreateGameDto,
    @RequestUserId() doneBy: string,
  ) {
    return this.gameService.create(createGameDto, doneBy);
  }

  @Post(':gameId/chapters/:chapterId/chats')
  createAttempt(
    @Param('gameId', ParseUUIDPipe) gameId: string,
    @Param('chapterId', ParseUUIDPipe) chapterId: string,
    @RequestUserId() doneBy: string,
  ) {
    return this.gameService.createChatInChapter(gameId, chapterId, doneBy);
  }

  @Get()
  async findAll(@RequestUserId() doneBy: string) {
    const result = await this.gameService.findAll(doneBy);
    return result;
  }

  /**
   * Cross-user journal browser. Declared before the `:id`/`:gameId` routes so
   * the static path can never be shadowed by a parameterised one.
   *
   * The `@Roles` guard keeps out plain users; which journals an admin actually
   * sees is decided in the service from the role stored in the database.
   */
  @Get('journals')
  @Roles(UserRole.ROOT, UserRole.ADMIN)
  findJournals(
    @Query() query: FindJournalsQueryDto,
    @RequestUserId() doneBy: string,
  ) {
    return this.gameService.findJournalsForActor(query, doneBy);
  }

  @Get('journals/:gameId')
  @Roles(UserRole.ROOT, UserRole.ADMIN)
  findJournal(
    @Param('gameId', ParseUUIDPipe) gameId: string,
    @RequestUserId() doneBy: string,
  ) {
    return this.gameService.findJournalForActor(gameId, doneBy);
  }

  /**
   * Cross-user game conversation browser, under the same rules as the journal
   * routes above: static paths first, rank decided in the service.
   */
  @Get('conversations')
  @Roles(UserRole.ROOT, UserRole.ADMIN)
  findGameConversations(
    @Query() query: FindConversationsQueryDto,
    @RequestUserId() doneBy: string,
  ) {
    return this.gameService.findGameConversationsForActor(query, doneBy);
  }

  @Get('conversations/:gameId')
  @Roles(UserRole.ROOT, UserRole.ADMIN)
  findGameConversation(
    @Param('gameId', ParseUUIDPipe) gameId: string,
    @RequestUserId() doneBy: string,
  ) {
    return this.gameService.findGameConversationForActor(gameId, doneBy);
  }

  @Get('conversations/:gameId/chats/:chatId')
  @Roles(UserRole.ROOT, UserRole.ADMIN)
  findGameConversationChat(
    @Param('gameId', ParseUUIDPipe) gameId: string,
    @Param('chatId', ParseUUIDPipe) chatId: string,
    @RequestUserId() doneBy: string,
  ) {
    return this.gameService.findGameChatForActor(gameId, chatId, doneBy);
  }

  @Get(':gameId/chapters/:chapterId/chats')
  async findChatsByChapter(
    @Param('gameId', ParseUUIDPipe) gameId: string,
    @Param('chapterId', ParseUUIDPipe) chapterId: string,
    @RequestUserId() doneBy: string,
  ) {
    const result = await this.gameService.findChatsByChapter(
      gameId,
      chapterId,
      doneBy,
    );
    return result;
  }

  @Get(':gameId/chapters/:chapterId/chats/:chatId')
  async findChatInChapter(
    @Param('gameId', ParseUUIDPipe) gameId: string,
    @Param('chapterId', ParseUUIDPipe) chapterId: string,
    @Param('chatId', ParseUUIDPipe) chatId: string,
    @RequestUserId() doneBy: string,
  ) {
    const result = await this.gameService.findChatInChapter(
      gameId,
      chapterId,
      chatId,
      doneBy,
    );
    return result;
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

  @Post(':gameId/complete-all-chapters')
  async completeAllChapters(
    @Param('gameId', ParseUUIDPipe) gameId: string,
    @RequestUserId() doneBy: string,
  ) {
    return this.gameService.completeAllChaptersInGame(gameId, doneBy);
  }

  @Delete(':id')
  async remove(@Param('id') id: string) {
    await this.gameService.remove(id);
  }
}
