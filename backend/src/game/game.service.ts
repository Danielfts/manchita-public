import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { CreateGameDto } from './dto/create-game.dto';
import { UpdateGameDto } from './dto/update-game.dto';
import { InjectRepository } from '@nestjs/typeorm';
import { Game } from './entities/game.entity';
import { In, Repository } from 'typeorm';
import { GameChat } from './entities/game-chat.entity';
import { ChapterCompleteEvent, LlmService } from 'src/llm/llm.service';
import { Chapter } from 'src/chapter/entities/chapter.entity';
import { catchError, concatMap, filter, finalize, from, of, tap } from 'rxjs';
import { Interaction } from 'src/chats/dto/interaction';
import { ReactionType } from 'src/chats/dto/reaction.dto';
import { GameChapterCompletions } from './entities/game-chapter-completions';
import { UsersMedals } from 'src/medal/entities/users-medals.entity';
import { Medal } from 'src/medal/entities/medal.entity';
import { UserRole } from 'src/user/entities/user.entity';
import { buildPaginatedResult, PaginatedResult } from 'src/shared';
import { SupervisionService } from 'src/user/supervision.service';
import { toContentOwner } from 'src/user/dto/content-owner.dto';
import {
  countVisibleMessages,
  visibleMessageCountSql,
} from 'src/chats/thread.utils';
import { FindConversationsQueryDto } from 'src/chats/dto/find-conversations-query.dto';
import { journalEntryCountSql } from './journal-sql';
import { buildStudentDossier } from './student-dossier';
import {
  contentFilterCategories,
  contentFilterInteraction,
  isContentFilterError,
} from 'src/llm/content-filter';
import {
  gameConversationFromRaw,
  gameConversationQuery,
} from './conversation-query';
import {
  GameChatConversationDto,
  GameConversationDetailDto,
  GameConversationSummaryDto,
} from './dto/game-conversation-overview.dto';
import {
  FindJournalsQueryDto,
  JOURNAL_SORT_EXPRESSIONS,
} from './dto/find-journals-query.dto';
import {
  JournalDetailDto,
  JournalSummaryDto,
} from './dto/journal-overview.dto';

/**
 * GameService
 *
 * Manages game lifecycle, chapter progression, and chat interactions for the Manchita educational game.
 * Handles game creation, chapter management, and integration with the LLM service for AI-driven conversations.
 */
@Injectable()
export class GameService {
  constructor(
    @InjectRepository(Game) private readonly gameRepository: Repository<Game>,
    @InjectRepository(GameChat)
    private readonly gamechatRepository: Repository<GameChat>,
    @InjectRepository(GameChapterCompletions)
    private readonly gameChapterCompletionsRepository: Repository<GameChapterCompletions>,
    @InjectRepository(UsersMedals)
    private readonly usersMedalsRepository: Repository<UsersMedals>,
    @InjectRepository(Medal)
    private readonly medalRepository: Repository<Medal>,
    @InjectRepository(Chapter)
    private readonly chapterRepository: Repository<Chapter>,
    private readonly llmService: LlmService,
    private readonly supervision: SupervisionService,
  ) {}

  /**
   * Create a new game instance for a user
   *
   * @param {CreateGameDto} createGameDto - DTO containing game creation data (name, story)
   * @param {string} userId - ID of the user creating the game
   * @returns {Promise<Game>} The created game with associated chats for all chapters
   *
   * @description
   * Creates a new game and initializes GameChat records for each chapter in the specified story.
   * All chapters are automatically created and linked to the game, sorted by index.
   * No chapters are initially marked as completed.
   */
  create(createGameDto: CreateGameDto, userId: string) {
    const { name } = createGameDto;
    const result = this.gameRepository.manager.transaction(async (manager) => {
      const savedGame = await manager.save(
        this.gameRepository.create({ name: name || undefined, userId }),
      );
      // Load chapters 1-10 (Story 1) only on game creation
      // Story 2 (chapters 11-20) will be unlocked when Story 1 Chapter 10 is completed
      const chapters = (await manager.find(Chapter))
        .filter((item) => item.story === 1)
        .sort((a, b) => a.index - b.index);
      const chatsToSave = [];
      for (const ch of chapters) {
        const chat = this.gamechatRepository.create({
          gameId: savedGame.id,
          chapterId: ch.id,
        });
        chatsToSave.push(chat);
      }
      const savedChats = await manager.save(chatsToSave);
      savedGame.chats = savedChats;

      savedGame.completedChapters = [];

      return savedGame;
    });
    return result;
  }

  /**
   * Create a new chat thread within a specific chapter of a game
   *
   * @param {string} gameId - ID of the game
   * @param {string} chapterId - ID of the chapter where chat will be created
   * @param {string} doneBy - ID of the user performing the action (must own the game)
   * @returns {Promise<GameChat>} The newly created GameChat entity
   * @throws {NotFoundException} If the game is not found or not owned by the user
   */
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

  /**
   * Retrieve a specific chat from a chapter within a game
   *
   * @param {string} gameId - ID of the game
   * @param {string} chapterId - ID of the chapter
   * @param {string} chatId - ID of the chat to retrieve
   * @param {string} doneBy - ID of the user making the request (must own the game)
   * @returns {Promise<GameChat>} The requested GameChat entity
   * @throws {NotFoundException} If chat not found or user does not own the game
   * @throws {ForbiddenException} If user is not the game owner
   */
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

