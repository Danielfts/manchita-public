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

  /**
   * Send a login request to the authentication endpoint
   *
   * @param {string} username - The user's username
   * @param {string} password - The user's password
   * @returns {Observable<ApiResponse<AccessTokenDto>>} Observable containing the login response with access token
   */
  requestLogin(username: string, password: string) {
    const url = `${this.apiUrl}/auth/login`;
    const body = { username, password };
    return this.http.post<ApiResponse<AccessTokenDto>>(url, body);
  }

  /**
   * Request a new access token and update the user profile
   *
   * @param {string} username - The user's username
   * @param {string} password - The user's password
   * @returns {Promise<ApiResponse<AccessTokenDto>>} Promise resolving to the login response
   * @description Logs in the user by requesting an access token, stores it in localStorage,
   * and fetches the user profile information
   */
  async getNewAccessToken(username: string, password: string) {
    const result = await firstValueFrom(this.requestLogin(username, password));
    localStorage.setItem(this.tokenKey, result.data.token);
    await this.requestProfile();
    return result;
  }

  /**
   * Retrieve the access token from localStorage
   *
   * @returns {string | null} The stored access token or null if not found
   */
  getAccessToken() {
    return localStorage.getItem(this.tokenKey);
  }

  /**
   * Logout the user and navigate to login page
   *
   * @returns {void}
   * @description Removes the access token from localStorage and redirects to the login page
   */
  logout() {
    localStorage.removeItem(this.tokenKey);
    this.router.navigate(['/', 'login']);
  }

  /**
   * Request the current user's profile information
   *
   * @returns {Promise<ApiResponse<UserDto> | void>} Promise resolving to user profile or void if not authenticated
   * @description Fetches the user profile from the API if the access token is not expired,
   * updates the profile signal, and returns the response
   */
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
