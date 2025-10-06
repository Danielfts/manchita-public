import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { CreateGameDto } from './dto/create-game.dto';
import { UpdateGameDto } from './dto/update-game.dto';
import { InjectRepository } from '@nestjs/typeorm';
import { Game } from './entities/game.entity';
import { Repository } from 'typeorm';
import { GameChat } from './entities/game-chat.entity';
import { LlmService } from 'src/llm/llm.service';
import { Chapter } from 'src/chapter/entities/chapter.entity';
import { finalize, tap } from 'rxjs';
import { Interaction } from 'src/chats/dto/interaction';

@Injectable()
export class GameService {
  constructor(
    @InjectRepository(Game) private readonly gameRepository: Repository<Game>,
    @InjectRepository(GameChat)
    private readonly gamechatRepository: Repository<GameChat>,
    private readonly llmService: LlmService,
  ) {}

  create(createGameDto: CreateGameDto, userId: string) {
    const { name } = createGameDto;
    const result = this.gameRepository.manager.transaction(async (manager) => {
      const savedGame = await manager.save(
        this.gameRepository.create({ name: name || undefined, userId }),
      );
      const chapters = await manager.find(Chapter);
      const chatsToSave = [];
      for (let ch of chapters) {
        const chat = this.gamechatRepository.create({
          gameId: savedGame.id,
          chapterId: ch.id,
        });
        chatsToSave.push(chat);
      }
      const savedChats = await manager.save(chatsToSave);
      savedGame.chats = savedChats;
      return savedGame;
    });
    return result;
  }

  async createChatInChapter(gameId: string, chapterId: string, doneBy: string) {
    const savedGame = await this.gameRepository.findOneOrFail({
      where: { id: gameId, userId: doneBy },
    });
    const chat = this.gamechatRepository.create({
      gameId: savedGame.id,
      chapterId: chapterId,
    });
    const savedChat = await this.gamechatRepository.save(chat);
    return savedChat;
  }

  async findChatInChapter(
    gameId: string,
    chapterId: string,
    chatId: string,
    doneBy: string,
  ) {
    const chat = await this.gamechatRepository.findOneOrFail({
      where: {
        chapterId,
        gameId,
        id: chatId,
      },
      relations: { game: true },
    });
    const ownerId = chat.game.userId;
    if (ownerId !== doneBy) throw new NotFoundException();
    return chat;
  }

  async findAll(userId: string) {
    const games = await this.gameRepository.find({
      where: { userId },
      order: { updatedAt: 'DESC' },
      relations: { chats: { chapter: true } },
    });
    for (const g of games) {
      g.chats.sort((a, b) => a.chapter.index - b.chapter.index);
    }
    return games;
  }

  findOne(id: number) {
    return `This action returns a #${id} game`;
  }

  async findChatsByChapter(gameId: string, chapterId: string, userId: string) {
    // TODO optimize sql query
    const game = await this.gameRepository.findOneOrFail({
      where: { userId, id: gameId },
      relations: { chats: true },
    });
    const chats = game.chats.filter((v) => v.chapterId === chapterId);
    return chats;
  }

  async update(id: string, updateGameDto: UpdateGameDto, userId: string) {
    let game = await this.gameRepository.findOneByOrFail({ id, userId });
    game = { ...game, ...updateGameDto };
    return await this.gameRepository.save(game);
  }

  async remove(id: string) {
    const value = await this.gameRepository.findOne({
      where: { id },
    });
    if (value) {
      return this.gameRepository.remove(value);
    } else {
      throw new NotFoundException();
    }
  }

  async prompt(gameChatId: string, message: string, doneBy: string) {
    const thread = await this.gamechatRepository.findOne({
      where: { id: gameChatId },
      relations: { game: true },
    });
    if (thread === null) {
      throw new NotFoundException();
    } else if (thread.game.userId !== doneBy) {
      throw new ForbiddenException();
    }
    const buffer: Interaction[] = [];
    const responseObservable$ = (
      await this.llmService.invokeGamified(message, gameChatId)
    ).pipe(
      tap((value) => {
        buffer.push(value);
      }),
      finalize(() => void this.pushInteractions(gameChatId, buffer)),
    );
    return responseObservable$;
  }

  async pushInteractions(gameChatId: string, interactions: Interaction[]) {
    const thread = await this.gamechatRepository.findOneByOrFail({
      id: gameChatId,
    });
    const filteredInteractions = interactions.filter(
      (i) => i.type !== 'ai-chunk',
    );
    thread.thread.push(...filteredInteractions);
    await this.gamechatRepository.save(thread);
  }
}
