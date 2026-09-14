import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable, NgZone, signal } from '@angular/core';
import { environment } from '../../environments/environment';
import {
  ApiResponse,
  ChatChunkDto,
  ChatConversationDetailDto,
  ChatConversationSummaryDto,
  ChatSessionDTO,
  FindConversationsQuery,
} from '../domain';
import { firstValueFrom, Observable } from 'rxjs';
import {
  ChatDetailDto,
  Interaction,
  ReactionType,
} from '../domain/chat-detail.dto';
import { AuthService } from './auth.service';

@Injectable({
  providedIn: 'root',
})
export class ChatService {
  readonly http = inject(HttpClient);
  private zone = inject(NgZone);
  private auth = inject(AuthService);
  readonly apiUrl = environment.apiUrl;
  constructor() {}

  private _chatSummaries = signal<ChatSessionDTO[]>([]);

  chatSummaries = this._chatSummaries.asReadonly();

  // ===== Chat Summaries State Management =====
  addChatSummaryToStart(chat: ChatSessionDTO) {
    this._chatSummaries.update((summaries) => [chat, ...summaries]);
  }

  moveChatSummaryToStart(chatId: string) {
    this._chatSummaries.update((summaries) => {
      const indexToMove = summaries.findIndex((item) => item.id === chatId);
      const chatSummary = summaries.splice(indexToMove);
      return [...chatSummary, ...summaries];
    });
  }

  removeChatSummary(chatId: string) {
    this._chatSummaries.update((summaries) =>
      summaries.filter((chat) => chat.id !== chatId),
    );
  }

  setChatSummaries(summaries: ChatSessionDTO[]) {
    this._chatSummaries.set(summaries);
  }

  updateChatTitleInUI(chatId: string, title: string) {
    this._chatSummaries.update((summaries) =>
      summaries.map((item) => {
        if (item.id === chatId) item.name = title;
        return item;
      }),
    );
  }

  private requestRenameChat(id: string, name: string) {
    const url = `${this.apiUrl}/chats/${id}/name`;
    return firstValueFrom(this.http.put<ApiResponse<object>>(url, { name }));
  }

  public async renameChat(id: string, name: string) {
    await this.requestRenameChat(id, name);
    this.updateChatTitleInUI(id, name);
  }

  // ===== Chat CRUD Operations =====
  requestChatHistory() {
    const url = `${this.apiUrl}/chats`;
    return this.http.get<ApiResponse<ChatSessionDTO[]>>(url);
  }

  async getChatHistory(): Promise<ApiResponse<ChatSessionDTO[]>> {
    return await firstValueFrom(this.requestChatHistory());
  }

  requestChatDetail(chatId: string) {
    const url = `${this.apiUrl}/chats/${chatId}`;
    return this.http.get<ApiResponse<ChatDetailDto>>(url);
  }

  async getChatDetail(chatId: string) {
    return await firstValueFrom(this.requestChatDetail(chatId));
  }

  requestCreateChat() {
    const url = `${this.apiUrl}/chats`;
    return this.http.post<ApiResponse<ChatSessionDTO>>(url, null);
  }

  createChat() {
    return firstValueFrom(this.requestCreateChat());
  }

  requestDeleteChat(chatId: string) {
    const url = `${this.apiUrl}/chats/${chatId}`;
    return this.http.delete<ApiResponse<null>>(url);
  }

  deleteChat(chatId: string) {
    return firstValueFrom(this.requestDeleteChat(chatId));
  }

  // ===== Conversations of other users (ROOT/ADMIN only) =====

  /**
   * Lists the QnA conversations of every user the signed-in account outranks.
   * Every visible row comes back; the browser searches and pages client-side.
   */
  async getUserConversations(
    query: FindConversationsQuery = {},
  ): Promise<ChatConversationSummaryDto[]> {
    const url = `${this.apiUrl}/chats/conversations`;
    let params = new HttpParams();
    if (query.userId) params = params.set('userId', query.userId);
    if (query.onlyWithMessages) params = params.set('onlyWithMessages', true);
    const response = await firstValueFrom(
      this.http.get<ApiResponse<ChatConversationSummaryDto[]>>(url, {
        params,
      }),
    );
    return response.data;
  }

