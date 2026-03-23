import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import {
  BehaviorSubject,
  distinctUntilChanged,
  firstValueFrom,
  shareReplay,
} from 'rxjs';
import Chapter from '../domain/chapter.dto';
import { environment } from '../../environments/environment';
import { ApiResponse } from '../domain';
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
  private requestCreateGame(name?: string, story: number = 1) {
    const url = `${this.baseUrl}/games`;
    return firstValueFrom(
      this.http.post<ApiResponse<GameSaveDTO>>(url, { name, story }),
    );
  }

  public async createGame(name?: string, story = 1) {
    const result = await this.requestCreateGame(name, story);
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

  // Chapter Graph

  public getChapterGraph(chapterIndex: number) {
    const url = `${this.baseUrl}/chapters/${chapterIndex}/graph`;
    return firstValueFrom(this.http.get(url, { responseType: 'text' }));
  }
}