  /**
   * Retrieve all games for a user
   *
   * @param {string} userId - ID of the user
   * @returns {Promise<Game[]>} Array of games owned by the user, sorted by most recently updated
   *
   * @description
   * Retrieves all games with their associated chats and completed chapters.
   * Chats are sorted by chapter index within each game.
   */
  async findAll(userId: string) {
    const games = await this.gameRepository.find({
      where: { userId },
      order: { updatedAt: 'DESC' },
      relations: { chats: { chapter: true }, completedChapters: true },
    });
    for (const g of games) {
      g.chats.sort((a, b) => a.chapter.index - b.chapter.index);
    }
    return games;
  }

  /** Chapter entries in the journal of the game aliased as `game`. */
  private static readonly ENTRY_COUNT_SQL = journalEntryCountSql('game');

  private static readonly COMPLETED_COUNT_SQL = `(SELECT COUNT(*)::int FROM game_chapter_completions gcc WHERE gcc.game_id = game.id AND gcc.deleted_at IS NULL)`;

  /**
   * Lists the journals of every user the actor outranks, one row per game.
   *
   * Sorting happens in SQL over an allow-listed set of columns (including the
   * two computed counts) so that paging stays consistent; `id` is the
   * tie-breaker so page boundaries are deterministic. Omitting `limit` returns
   * every row, matching how the user admin table loads.
   *
   * @param query - Pagination, sorting and filtering parameters
   * @param actorId - The ID of the user performing the request
   * @returns One page of journal summaries
   * @throws ForbiddenException - If the actor outranks nobody
   */
  async findJournalsForActor(
    query: FindJournalsQueryDto,
    actorId: string,
  ): Promise<PaginatedResult<JournalSummaryDto>> {
    const { page, limit, sortBy, sortOrder, onlyWithEntries, userId } = query;
    const visibleRoles = await this.supervision.resolveSupervisedRoles(actorId);

    const base = this.gameRepository
      .createQueryBuilder('game')
      .innerJoin('game.user', 'owner')
      .where('owner.role IN (:...visibleRoles)', { visibleRoles });

    if (userId) {
      base.andWhere('owner.id = :userId', { userId });
    }
    if (onlyWithEntries) {
      base.andWhere(`${GameService.ENTRY_COUNT_SQL} > 0`);
    }

    const total = await base.clone().getCount();

    const rows = await base
      .select([
        'game.id AS game_id',
        'game.name AS game_name',
        'game.points AS points',
        'game.unlocked_story2_at AS unlocked_story2_at',
        'game.created_at AS created_at',
        'game.updated_at AS updated_at',
        'owner.id AS user_id',
        'owner.ldap_username AS ldap_username',
        'owner.given_name AS given_name',
        'owner.last_name AS last_name',
        'owner.email AS email',
        'owner.program AS program',
        'owner.semester AS semester',
        'owner.role AS role',
      ])
      .addSelect(GameService.ENTRY_COUNT_SQL, 'entry_count')
      .addSelect(GameService.COMPLETED_COUNT_SQL, 'completed_chapter_count')
      .orderBy(JOURNAL_SORT_EXPRESSIONS[sortBy], sortOrder)
      .addOrderBy('game.id', 'ASC')
      .limit(limit)
      .offset(limit ? (page - 1) * limit : undefined)
      .getRawMany<Record<string, unknown>>();

    const items = rows.map(
      (row): JournalSummaryDto => ({
        gameId: row.game_id as string,
        gameName: row.game_name as string | null,
        points: Number(row.points),
        entryCount: Number(row.entry_count),
        completedChapterCount: Number(row.completed_chapter_count),
        unlockedStory2At: row.unlocked_story2_at as Date | null,
        createdAt: row.created_at as Date,
        updatedAt: row.updated_at as Date,
        userId: row.user_id as string,
        ldapUsername: row.ldap_username as string,
        givenName: row.given_name as string,
        lastName: row.last_name as string,
        email: row.email as string,
        program: row.program as string,
        semester: Number(row.semester),
        role: row.role as UserRole,
      }),
    );

    return buildPaginatedResult(items, total, page, limit);
  }

  /**
   * Reads one journal belonging to a user the actor outranks.
   *
   * The rank check is part of the lookup rather than a follow-up assertion, so
   * a journal the actor may not read is indistinguishable from one that does
   * not exist — the global `NotFoundFilter` turns the miss into a 404.
   *
   * @param gameId - ID of the game whose journal is requested
   * @param actorId - The ID of the user performing the request
   * @returns The journal plus its owner's identifying fields
   * @throws ForbiddenException - If the actor outranks nobody
   * @throws EntityNotFoundError - If no such game belongs to a visible user
   */
  async findJournalForActor(
    gameId: string,
    actorId: string,
  ): Promise<JournalDetailDto> {
    const visibleRoles = await this.supervision.resolveSupervisedRoles(actorId);

    const game = await this.gameRepository.findOneOrFail({
      where: { id: gameId, user: { role: In(visibleRoles) } },
      relations: { user: true, completedChapters: true },
    });

    const journal = game.journal ?? {};

    return {
      gameId: game.id,
      gameName: game.name,
      points: game.points,
      entryCount: Object.keys(journal).length,
      completedChapterCount: game.completedChapters?.length ?? 0,
      unlockedStory2At: game.unlockedStory2At,
      createdAt: game.createdAt,
      updatedAt: game.updatedAt,
      journal,
      owner: {
        id: game.user.id,
        ldapUsername: game.user.ldapUsername,
        givenName: game.user.givenName,
        lastName: game.user.lastName,
        email: game.user.email,
        program: game.user.program,
        semester: game.user.semester,
        role: game.user.role,
      },
    };
  }

