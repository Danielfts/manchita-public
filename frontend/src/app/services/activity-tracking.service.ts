import { Injectable, OnDestroy, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Router, NavigationEnd } from '@angular/router';
import { Subscription, filter } from 'rxjs';
import { environment } from '../../environments/environment';
import { AuthService } from './auth.service';
import { AppView, resolveView } from '../domain/app-view';

/**
 * How often to send a heartbeat while the tab is visible (ms).
 *
 * The backend credits the elapsed time between pings, not the pings
 * themselves, so this interval sets the resolution of the measurement without
 * changing how many rows are stored.
 */
const HEARTBEAT_INTERVAL_MS = 30 * 1000;

@Injectable({ providedIn: 'root' })
export class ActivityTrackingService implements OnDestroy {
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);
  private readonly authService = inject(AuthService);
  private readonly apiUrl = environment.apiUrl;

  private currentView: AppView | null = null;
  private heartbeatTimer: ReturnType<typeof setInterval> | null = null;
  private routerSub: Subscription | null = null;

  /**
   * Credit the time up to the moment the tab is hidden, and pick the count back
   * up when it returns. Without the flush on the way out, everything between
   * the last heartbeat and the tab being hidden would be lost.
   */
  private readonly visibilityListener = () => {
    this.ping(this.currentView);
  };

  /** Start tracking. Call once from AppComponent.ngOnInit after profile load. */
  init(): void {
    document.addEventListener('visibilitychange', this.visibilityListener);

    this.routerSub = this.router.events
      .pipe(filter((e) => e instanceof NavigationEnd))
      .subscribe((e) => this.onNavigationEnd(e as NavigationEnd));

    this.startHeartbeat();

    // Resolve and ping for the current URL (handles page reload on a tracked route)
    this.currentView = resolveView(this.router.url);
    this.ping(this.currentView);
  }

  /**
   * On every navigation, close out the view being left before opening the next
   * one. Most views are visited for less than one heartbeat, so without this
   * final ping a short visit would be recorded as zero seconds.
   */
  private onNavigationEnd(event: NavigationEnd): void {
    const previous = this.currentView;
    const next = resolveView(event.urlAfterRedirects);
    if (previous !== null && previous !== next) this.ping(previous);
    this.currentView = next;
    this.ping(next);
  }

  private ping(view: AppView | null): void {
    if (view === null) return;
    if (!this.authService.getAccessToken()) return;

    this.http
      .post(`${this.apiUrl}/activity/view-ping`, { view })
      .subscribe({ error: (e) => console.debug('Activity ping failed', e) });
  }

  private startHeartbeat(): void {
    this.heartbeatTimer = setInterval(() => {
      if (document.visibilityState === 'visible') {
        this.ping(this.currentView);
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
