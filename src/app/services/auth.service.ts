import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { environment } from '../../environments/environment';
import { ApiResponse, ChatSessionDTO } from '../domain';
import { firstValueFrom } from 'rxjs';
import { AccessTokenDto } from '../domain/access-token.dto';

@Injectable({
  providedIn: 'root',
})
export class AuthService {
  private readonly tokenKey = 'access_token';
  readonly http = inject(HttpClient);
  readonly apiUrl = environment.apiUrl;
  constructor() {}

  requestLogin(username: string, password: string) {
    const url = `${this.apiUrl}/auth/login`;
    const body = { username, password };
    return this.http.post<ApiResponse<AccessTokenDto>>(url, body);
  }

  async getAccessToken(username: string, password: string) {
    const result = await firstValueFrom(this.requestLogin(username, password));
    localStorage.setItem(this.tokenKey, result.data.token);
    return result;
  }

  logout() {
    localStorage.removeItem('access_token');
  }
}
