import { HttpClient } from '@angular/common/http';
import { inject, Injectable, signal } from '@angular/core';
import { environment } from '../../environments/environment';
import { ApiResponse, ChatSessionDTO, UserDto } from '../domain';
import { firstValueFrom } from 'rxjs';
import { AccessTokenDto } from '../domain/access-token.dto';
import { Router } from '@angular/router';
import { JwtHelperService } from '@auth0/angular-jwt';

@Injectable({
  providedIn: 'root',
})
export class AuthService {
  private readonly tokenKey = 'access_token';
  readonly http = inject(HttpClient);
  readonly router = inject(Router);
  readonly jwtHelper = inject(JwtHelperService);
  readonly apiUrl = environment.apiUrl;

  profile = signal<UserDto | null>(null);

  requestLogin(username: string, password: string) {
    const url = `${this.apiUrl}/auth/login`;
    const body = { username, password };
    return this.http.post<ApiResponse<AccessTokenDto>>(url, body);
  }

  async getNewAccessToken(username: string, password: string) {
    const result = await firstValueFrom(this.requestLogin(username, password));
    localStorage.setItem(this.tokenKey, result.data.token);
    await this.requestProfile();
    return result;
  }

  getAccessToken() {
    return localStorage.getItem(this.tokenKey);
  }

  logout() {
    localStorage.removeItem(this.tokenKey);
    this.router.navigate(['/', 'login']);
  }

  async requestProfile() {
    const authenticated = !this.jwtHelper.isTokenExpired();
    if (!authenticated) return;
    const url = `${this.apiUrl}/profile`;
    const response = this.http.get<ApiResponse<UserDto>>(url);
    const result = await firstValueFrom(response);
    this.profile.set(result.data);
    console.debug('Profile requested: ' + JSON.stringify(this.profile()));
    return result;
  }
}