  /**
   * Lists the games of every user the actor outranks, with their conversation
   * counts, most recently played first. Every visible row is returned; the
   * browser searches, sorts and pages client-side.
   *
   * @param query - Owner and "only with messages" filters
   * @param actorId - The ID of the user performing the request
   * @throws ForbiddenException - If the actor outranks nobody
   */
  async findGameConversationsForActor(
    query: FindConversationsQueryDto,
    actorId: string,
  ): Promise<GameConversationSummaryDto[]> {
    const roles = await this.supervision.resolveSupervisedRoles(actorId);
    const rows = await gameConversationQuery(this.gameRepository, roles, query)
      .orderBy('last_activity_at', 'DESC', 'NULLS LAST')
      .addOrderBy('game.id', 'ASC')
      .getRawMany<Record<string, unknown>>();
    return rows.map(gameConversationFromRaw);
  }

  /**
   * Reads one game of a user the actor outranks, with every chapter attempt
   * (without threads) so the viewer can lay out chapters and attempts the way
   * the student sees them. A game the actor may not read 404s.
   *
   * @throws ForbiddenException - If the actor outranks nobody
   * @throws EntityNotFoundError - If no such game belongs to a visible user
   */
  async findGameConversationForActor(
    gameId: string,
    actorId: string,
  ): Promise<GameConversationDetailDto> {
    const roles = await this.supervision.resolveSupervisedRoles(actorId);
    const game = await this.gameRepository.findOneOrFail({
      where: { id: gameId, user: { role: In(roles) } },
      relations: { user: true, completedChapters: true },
    });
    const attempts = await this.gamechatRepository
      .createQueryBuilder('attempt')
      .select([
        'attempt.id AS id',
        'attempt.chapter_id AS chapter_id',
        'attempt.created_at AS created_at',
        'attempt.updated_at AS updated_at',
      ])
      .addSelect(visibleMessageCountSql('attempt.thread'), 'message_count')
      .where('attempt.game_id = :gameId', { gameId })
      .orderBy('attempt.created_at', 'ASC')
      .addOrderBy('attempt.id', 'ASC')
      .getRawMany<Record<string, unknown>>();

    const completedChapterIds = new Set(
      game.completedChapters
        .map((completion) => completion.chapterId)
        .filter((chapterId): chapterId is string => !!chapterId),
    );

    return {
      gameId: game.id,
      gameName: game.name,
      points: game.points,
      unlockedStory2At: game.unlockedStory2At,
      createdAt: game.createdAt,
      updatedAt: game.updatedAt,
      completedChapterIds: [...completedChapterIds],
      chats: attempts.map((row) => ({
        id: row.id as string,
        chapterId: row.chapter_id as string,
        createdAt: row.created_at as Date,
        updatedAt: row.updated_at as Date,
        messageCount: Number(row.message_count),
      })),
      owner: toContentOwner(game.user),
    };
  }

  /**
   * Reads one chapter attempt of a game belonging to a user the actor
   * outranks. The rank check is part of the lookup, so a forbidden attempt 404s.
   *
   * @throws ForbiddenException - If the actor outranks nobody
   * @throws EntityNotFoundError - If no such attempt belongs to a visible user
   */
  async findGameChatForActor(
    gameId: string,
    chatId: string,
    actorId: string,
  ): Promise<GameChatConversationDto> {
    const roles = await this.supervision.resolveSupervisedRoles(actorId);
    const chat = await this.gamechatRepository.findOneOrFail({
      where: { id: chatId, gameId, game: { user: { role: In(roles) } } },
    });
    const thread = chat.thread ?? [];
    return {
      id: chat.id,
      gameId: chat.gameId,
      chapterId: chat.chapterId ?? '',
      createdAt: chat.createdAt,
      updatedAt: chat.updatedAt,
      messageCount: countVisibleMessages(thread),
      thread,
    };
  }

  /**
   * Retrieve a single game by ID
   *
   * @param {number} id - ID of the game
   * @returns {string} Placeholder message (not yet implemented)
   *
   * @deprecated This method is not fully implemented
   */
  findOne(id: number) {
    return `This action returns a #${id} game`;
  }

  /**
   * Retrieve all chats for a specific chapter within a game
   *
   * @param {string} gameId - ID of the game
   * @param {string} chapterId - ID of the chapter
   * @param {string} userId - ID of the user (must own the game)
   * @returns {Promise<GameChat[]>} Array of chats in the specified chapter
   * @throws {NotFoundException} If game is not found or not owned by user
   *
   * @description
   * Fetches all chat threads associated with a specific chapter in a game.
   * Performs client-side filtering; consider optimizing the underlying SQL query.
   *
   * @todo Optimize SQL query to perform filtering at database level
   */
  async findChatsByChapter(gameId: string, chapterId: string, userId: string) {
    // TODO optimize sql query
    const game = await this.gameRepository.findOneOrFail({
      where: { userId, id: gameId },
      relations: { chats: true },
    });
    const chats = game.chats.filter((v) => v.chapterId === chapterId);
    return chats;
  }

