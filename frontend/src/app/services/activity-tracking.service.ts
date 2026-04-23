import { Injectable, OnDestroy, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Router, NavigationEnd } from '@angular/router';
import { Subscription, filter } from 'rxjs';
import { environment } from '../../environments/environment';
import { AuthService } from './auth.service';

export type AppMode = 'QNA' | 'GUIDE' | 'EXPLORE';

/** How often to send a heartbeat ping while the tab is visible (ms). */
const HEARTBEAT_INTERVAL_MS = 60 * 1000;

@Injectable({ providedIn: 'root' })
export class ActivityTrackingService implements OnDestroy {
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);
  private readonly authService = inject(AuthService);
  private readonly apiUrl = environment.apiUrl;

  private currentMode: AppMode | null = null;
  private heartbeatTimer: ReturnType<typeof setInterval> | null = null;
  private routerSub: Subscription | null = null;

  private readonly visibilityListener = () => {
    if (document.visibilityState === 'visible') {
      this.ping();
    }
  };

  /** Start tracking. Call once from AppComponent.ngOnInit after profile load. */
  init(): void {
    document.addEventListener('visibilitychange', this.visibilityListener);

    this.routerSub = this.router.events
      .pipe(filter((e) => e instanceof NavigationEnd))
      .subscribe((e) => this.onNavigationEnd(e as NavigationEnd));

    this.startHeartbeat();

    // Resolve and ping for the current URL (handles page reload on a tracked route)
    const mode = this.resolveMode(this.router.url);
    if (mode !== null) {
      this.currentMode = mode;
      this.ping();
    }
  }

  private resolveMode(url: string): AppMode | null {
    if (url.includes('/story/1')) return 'GUIDE';
    if (url.includes('/story/2')) return 'EXPLORE';
    if (url.includes('/home')) return 'QNA';
    return null;
  }

  private onNavigationEnd(event: NavigationEnd): void {
    const mode = this.resolveMode(event.urlAfterRedirects);
    this.currentMode = mode;
    if (mode !== null) {
      this.ping();
    }
  }

  private ping(): void {
    const mode = this.currentMode;
    if (mode === null) return;
    if (!this.authService.getAccessToken()) return;

    this.http
      .post(`${this.apiUrl}/activity/mode-ping`, { mode })
      .subscribe({ error: (e) => console.debug('Activity ping failed', e) });
  }

  private startHeartbeat(): void {
    this.heartbeatTimer = setInterval(() => {
      if (document.visibilityState === 'visible') {
        this.ping();
      }
    }, HEARTBEAT_INTERVAL_MS);
  }

  ngOnDestroy(): void {
    if (this.heartbeatTimer !== null) {
      clearInterval(this.heartbeatTimer);
    }
    this.routerSub?.unsubscribe();
    document.removeEventListener('visibilitychange', this.visibilityListener);
  }
}
