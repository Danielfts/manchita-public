import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { BehaviorSubject, firstValueFrom } from 'rxjs';
import Chapter from '../domain/chapter.dto';
import { environment } from '../../environments/environment';
import { ApiResponse } from '../domain';
import GameSaveDTO, { GameChatDto } from '../domain/game-save.dto';
import { ChatService } from './chat.service';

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
    this.refreshChapters();
    return this.chapters$.asObservable();
  }

  // Games
  //  Get
  private games$ = new BehaviorSubject<GameSaveDTO[]>([]);

  private requestGames() {
    const url = `${this.baseUrl}/games`;
    return firstValueFrom(this.http.get<ApiResponse<GameSaveDTO[]>>(url));
  }

  private async refreshGames() {
    if (this.games$.getValue().length !== 0) return;
    this.games$.next((await this.requestGames()).data);
  }

  public getGames() {
    this.refreshGames();
    return this.games$.asObservable();
  }

  // Get Chats

  private requestChatsByChapter(gameid: string, chapterId: string) {
    const url = `${this.baseUrl}/games/${gameid}/chapters/${chapterId}/chats`;
    return firstValueFrom(this.http.get<ApiResponse<GameChatDto[]>>(url));
  }

  public getChatsByChapter(gameid: string, chapterId: string) {
    // TODO add caching logic
    return this.requestChatsByChapter(gameid, chapterId);
  }

  // Create
  private requestCreateGame(name?: string) {
    const url = `${this.baseUrl}/games`;
    return firstValueFrom(
      this.http.post<ApiResponse<GameSaveDTO>>(url, { name })
    );
  }

  public async createGame(name?: string) {
    const result = await this.requestCreateGame(name);
    const { data } = result;
    const current = this.games$.getValue();
    current.unshift(data);
    this.games$.next(current);
    return result;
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
}
