import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../environments/environment';
import ApiResponse from '../domain/api-response.dto';
import { AppArea, AppView } from '../domain/app-view';

/** Accumulated time for one user, broken down by view and by area. */
export interface ActivitySummary {
  userId: string;
  totalSeconds: number;
  lastActiveAt: string | null;
  areas: Record<AppArea, number>;
  views: Record<AppView, number>;
}

@Injectable({ providedIn: 'root' })
export class ActivitySummaryService {
  private readonly http = inject(HttpClient);
  private readonly apiUrl = environment.apiUrl;

  getOwnSummary(): Promise<ActivitySummary> {
    return firstValueFrom(
      this.http.get<ApiResponse<ActivitySummary>>(
        `${this.apiUrl}/activity/summary`,
      ),
    ).then((res) => res.data);
  }

  /**
   * Another user's summary. Only ROOT and ADMIN may call it, and the backend
   * 404s for a user the caller does not outrank.
   */
  getUserSummary(userId: string): Promise<ActivitySummary> {
    return firstValueFrom(
      this.http.get<ApiResponse<ActivitySummary>>(
        `${this.apiUrl}/activity/summary/user`,
        { params: { userId } },
      ),
    ).then((res) => res.data);
  }
}
