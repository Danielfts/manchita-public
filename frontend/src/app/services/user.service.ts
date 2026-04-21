import { HttpClient } from '@angular/common/http';
import { inject, Injectable, signal } from '@angular/core';
import { environment } from '../../environments/environment';
import { ApiResponse, RankingEntryDto, UserDto } from '../domain';
import { firstValueFrom } from 'rxjs';

export interface CreateUserDto {
  ldapUsername: string;
  role?: 'ADMIN' | 'USER';
  givenName: string;
  lastName: string;
  email: string;
  program: string;
  semester: number;
  password: string;
  imageUrl?: string | null;
}

export interface UpdateUserDto {
  ldapUsername?: string;
  role?: 'ADMIN' | 'USER';
  givenName?: string;
  lastName?: string;
  email?: string;
  program?: string;
  semester?: number;
  imageUrl?: string | null;
}

export interface ResetUserPasswordDto {
  password: string;
}

export interface CsvImportFailure {
  row: number;
  ldapUsername?: string;
  reason: string;
}

export interface CsvImportResult {
  totalRows: number;
  createdCount: number;
  failedCount: number;
  failures: CsvImportFailure[];
}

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
   * Creates a new user via the API.
   * @param createUserDto - The user data to create
   * @returns Promise resolving to the API response with created user
   */
  async createUser(
    createUserDto: CreateUserDto,
  ): Promise<ApiResponse<UserDto>> {
    const url = `${this.apiUrl}/user`;
    const response = await firstValueFrom(
      this.http.post<ApiResponse<UserDto>>(url, createUserDto),
    );

    // Refresh the users list after creating
    if (response.data) {
      await this.getAllUsers();
    }

    return response;
  }

  /**
   * Imports users from a CSV file.
   * @param file - CSV file with user rows
   * @returns Promise resolving to import summary details
   */
  async importUsersFromCsv(
    file: File,
  ): Promise<ApiResponse<CsvImportResult>> {
    const url = `${this.apiUrl}/user/import/csv`;
    const formData = new FormData();
    formData.append('file', file);

    const response = await firstValueFrom(
      this.http.post<ApiResponse<CsvImportResult>>(url, formData),
    );

    await this.getAllUsers();
    return response;
  }

  /**
   * Updates a user via the API.
   * @param id - The ID of the user to update
   * @param dto - The fields to update (password excluded)
   * @returns Promise resolving to the API response with updated user
   */
  async updateUser(
    id: string,
    dto: UpdateUserDto,
  ): Promise<ApiResponse<UserDto>> {
    const url = `${this.apiUrl}/user/${id}`;
    const response = await firstValueFrom(
      this.http.patch<ApiResponse<UserDto>>(url, dto),
    );
    await this.getAllUsers();
    return response;
  }

  /**
   * Resets a user's password via the API.
   * @param id - The ID of the user whose password should be reset
   * @param dto - The new password payload
   * @returns Promise resolving to the API response with updated user
   */
  async resetUserPassword(
    id: string,
    dto: ResetUserPasswordDto,
  ): Promise<ApiResponse<UserDto>> {
    const url = `${this.apiUrl}/user/${id}/password`;
    const response = await firstValueFrom(
      this.http.patch<ApiResponse<UserDto>>(url, dto),
    );
    await this.getAllUsers();
    return response;
  }

  /**
   * Deletes a user via the API.
   * @param id - The ID of the user to delete
   * @returns Promise resolving to the API response
   */
  async deleteUser(id: string): Promise<ApiResponse<UserDto>> {
    const url = `${this.apiUrl}/user/${id}`;
    const response = await firstValueFrom(
      this.http.delete<ApiResponse<UserDto>>(url),
    );

    // Refresh the users list after deletion
    await this.getAllUsers();
    console.debug(response);

    return response;
  }

  /**
   * Clears all acquired medals for a user.
   * @param id - The ID of the user whose medals should be cleared
   * @returns Promise resolving to the API response
   */
  async clearUserMedals(id: string): Promise<ApiResponse<void>> {
    const url = `${this.apiUrl}/user/${id}/medals`;
    return await firstValueFrom(this.http.delete<ApiResponse<void>>(url));
  }

  /**
   * Fetches the global user ranking sorted by points (mofids) descending.
   * @returns Promise resolving to the ordered ranking list
   */
  async getRanking(): Promise<RankingEntryDto[]> {
    const url = `${this.apiUrl}/user/ranking`;
    const response = await firstValueFrom(
      this.http.get<ApiResponse<RankingEntryDto[]>>(url),
    );
    return response.data ?? [];
  }

  /**
   * Manually sets the users in the signal.
   * @param users - Array of users to set
   */
  setUsers(users: UserDto[]) {
    this._users.set(users);
  }
}