  /**
   * Update a game's information
   *
   * @param {string} id - ID of the game to update
   * @param {UpdateGameDto} updateGameDto - DTO containing fields to update
   * @param {string} userId - ID of the user performing the update (must own the game)
   * @returns {Promise<Game>} The updated game entity
   * @throws {NotFoundException} If game is not found or not owned by user
   */
  async update(id: string, updateGameDto: UpdateGameDto, userId: string) {
    let game = await this.gameRepository.findOneByOrFail({ id, userId });
    game = { ...game, ...updateGameDto };
    return await this.gameRepository.save(game);
  }

  /**
   * Delete a game
   *
   * @param {string} id - ID of the game to delete
   * @returns {Promise<Game>} The deleted game entity
   * @throws {NotFoundException} If game is not found
   */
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

  /**
   * Send a message prompt to the LLM for a game chat and stream the response
   *
   * @param {string} gameChatId - ID of the GameChat thread
   * @param {string} message - User's message to send to the LLM
   * @param {string} doneBy - ID of the user sending the message (must own the game)
   * @returns {Observable<Interaction>} Observable stream of interactions from the LLM
   * @throws {NotFoundException} If gameChatId is not found
   * @throws {ForbiddenException} If user does not own the game
   *
   * @description
   * Invokes the LLM with the user message and streams the response as interactions.
   * Automatically saves interactions to the chat thread upon completion.
   * Determines if conversation should resume based on previous AI interactions.
   */
  async prompt(gameChatId: string, message: string, doneBy: string) {
    const thread = await this.gamechatRepository.findOne({
      where: { id: gameChatId },
      relations: { game: { user: true }, chapter: true },
    });
    if (thread === null) {
      throw new NotFoundException();
    } else if (thread.game.userId !== doneBy) {
      throw new ForbiddenException();
    }
    const buffer: Interaction[] = [];
    const resume = thread.thread.some(
      (v) => v.type == 'ai' && v.name !== 'cutscene_message',
    );
    // Story-2 chapters additionally receive a scoped summary of what the
    // student has already recorded, so they neither re-ask nor invent. Story 1
    // is unaffected: buildStudentDossier returns empty fields for chapters 1-10.
    const graphState = {
      ...thread.game.persistentState,
      ...buildStudentDossier(
        thread.game.journal,
        thread.game.persistentState,
        thread.chapter.index,
      ),
    };
    const responseObservable$ = (
      await this.llmService.invokeGamified(
        message,
        gameChatId,
        thread.chapter.index,
        thread.game.user.givenName,
        resume,
        graphState,
      )
    ).pipe(
      concatMap((value) => {
        if (
          typeof value === 'object' &&
          'type' in value &&
          (value as ChapterCompleteEvent).type === 'COMPLETE'
        ) {
          const { journalData, carryOverData } = value as ChapterCompleteEvent;
          return from(
            this.completeChapterAndAddMedal(
              doneBy,
              thread.gameId,
              thread.chapterId!,
              thread.chapter.index,
              journalData,
              carryOverData,
            ),
          ).pipe(concatMap(() => of('COMPLETE')));
        } else return of(value);
      }),
      // Azure's content filter rejects the whole request with a 400 when it
      // mis-scores a student's wording. Swap it for an in-narrative nudge so
      // the stream ends normally instead of dying mid-chapter, and the student
      // can rephrase. See `src/llm/content-filter.ts` for when that recovers
      // the chapter and when it does not.
      catchError((error: unknown) => {
        if (!isContentFilterError(error)) throw error;
        console.warn(
          `Azure content filter rejected a prompt on game chat ${gameChatId} ` +
            `(chapter ${thread.chapter.index}): ${contentFilterCategories(error)}`,
        );
        return of(contentFilterInteraction());
      }),
      tap((value) => {
        if (
          typeof value === 'object' &&
          value !== null &&
          'content' in value &&
          'reaction' in value &&
          'name' in value
        ) {
          buffer.push(value);
        }
      }),
      finalize(() => void this.pushInteractions(gameChatId, buffer)),
    );
    return responseObservable$;
  }

  async autoGenerateResponse(gameChatId: string, doneBy: string) {
    const thread = await this.gamechatRepository.findOne({
      where: { id: gameChatId },
      relations: { game: true },
    });
    if (thread === null) {
      throw new NotFoundException();
    }
    if (thread.game.userId !== doneBy) {
      throw new ForbiddenException();
    }
    const threadContext = this.formatThreadContext(thread.thread);
    return (
      await this.llmService.invokeAutoGenerate(threadContext, gameChatId)
    ).pipe(filter((value) => value.content.trim().length > 0));
  }

  private formatThreadContext(thread: Interaction[]): string {
    return thread
      .map((interaction) => {
        const role = interaction.type === 'human' ? 'Usuario' : 'Asistente';
        return `${role}: ${interaction.content}`;
      })
      .join('\n\n');
  }

