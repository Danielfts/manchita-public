import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import {
  BehaviorSubject,
  distinctUntilChanged,
  firstValueFrom,
  shareReplay,
} from 'rxjs';
import Chapter from '../domain/chapter.dto';
import { environment } from '../../environments/environment';
import {
  ApiResponse,
  FindConversationsQuery,
  FindJournalsQuery,
  GameChatConversationDto,
  GameConversationDetailDto,
  GameConversationSummaryDto,
  PaginatedResult,
  UserJournalDetailDto,
  UserJournalSummaryDto,
} from '../domain';
import GameSaveDTO, { GameChatDto } from '../domain/game-save.dto';

@Injectable({
  providedIn: 'root',
})
export class GameService {
  private readonly http = inject(HttpClient);
  private baseUrl = environment.apiUrl;
  constructor() {}

  // Chapters
  private chapters$ = new BehaviorSubject<Chapter[]>([]);

  private requestChapters() {
    const url = `${this.baseUrl}/chapters`;
    return firstValueFrom(this.http.get<ApiResponse<Chapter[]>>(url));
  }

  private async refreshChapters() {
    if (this.chapters$.getValue().length !== 0) return;
    this.chapters$.next((await this.requestChapters()).data);
  }

  /** Every chapter of both stories, fetched once and then served from cache. */
  public async loadChapters(): Promise<Chapter[]> {
    await this.refreshChapters();
    return this.chapters$.getValue();
  }

  public getChapters() {
    if (this.chapters$.getValue().length === 0) this.refreshChapters();
    return this.chapters$
      .asObservable()
      .pipe(
        distinctUntilChanged(
          (prev, curr) => JSON.stringify(prev) === JSON.stringify(curr),
        ),
      );
  }

  // Games
  //  Get
  private games$ = new BehaviorSubject<GameSaveDTO[]>([]);

  public requestGames() {
    const url = `${this.baseUrl}/games`;
    return firstValueFrom(this.http.get<ApiResponse<GameSaveDTO[]>>(url));
  }

  public async refreshGames() {
    this.games$.next((await this.requestGames()).data);
  }

  public getGames(refresh: boolean = false) {
    if (this.games$.getValue().length === 0 || refresh) this.refreshGames();
    return this.games$.asObservable().pipe(shareReplay(1));
  }

  // Get Chats

  private requestChatsByChapter(gameid: string, chapterId: string) {
    const url = `${this.baseUrl}/games/${gameid}/chapters/${chapterId}/chats`;
    return firstValueFrom(this.http.get<ApiResponse<GameChatDto[]>>(url));
  }

  public async getChatsByChapter(gameid: string, chapterId: string) {
    // TODO add caching logic
    const result = await this.requestChatsByChapter(gameid, chapterId);
    return result;
  }

  public async getChatInChapter(
    gameid: string,
    chapterId: string,
    chatId: string,
  ) {
    const url = `${this.baseUrl}/games/${gameid}/chapters/${chapterId}/chats/${chatId}`;
    const result = await firstValueFrom(
      this.http.get<ApiResponse<GameChatDto>>(url),
    );
    return result.data;
  }

  // Create
  private requestCreateGame(name?: string) {
    const url = `${this.baseUrl}/games`;
    return firstValueFrom(
      this.http.post<ApiResponse<GameSaveDTO>>(url, { name }),
    );
  }

  public async createGame(name?: string) {
    const result = await this.requestCreateGame(name);
    const { data } = result;
    const current = this.games$.getValue();
    this.games$.next([data, ...current]);
    return result;
  }

  // Create chat in chapter

  private requestCreateChatInChapter(gameId: string, chapterId: string) {
    const url = `${this.baseUrl}/games/${gameId}/chapters/${chapterId}/chats`;
    const response = firstValueFrom(
      this.http.post<ApiResponse<GameChatDto>>(url, {}),
    );
    return response;
  }

  public createChatInChapter(gameId: string, chapterId: string) {
    return this.requestCreateChatInChapter(gameId, chapterId);
  }

  // Rename
  private requestRenameGame(id: string, name: string) {
    const url = `${this.baseUrl}/games/${id}/name`;
    return firstValueFrom(this.http.put<ApiResponse<object>>(url, { name }));
  }

