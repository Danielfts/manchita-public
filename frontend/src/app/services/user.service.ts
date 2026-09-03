import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable, signal } from '@angular/core';
import { environment } from '../../environments/environment';
import {
  ApiResponse,
  PaginatedResult,
  RankingEntryDto,
  UserDto,
} from '../domain';
import { firstValueFrom } from 'rxjs';

/** Columns the backend allows sorting users by. */
export type UserSortField =
  | 'ldapUsername'
  | 'role'
  | 'givenName'
  | 'lastName'
  | 'email'
  | 'program'
  | 'semester'
  | 'createdAt'
  | 'updatedAt';

export type SortOrder = 'ASC' | 'DESC';

export interface FindUsersQuery {
  sortBy?: UserSortField;
  sortOrder?: SortOrder;
  page?: number;
  limit?: number;
}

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

export interface RotatePasswordItem {
  userId: string;
  password: string;
}

export interface RotatePasswordsResult {
  requested: number;
  rotated: number;
  /** Identifying fields of the rotated accounts; passwords are never returned. */
  users: Array<{
    id: string;
    ldapUsername: string;
    givenName: string;
    lastName: string;
    email: string;
  }>;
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

  private _total = signal(0);

  /** Total number of users on the server, as reported by the last query. */
  total = this._total.asReadonly();

  /**
   * The last query used. Replayed by the automatic refresh that follows every
   * mutation, so that editing or deleting a user does not silently reset the
   * sort the operator chose.
   */
  private lastQuery: FindUsersQuery = {};

  constructor() {}

  /**
   * Requests users from the API.
   * @param query - Pagination and sorting parameters
   * @returns Observable of API response containing a page of users
   */
  private requestAllUsers(query: FindUsersQuery) {
    const url = `${this.apiUrl}/user`;
    let params = new HttpParams();
    if (query.sortBy) params = params.set('sortBy', query.sortBy);
    if (query.sortOrder) params = params.set('sortOrder', query.sortOrder);
    if (query.page) params = params.set('page', query.page);
    if (query.limit) params = params.set('limit', query.limit);
    return this.http.get<ApiResponse<PaginatedResult<UserDto>>>(url, {
      params,
    });
  }

  /**
   * Fetches users from the API and updates the users signal.
   *
   * `limit` is deliberately left unset, so the backend returns every row and
   * the admin table pages client-side. Sorting already happens server-side,
   * which makes moving to true lazy loading a frontend-only change later.
   *
   * @param query - Pagination and sorting parameters; omit to replay the last
   * @returns Promise resolving to the API response with a page of users
   */
  async getAllUsers(
    query?: FindUsersQuery,
  ): Promise<ApiResponse<PaginatedResult<UserDto>>> {
    if (query) this.lastQuery = query;
    const response = await firstValueFrom(this.requestAllUsers(this.lastQuery));
    if (response.data) {
      this._users.set(response.data.items);
      this._total.set(response.data.total);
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
   * Rotates many users' passwords in one request.
   *
   * The passwords are generated by the caller and sent up; the response
   * deliberately does not echo them back, so the plaintext exists only in the
   * caller's memory and is lost when it is discarded.
   *
   * @param items - The user/password pairs to apply
   * @returns Promise resolving to the rotation summary
   */
  async rotatePasswords(
    items: RotatePasswordItem[],
  ): Promise<ApiResponse<RotatePasswordsResult>> {
    const url = `${this.apiUrl}/user/passwords/rotate`;
    const response = await firstValueFrom(
      this.http.post<ApiResponse<RotatePasswordsResult>>(url, { items }),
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