  /**
   * Save interactions to a game chat thread
   *
   * @param {string} gameChatId - ID of the GameChat thread
   * @param {Interaction[]} interactions - Array of interactions to save (filters out 'ai-chunk' types)
   * @returns {Promise<void>}
   *
   * @description
   * Appends interactions to the thread history of a GameChat.
   * Automatically filters out 'ai-chunk' type interactions before saving.
   * Errors are caught and logged to console without throwing.
   */
  async pushInteractions(gameChatId: string, interactions: Interaction[]) {
    try {
      const thread = await this.gamechatRepository.findOneByOrFail({
        id: gameChatId,
      });
      const filteredInteractions = interactions.filter(
        (i) => i.type !== 'ai-chunk',
      );
      thread.thread.push(...filteredInteractions);
      await this.gamechatRepository.save(thread);
    } catch (error) {
      console.error(error);
    }
  }

  async completeChapterAndAddMedal(
    userId: string,
    gameId: string,
    chaperId: string,
    chapterIndex: number,
    journalData: Record<string, unknown> | null,
    carryOverData: Record<string, unknown> | null,
  ) {
    // Order matters: this sequence is not transactional, so the durable record
    // of what the student produced is written before the cosmetic rewards. A
    // failure awarding a medal must never cost the journal entry.
    await this.addGameChapterCompletion(gameId, chaperId);
    if (journalData) {
      await this.saveJournalEntry(gameId, chapterIndex, journalData);
    }
    if (carryOverData) {
      await this.savePersistentStateEntry(gameId, carryOverData);
    }
    await this.awardPointsToUser(userId, gameId, chaperId);
    await this.addMedalToUser(userId, chaperId);

    // Unlock Story 2 when Story 1 Chapter 10 is completed
    if (chapterIndex === 10) {
      await this.unlockStory2(gameId);
    }

    // Story 2 ends at chapter 20; record when the whole journey was finished.
    if (chapterIndex === 20) {
      await this.markStory2Completed(gameId);
    }
  }

  /**
   * Merge a chapter's journal entry into the game's JSONB journal column.
   * Uses PostgreSQL's || operator so other chapters' entries are never overwritten.
   *
   * @param {string} gameId - ID of the game
   * @param {number} chapterIndex - Chapter number used as the JSON key
   * @param {Record<string, unknown>} data - Structured journal data extracted by the LLM
   */
  async saveJournalEntry(
    gameId: string,
    chapterIndex: number,
    data: Record<string, unknown>,
  ): Promise<void> {
    const entry = JSON.stringify({ [chapterIndex]: data });
    // Bound parameter, not interpolation: this payload is LLM-extracted Spanish
    // prose and a single apostrophe would otherwise break the statement.
    await this.gameRepository.manager.query(
      `UPDATE game SET journal = journal || $1::jsonb WHERE id = $2`,
      [entry, gameId],
    );
  }

  async savePersistentStateEntry(
    gameId: string,
    data: Record<string, unknown>,
  ): Promise<void> {
    const entry = JSON.stringify(data);
    // Bound parameter, not interpolation — see saveJournalEntry.
    await this.gameRepository.manager.query(
      `UPDATE game SET persistent_state = persistent_state || $1::jsonb WHERE id = $2`,
      [entry, gameId],
    );
  }

  /**
   * Award points to a game upon chapter completion
   *
   * @param {string} userId - ID of the user (unused, kept for call-site compatibility)
   * @param {string} gameId - ID of the game to award points to
   * @param {string} chapterId - ID of the completed chapter
   * @returns {Promise<void>}
   *
   * @description
   * Determines the attempt number by counting how many times the chapter has
   * already been completed in this game (after the current save, so count - 1
   * is used as the index). Uses the chapter's pointAwards array to look up the
   * points for that attempt. If the attempt index is out of bounds, no points
   * are awarded. Increments the game's points balance.
   */
  async awardPointsToUser(
    userId: string,
    gameId: string,
    chapterId: string,
  ): Promise<void> {
    const [chapter, completionCount] = await Promise.all([
      this.chapterRepository.findOneOrFail({ where: { id: chapterId } }),
      this.gameChapterCompletionsRepository.count({
        where: { chapterId, gameId },
      }),
    ]);

    // completionCount already includes the current completion, so use index = count - 1
    const attemptIndex = completionCount - 1;
    const points = chapter.pointAwards[attemptIndex] ?? 0;

    if (points === 0) return;

    await this.gameRepository.increment({ id: gameId }, 'points', points);
  }

  async addMedalToUser(userId: string, chapterId: string) {
    // Find the first medal associated with this chapter
    const medal = await this.medalRepository.findOne({
      where: { chapterId },
    });

    if (!medal) {
      // Not fatal. This runs inside an untransacted completion sequence, so
      // throwing here used to abandon the rest of it. A chapter with no seeded
      // medal should still complete, award points and save its journal entry.
      console.warn(`No medal found for chapter ${chapterId}; skipping award.`);
      return null;
    }

    // Create a UsersMedals record to associate the medal with the user
    const userMedal = this.usersMedalsRepository.create({
      userId,
      medalId: medal.id,
    });

    try {
      return await this.usersMedalsRepository.save(userMedal);
    } catch (error: unknown) {
      // Silently handle unique constraint violations (user already has this medal)
      // PostgreSQL error code 23505 = unique_violation
      const isUniqueConstraintError =
        error &&
        typeof error === 'object' &&
        'code' in error &&
        (error as Record<string, unknown>).code === '23505';

      if (isUniqueConstraintError) {
        return null;
      }
      throw error;
    }
  }