  public async renameGame(id: string, name: string) {
    try {
      const result = await this.requestRenameGame(id, name);
      // Optimistic update in UI
      const current = this.games$.getValue();
      const valueIndex = current.findIndex((i) => i.id == id);
      current[valueIndex].name = name;
    } catch (error) {
      console.error(error);
    }
  }

  // Delete

  private requestDeleteGame(id: string) {
    const url = `${this.baseUrl}/games/${id}`;
    return firstValueFrom(this.http.delete(url));
  }

  public async deleteGame(id: string) {
    await this.requestDeleteGame(id);
    const current = this.games$.getValue().filter((item) => item.id !== id);
    this.games$.next(current);
  }

  private requestCompleteAllChapters(gameId: string) {
    const url = `${this.baseUrl}/games/${gameId}/complete-all-chapters`;
    return firstValueFrom(this.http.post(url, {}));
  }

  public async completeAllChapters(gameId: string) {
    return await this.requestCompleteAllChapters(gameId);
  }

  // Journals of other users (ROOT/ADMIN only)

  /**
   * Lists the journals of every user the signed-in account outranks.
   *
   * `limit` is deliberately left unset by the journal browser, so the backend
   * returns every visible row and the table searches and pages client-side —
   * the same trade-off the user admin table makes. Sorting stays server-side,
   * which is what makes the computed columns (entry and chapter counts)
   * sortable at all.
   */
  public async getUserJournals(
    query: FindJournalsQuery = {},
  ): Promise<PaginatedResult<UserJournalSummaryDto>> {
    const url = `${this.baseUrl}/games/journals`;
    let params = new HttpParams();
    if (query.sortBy) params = params.set('sortBy', query.sortBy);
    if (query.sortOrder) params = params.set('sortOrder', query.sortOrder);
    if (query.page) params = params.set('page', query.page);
    if (query.limit) params = params.set('limit', query.limit);
    if (query.onlyWithEntries) params = params.set('onlyWithEntries', true);
    if (query.userId) params = params.set('userId', query.userId);

    const response = await firstValueFrom(
      this.http.get<ApiResponse<PaginatedResult<UserJournalSummaryDto>>>(url, {
        params,
      }),
    );
    return response.data;
  }

  /** Reads one journal belonging to a user the signed-in account outranks. */
  public async getUserJournal(gameId: string) {
    const url = `${this.baseUrl}/games/journals/${gameId}`;
    const response = await firstValueFrom(
      this.http.get<ApiResponse<UserJournalDetailDto>>(url),
    );
    return response.data;
  }

  // Game conversations of other users (ROOT/ADMIN only)

  /**
   * Lists the games of every user the signed-in account outranks, with their
   * conversation counts. Every visible row comes back.
   */
  public async getUserGameConversations(
    query: FindConversationsQuery = {},
  ): Promise<GameConversationSummaryDto[]> {
    const url = `${this.baseUrl}/games/conversations`;
    let params = new HttpParams();
    if (query.userId) params = params.set('userId', query.userId);
    if (query.onlyWithMessages) params = params.set('onlyWithMessages', true);
    const response = await firstValueFrom(
      this.http.get<ApiResponse<GameConversationSummaryDto[]>>(url, {
        params,
      }),
    );
    return response.data;
  }

  /** One game with every chapter attempt (threads excluded). */
  public async getUserGameConversation(gameId: string) {
    const url = `${this.baseUrl}/games/conversations/${gameId}`;
    const response = await firstValueFrom(
      this.http.get<ApiResponse<GameConversationDetailDto>>(url),
    );
    return response.data;
  }

  /** The thread of one chapter attempt. */
  public async getUserGameChat(gameId: string, chatId: string) {
    const url = `${this.baseUrl}/games/conversations/${gameId}/chats/${chatId}`;
    const response = await firstValueFrom(
      this.http.get<ApiResponse<GameChatConversationDto>>(url),
    );
    return response.data;
  }

  // Chapter Graph

  public getChapterGraph(chapterIndex: number) {
    const url = `${this.baseUrl}/chapters/${chapterIndex}/graph`;
    return firstValueFrom(this.http.get(url, { responseType: 'text' }));
  }
}
