import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { environment } from '../../environments/environment';
import { ApiResponse, ChatSessionDTO } from '../domain';
import { firstValueFrom } from 'rxjs';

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
}