  /**
   * Spend Mofids from a game's balance with validation
   *
   * @param {string} gameId - ID of the game
   * @param {number} amount - Amount of Mofids to spend
   * @param {string} reason - Reason for spending (e.g., "Secret Route", "Dice Re-roll")
   * @returns {Promise<boolean>} True if spending succeeded, false if insufficient balance
   *
   * @description
   * Validates that the game has sufficient Mofid balance, then:
   * - Deducts the amount from game.points
   * - Records the transaction in mofidTransactions array
   * - Returns true on success, false on insufficient balance
   */
  async spendMofids(
    gameId: string,
    amount: number,
    reason: string,
  ): Promise<boolean> {
    const game = await this.gameRepository.findOneOrFail({
      where: { id: gameId },
    });

    // Check balance
    if (game.points < amount) {
      return false;
    }

    // Deduct points
    await this.gameRepository.decrement({ id: gameId }, 'points', amount);

    // Record transaction
    const transaction = {
      amount,
      reason,
      timestamp: Date.now(),
    };

    game.mofidTransactions = game.mofidTransactions || [];
    game.mofidTransactions.push(transaction);

    await this.gameRepository.save(game);

    return true;
  }

  /**
   * Mark a chapter as completed for a game
   *
   * @param {string} gameId - ID of the game
   * @param {string} chapterId - ID of the chapter being completed
   * @returns {Promise<GameChapterCompletions>} The created GameChapterCompletions record
   *
   * @description
   * Records the completion of a chapter for a specific game.
   * Creates a new entry in the GameChapterCompletions table to track progress.
   * Uses a unique index to prevent duplicate completion records for the same game-chapter pair.
   */
  async addGameChapterCompletion(gameId: string, chapterId: string) {
    const completion = this.gameChapterCompletionsRepository.create({
      gameId,
      chapterId,
    });
    return await this.gameChapterCompletionsRepository.save(completion);
  }

  /**
   * Unlock Story 2 for a game by setting the unlockedStory2At timestamp
   *
   * @param {string} gameId - ID of the game to unlock Story 2 for
   * @returns {Promise<void>}
   *
   * @description
   * Sets the unlockedStory2At timestamp to now and creates GameChat entries
   * for chapters 11-20 (Story 2 chapters).
   */
  async unlockStory2(gameId: string): Promise<void> {
    // Check if Story 2 is already unlocked
    const game = await this.gameRepository.findOneOrFail({
      where: { id: gameId },
    });

    await this.gameRepository.manager.transaction(async (manager) => {
      // Only stamp the timestamp the first time.
      if (game.unlockedStory2At === null) {
        await manager.update(
          Game,
          { id: gameId },
          { unlockedStory2At: new Date() },
        );
      }

      // Load chapters 11-20 (Story 2) and create any GameChat entries that are
      // missing. This is deliberately self-healing rather than an early return:
      // games that finished Story 1 before chapters 11-20 were seeded have the
      // unlock timestamp but no chats, which leaves the Story 2 UI with nothing
      // to open.
      const story2Chapters = (await manager.find(Chapter))
        .filter((item) => item.story === 2)
        .sort((a, b) => a.index - b.index);

      const existing = await manager.find(GameChat, { where: { gameId } });
      const existingChapterIds = new Set(existing.map((c) => c.chapterId));

      const chatsToSave = story2Chapters
        .filter((ch) => !existingChapterIds.has(ch.id))
        .map((ch) =>
          this.gamechatRepository.create({
            gameId,
            chapterId: ch.id,
          }),
        );

      if (chatsToSave.length > 0) {
        await manager.save(chatsToSave);
      }
    });
  }

  /**
   * Record that a game finished Story 2 (chapter 20).
   *
   * @param {string} gameId - ID of the game
   * @returns {Promise<void>}
   *
   * @description
   * Sets `completedStory2At` the first time chapter 20 is completed. Replaying
   * chapter 20 does not move the timestamp, so it always records the first time
   * the student reached the end of Thesina.
   */
  async markStory2Completed(gameId: string): Promise<void> {
    const game = await this.gameRepository.findOneOrFail({
      where: { id: gameId },
    });
    if (game.completedStory2At !== null) return;
    await this.gameRepository.update(
      { id: gameId },
      { completedStory2At: new Date() },
    );
  }

