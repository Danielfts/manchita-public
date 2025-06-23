import { HttpClient } from '@angular/common/http';
import { inject, Injectable, NgZone } from '@angular/core';
import { environment } from '../../environments/environment';
import { ApiResponse, ChatChunkDto, ChatSessionDTO } from '../domain';
import { firstValueFrom, Observable } from 'rxjs';
import { ChatDetailDto } from '../domain/chat-detail.dto';

export type ApiLlmResponse = {
  content: string;
  type: string;
};

@Injectable({
  providedIn: 'root',
})
export class ChatService {
  readonly http = inject(HttpClient);
  private zone = inject(NgZone);
  readonly apiUrl = environment.apiUrl;
  constructor() {}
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

  requestLlmInteracion(
    chatId: string,
    prompt: string
  ): Observable<ApiLlmResponse> {
    console.debug('LLM interaction requested');
    const encodedPrompt = encodeURIComponent(prompt);
    const isDummy = true;
    const url = `${this.apiUrl}/chats/${chatId}/prompt?prompt=${encodedPrompt}&isDummy=${isDummy}`;
    const response = new Observable<ApiLlmResponse>((observer) => {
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
        } else if (!(typeof data === 'string')) {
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
