import { Component, inject, OnInit, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  ActivitySummary,
  ActivitySummaryService,
} from '../../services/activity-summary.service';
import {
  AREA_LABELS,
  AREA_ORDER,
  AREA_STYLES,
  AppArea,
  AppView,
  VIEW_AREAS,
  VIEW_LABELS,
} from '../../domain/app-view';

/** One area, as a headline card. */
interface AreaCard {
  area: AppArea;
  label: string;
  icon: string;
  accentColor: string;
  seconds: number;
  views: ViewRow[];
}

/** One view inside an area's breakdown. */
interface ViewRow {
  label: string;
  seconds: number;
}

@Component({
  selector: 'app-activity-log',
  standalone: true,
  imports: [RouterLink],
  templateUrl: './activity-log.component.html',
  styleUrl: './activity-log.component.scss',
})
export class ActivityLogComponent implements OnInit {
  private readonly activitySummaryService = inject(ActivitySummaryService);

  loading = signal(true);
  cards = signal<AreaCard[]>([]);
  totalSeconds = signal(0);
  lastActiveAt = signal<Date | null>(null);

  async ngOnInit(): Promise<void> {
    const summary = await this.activitySummaryService.getOwnSummary();
    this.buildCards(summary);
    this.loading.set(false);
  }

  /**
   * Areas carry the headline numbers and the views sit underneath them, so the
   * page stays readable now that it covers every screen rather than three.
   * Areas and views with no recorded time are dropped.
   */
  private buildCards(summary: ActivitySummary): void {
    const cards = AREA_ORDER.map((area) => {
      const style = AREA_STYLES[area];
      const views = (Object.keys(summary.views) as AppView[])
        .filter((view) => VIEW_AREAS[view] === area)
        .map((view) => ({
          label: VIEW_LABELS[view] ?? view,
          seconds: summary.views[view] ?? 0,
        }))
        .filter((row) => row.seconds > 0)
        .sort((a, b) => b.seconds - a.seconds);

      return {
        area,
        label: AREA_LABELS[area],
        icon: style.icon,
        accentColor: style.color,
        seconds: summary.areas[area] ?? 0,
        views,
      };
    }).filter((card) => card.seconds > 0);

    this.cards.set(cards);
    this.totalSeconds.set(summary.totalSeconds);
    this.lastActiveAt.set(
      summary.lastActiveAt ? new Date(summary.lastActiveAt) : null,
    );
  }

  formatDuration(seconds: number): string {
    if (seconds < 60) return `${seconds}s`;
    const h = Math.floor(seconds / 3600);
    const m = Math.floor((seconds % 3600) / 60);
    if (h === 0) return `${m} min`;
    return m > 0 ? `${h}h ${m} min` : `${h}h`;
  }

  percentOf(seconds: number): number {
    const total = this.totalSeconds();
    return total === 0 ? 0 : Math.round((seconds / total) * 100);
  }
}