  /**
   * Mark all chapters as completed for a game
   *
   * @param {string} gameId - ID of the game to complete all chapters for
   * @param {string} userId - ID of the user performing the action (must own the game)
   * @returns {Promise<GameChapterCompletions[]>} Array of created GameChapterCompletions records
   * @throws {NotFoundException} If game is not found or not owned by user
   *
   * @description
   * Creates GameChapterCompletions records for all chapters in the game's story.
   * Uses bulk operations within a transaction for efficiency.
   * The unique constraint on [gameId, chapterId] prevents duplicate completion records.
   * Chapters are processed in order by their index within the story.
   */
  async completeAllChaptersInGame(gameId: string, userId: string) {
    // Find the game first to get the story and validate ownership
    const game = await this.gameRepository.findOneOrFail({
      where: { id: gameId, userId },
    });

    // This shortcut stands in for playing Story 1, so it has to unlock Story 2
    // the same way finishing chapter 10 would. Without this, the shortcut can
    // never reach Story 2 and there is no way to test it short of playing ten
    // chapters by hand.
    await this.unlockStory2(gameId);

    return this.gameRepository.manager.transaction(async (manager) => {
      // Every chapter of both stories: Story 2 is unlocked immediately above.
      const chapters = (await manager.find(Chapter)).sort(
        (a, b) => a.story - b.story || a.index - b.index,
      );

      // Create completion entities for all chapters
      const completionsToSave = [];
      for (const ch of chapters) {
        const completion = this.gameChapterCompletionsRepository.create({
          gameId: game.id,
          chapterId: ch.id,
        });
        completionsToSave.push(completion);
      }

      // Save all completions in bulk
      const savedCompletions = await manager.save(completionsToSave);
      return savedCompletions;
    });
  }

  /**
   * Array of introduction narrative messages presented to users at the start of their journey.
   * These cutscene messages establish the game's narrative and explain the learning objectives.
   */
  introLines = [
    '¡Bienvenido, viajero! Mi nombre es Manchita, y soy tu explorador experto en esta travesía que te llevará a consolidar el tema, la problemática y los objetivos de tu trabajo de grado. Antes de iniciar el camino, permíteme contarte un poco sobre quién soy y cómo te acompañaré.',
    'Imagínate un extenso territorio que representa tu trabajo de grado. Está lleno de valles de incógnitas, senderos de decisiones y presenta una frontera de objetivos por conquistar. Yo, Manchita, he recorrido estos parajes en muchas expediciones anteriores, ayudando a exploradores como tú a planear sus rutas de investigación y diseño.',
    'Mi misión en esta aventura inicial es la de:\n1. Ayudarte a definir el tema que deseas investigar o desarrollar.\n2. Apoyo en la búsqueda de la modalidad de trabajo de grado.\n3. Realizar una exploración previa para la elaboración de un borrador de anteproyecto de trabajo de grado. Con el material que construiremos en la Bitacora del explorador.',
    'Durante el trayecto, iremos pasando por distintos "juegos" o mini actividades, cada uno con su propia narrativa. Te plantearé preguntas, situaciones hipotéticas y, a veces, retos específicos que deberás superar para avanzar en tu expedición académica. Te invito a que te des tu tiempo y pienses las respuestas para que los resultados te resulten útiles, yo trabajo con la información que me das, por lo que entre más preciso seas, más preciso seré. Pero eso sí, aunque me caes bien, no te la pondré fácil, no pienses que soy malo, es por tu bien. En cada avance, según tu desempeño, te daré Mofids que te servirán comprar mejoras y los necesitarás para definir la problemática de tu proyecto de grado con mi versión de Manchita Explora.',
    'Ahora, a lo largo del camino:\n+ Te haré cuestionamientos que te ayuden a reflexionar y delimitar mejor tus ideas. En estos, cuando sean muchos, te pondré numeradores para que me relaciones tus preguntas con cada número.\n+ Te mostraré ejemplos o plantillas para que sepas cómo organizar tu información. Pídemelos cuando los necesites.\n+ Daré retroalimentación a tus respuestas, de modo que sepas cuándo vas por el camino correcto o cuándo es necesario ajustarlo.',
    'Te acompañaré hasta el punto en el que tengas una idea base de tu trabajo de grado que será el paso a la frontera de un nuevo territorio -un borrador de anteproyecto de tu trabajo de grado-, en ese punto podríamos abordar una siguiente etapa en la que lleguemos hasta la definición del problema. Cuando estemos listos para la siguiente etapa, yo te presentaré un nuevo entorno dentro de esta gran aventura.',
    '+ Ya cuentas con cierta noción de tu Ruta Cronológica y tienes una Exploración de Terreno preliminar, ¿cierto? Con esos cimientos, podemos iniciar el recorrido. Si no los tienes te puedo ayudar a darte ideas para crearlos.\n+ Si en algún punto te sientes perdido, recuerda que tu Bitácora del Explorador será la herramienta donde irás anotando cada progreso e idea relevante.\n+ También revisa y guarda las conversaciones que vamos teniendo que quedan registradas, esa información podrás profundizarla con una investigación más precisa.\n+ Cuando nuestras conversaciones se hagan muy extensas o sientas que los resultados divagan un poco (lo siento no soy infalible), te recomiendo hacer otra nueva conversación en la que resumas lo trabajado y puedas avanzar con más detalle.',
    'Ten en cuenta que solo soy una ayuda para tu trabajo, pero tú eres quien tiene que tomar las decisiones y sobre todo, consulta tus propuestas con tus profesores, yo puedo cometer imprecisiones y tus profes ya tienen mucha experiencia, siempre es mejor llevar avances que presentar solo una hoja en blanco.',
    '¿Listo para alzar la vista y escoger tu Horizonte Temático? aplícate protector solar, ponte sombrero, ajusta tus botas y acompáñame, que la aventura apenas comienza.',
  ];