  /** Reads one QnA conversation of a user the signed-in account outranks. */
  async getUserConversation(chatId: string) {
    const url = `${this.apiUrl}/chats/conversations/${chatId}`;
    const response = await firstValueFrom(
      this.http.get<ApiResponse<ChatConversationDetailDto>>(url),
    );
    return response.data;
  }

  // ===== Message Reactions and Comments =====
  updateMessageReaction(
    chatId: string,
    messageId: string,
    reaction: ReactionType,
  ) {
    const url = `${this.apiUrl}/chats/${chatId}/messages/${messageId}/reaction`;
    const body = {
      reaction,
    };
    const request$ = this.http.post<ApiResponse<any>>(url, body);
    return firstValueFrom(request$);
  }

  updateMessageComment(chatId: string, messageId: string, comment: string) {
    const url = `${this.apiUrl}/chats/${chatId}/messages/${messageId}/comment`;
    const body = {
      comment,
    };
    const request$ = this.http.post<ApiResponse<any>>(url, body);
    return firstValueFrom(request$);
  }

  // ===== LLM Interaction =====
  requestQnAInteracion(
    chatId: string,
    prompt: string,
  ): Observable<Interaction | 'COMPLETE'> {
    console.debug('LLM interaction requested');
    const encodedPrompt = encodeURIComponent(prompt);
    const at = this.auth.getAccessToken()!;
    const isDummy = false;
    const url = `${this.apiUrl}/chats/${chatId}/prompt?token=${at}&prompt=${encodedPrompt}&isDummy=${isDummy}`;
    return this.requestLlmInteraction(url);
  }

  requestGameInteraction(gameId: string, gameChatId: string, prompt: string) {
    console.debug('Game Llm interaction requested');
    const encodedPrompt = encodeURIComponent(prompt);
    const accessToken = this.auth.getAccessToken();
    const url = `${this.apiUrl}/games/${gameId}/chats/${gameChatId}/prompt?token=${accessToken}&prompt=${encodedPrompt}`;
    return this.requestLlmInteraction(url);
  }

  requestAutoGenerate(
    gameId: string,
    gameChatId: string,
  ): Observable<Interaction | 'COMPLETE'> {
    console.debug('Auto-generate response requested');
    const accessToken = this.auth.getAccessToken()!;
    const url = `${this.apiUrl}/games/${gameId}/chats/${gameChatId}/auto-generate?token=${accessToken}`;
    return this.requestLlmInteraction(url);
  }

  triggerPrologue(gameId: string, gameChatId: string, index?: number) {
    console.debug('Prologue requested');
    const accessToken = this.auth.getAccessToken();
    const url = `${
      this.apiUrl
    }/games/${gameId}/chats/${gameChatId}/prologue?token=${accessToken}${
      index !== undefined ? '&index=' + index : ''
    }`;
    return this.requestLlmInteraction(url);
  }

  triggerEnding(gameId: string, gameChatId: string) {
    console.debug('Ending requested');
    const accessToken = this.auth.getAccessToken();
    const url = `${this.apiUrl}/games/${gameId}/chats/${gameChatId}/ending?token=${accessToken}`;
    return this.requestLlmInteraction(url);
  }

  private requestLlmInteraction(url: string) {
    const response = new Observable<Interaction | 'COMPLETE'>((observer) => {
      const eventSource = new EventSource(url);

      eventSource.onmessage = (event: MessageEvent<string>) => {
        const chunkData: ChatChunkDto = JSON.parse(event.data);
        const data = chunkData.data;
        console.debug('Event data: ', chunkData);
        if (typeof data === 'string' && data === 'END') {
          eventSource.close();
          this.zone.run(() => {
            observer.complete();
          });
          console.debug('Stream finished');
          return;
        } else if (data === 'COMPLETE' || !(typeof data === 'string')) {
          this.zone.run(() => {
            observer.next(data);
          });
        }
      };

      eventSource.onerror = (error) => {
        observer.error(error);
        eventSource.close();
      };

      return () => eventSource.close();
    });
    return response;
  }
}
