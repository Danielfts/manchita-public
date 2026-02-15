import { HttpClient } from '@angular/common/http';
import { inject, Injectable, signal } from '@angular/core';
import { environment } from '../../environments/environment';
import { ApiResponse, UserDto } from '../domain';
import { firstValueFrom } from 'rxjs';

@Injectable({
  providedIn: 'root',
})
export class UserService {
  readonly http = inject(HttpClient);
  readonly apiUrl = environment.apiUrl;

  private _users = signal<UserDto[]>([]);

  /**
   * Read-only signal containing all users.
   * Components can subscribe to this to get reactive updates when users change.
   */
  users = this._users.asReadonly();

  constructor() {}

  /**
   * Requests all users from the API.
   * @returns Observable of API response containing user array
   */
  private requestAllUsers() {
    const url = `${this.apiUrl}/user`;
    return this.http.get<ApiResponse<UserDto[]>>(url);
  }

  /**
   * Fetches all users from the API and updates the users signal.
   * @returns Promise resolving to the API response with users
   */
  async getAllUsers(): Promise<ApiResponse<UserDto[]>> {
    const response = await firstValueFrom(this.requestAllUsers());
    if (response.data) {
      this._users.set(response.data);
    }
    return response;
  }

  /**
   * Manually sets the users in the signal.
   * @param users - Array of users to set
   */
  setUsers(users: UserDto[]) {
    this._users.set(users);
  }
}