  /**
   * Prologue for story 2 (Thesina), drawn from the Manchita Explora ch1 script.
   * Selected by chapter, not by caller: see resolveIntroLines.
   */
  story2IntroLines = [
    'Has cruzado la frontera. El aire es diferente. Una mezcla de niebla antigua y sol firme te da la bienvenida a Thesina, una tierra que solo pueden explorar quienes ya consolidaron su horizonte temático.',
    'Frente a ti se levanta el Paso Fronterizo de Thesina: una antigua puerta de piedra marcada con los nombres y los símbolos de quienes pasaron antes que tú. Yo te esperaba aquí. Soy Manchita Explora.',
    '"Bienvenido a Thesina. Aquí cada paso tiene un propósito, cada decisión deja rastro. Ya no estamos especulando: aquí se construye con intención. Este lugar está lleno de senderos invisibles, pero tú y yo ya sabemos cómo mirar más allá. Yo, Manchita Explora, seré tu guía... por un rato más."',
    'Este territorio tiene diez zonas. En ellas definirás tu tema y tu problemática, trazarás objetivos, sacudirás tus ideas, organizarás tus actividades, recortarás lo que no cabe, aprenderás a sustentar lo que afirmas y marcarás tus tiempos. Al final, todo eso será un solo documento: tu propuesta de grado.',
    'Una advertencia antes de empezar: aquí soy más exigente. Voy a señalarte cuando algo suene bien pero no diga nada, y voy a pedirte que lo reformules. No es dureza, es que del otro lado te espera un jurado. Abre tu bitácora, viajero. Empecemos.',
  ];

  /**
   * Pick the prologue that belongs to a chat's chapter.
   *
   * Resolved server-side from `chapter.story` rather than from a query
   * parameter, so a client cannot ask for the wrong story's narration.
   */
  private async resolveIntroLines(chatId: string): Promise<string[]> {
    const chat = await this.gamechatRepository.findOne({
      where: { id: chatId },
      relations: { chapter: true },
    });
    return chat?.chapter?.story === 2 ? this.story2IntroLines : this.introLines;
  }

  /**
   * Check if an introduction line exists at the specified index
   *
   * @param {number} index - Index of the intro line to check
   * @throws {NotFoundException} If index is >= introLines.length
   *
   * @deprecated Use validation within invokeIntro method instead
   */
  checkIntroLineExists(index: number) {
    if (index >= this.introLines.length) {
      console.debug('Index not found');
      throw new NotFoundException();
    }
  }

  /**
   * Invoke an introduction cutscene for a user
   *
   * @param {string} userId - ID of the user
   * @param {string} chatId - ID of the GameChat thread where intro will be displayed
   * @param {number} [index] - Optional index of a specific intro line to start from
   * @returns {Observable<Interaction>} Stream of introduction interactions
   * @throws {NotFoundException} If index is out of bounds
   *
   * @description
   * Presents the game's introduction narrative to guide the user through their learning journey.
   * Can start from a specific intro line or present all lines as cutscene messages.
   */
  async invokeIntro(userId: string, chatId: string, index?: number) {
    const introLines = await this.resolveIntroLines(chatId);
    if (index !== undefined && index >= introLines.length) {
      await this.pushInteractions(
        chatId,
        introLines.map((e, i) => ({
          id: `intro-${i}`,
          content: e,
          name: 'cutscene_message',
          reaction: ReactionType.NONE,
          type: 'ai',
        })),
      );
      console.debug('Inserted conversation');
      throw new NotFoundException();
    }
    return this.llmService.invokeScript(introLines, index);
  }

  /**
   * Invoke the conclusion narrative for completion of the first stage
   *
   * @returns {Observable<Interaction>} Stream of ending narrative interactions
   *
   * @description
   * Presents the narrative conclusion message that acknowledges user progress,
   * provides encouragement, and introduces the next stage of the learning journey.
   * Signals the transition from the current game phase to more advanced territory.
   */
  async invokeEnding() {
    const lines = [
      '¡Lo lograste, explorador!',
      'Has llegado al final de esta primera gran etapa de tu travesía. Atravesaste valles de duda, sorteaste pantanos de inacción, trazaste rutas con inteligencia, y defendiste tu proyecto frente a los guardianes del conocimiento. No todos llegan hasta aquí, pero tú lo hiciste con tu mochila llena de ideas claras, decisiones valientes y una bitácora bien escrita.',
      'Del otro lado de esta frontera se extiende un nuevo territorio. Es distinto al que acabas de recorrer: más exigente, más profundo. Aquí ya no basta con imaginar caminos; ahora debes construir puentes sólidos entre la realidad y tu propuesta. Este es el momento de observar el terreno con precisión, de identificar con claridad qué problemática vas a enfrentar, a quién afecta, cómo se manifiesta, y por qué es relevante abordarla desde el diseño.',
      'También será el momento de afilar tu brújula conceptual y marcar objetivos concretos: metas alcanzables, medibles, que orienten cada paso que darás de ahora en adelante. El terreno puede parecer incierto, pero no estarás solo. Yo seguiré caminando a tu lado, aunque ahora, el desafío será más técnico y reflexivo.',
      'Bienvenido al territorio del propósito específico. Aquí es donde comienza tu verdadero proyecto. Prepara tus herramientas, abre un nuevo capítulo en tu bitácora, y sobre todo… no dejes de mirar al horizonte.',
    ];
    return this.llmService.invokeScript(lines);
  }
}
