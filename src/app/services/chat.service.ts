import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { environment } from '../../environments/environment';
import { ApiResponse, ChatSessionDTO } from '../domain';
import { firstValueFrom, Observable } from 'rxjs';
import { ChatDetailDto } from '../domain/chat-detail.dto';

@Injectable({
  providedIn: 'root',
})
export class ChatService {
  readonly http = inject(HttpClient);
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

  requestLlmInteracion(chatId: string, prompt: string) {
    console.debug('LLM interaction requested');
    const encodedPrompt = encodeURIComponent(prompt);
    const url = `${this.apiUrl}/chats/${chatId}/prompt?prompt=${encodedPrompt}`;
    const response = new Observable((observer) => {
      const eventSource = new EventSource(url);

      eventSource.onmessage = (event: MessageEvent) => {
        console.log('Event data: ', event.data);
        console.log(eventSource.readyState);
        observer.next(event.data);
      };

      eventSource.onerror = (error) => {
        switch (eventSource.readyState) {
          case eventSource.CLOSED:
            console.debug('Connection closed');
            observer.complete();
            break;
          default:
            observer.error(error);
            eventSource.close();
            break;
        }
      };

      return () => eventSource.close();
    });
    return response;
  }
}
