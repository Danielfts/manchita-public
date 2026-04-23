import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../environments/environment';
import ApiResponse from '../domain/api-response.dto';

export interface ModeSummary {
  userId: string;
  QNA: number;
  GUIDE: number;
  EXPLORE: number;
}

@Injectable({ providedIn: 'root' })
export class ModeActivityService {
  private readonly http = inject(HttpClient);
  private readonly apiUrl = environment.apiUrl;

  getOwnSummary(): Promise<ModeSummary> {
    return firstValueFrom(
      this.http.get<ApiResponse<ModeSummary>>(`${this.apiUrl}/activity/mode-summary`),
    ).then((res) => res.data);
  }
}
