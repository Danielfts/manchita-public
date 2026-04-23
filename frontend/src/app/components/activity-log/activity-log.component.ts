import { Component, inject, OnInit, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ModeActivityService, ModeSummary } from '../../services/mode-activity.service';

interface ModeCard {
  label: string;
  icon: string;
  accentColor: string;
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
  private readonly modeActivityService = inject(ModeActivityService);

  loading = signal(true);
  cards = signal<ModeCard[]>([]);
  totalSeconds = signal(0);

  async ngOnInit(): Promise<void> {
    const summary = await this.modeActivityService.getOwnSummary();
    this.buildCards(summary);
    this.loading.set(false);
  }

  private buildCards(summary: ModeSummary): void {
    const data: ModeCard[] = [
      {
        label: 'Manchita Q&A',
        icon: 'bi-chat-dots-fill',
        accentColor: '#469fea',
        seconds: summary.QNA,
      },
      {
        label: 'Manchita Guía',
        icon: 'bi-book-fill',
        accentColor: '#ff6a00',
        seconds: summary.GUIDE,
      },
      {
        label: 'Manchita Explora',
        icon: 'bi-compass-fill',
        accentColor: '#345ba6',
        seconds: summary.EXPLORE,
      },
    ];
    this.cards.set(data);
    this.totalSeconds.set(data.reduce((acc, c) => acc + c.seconds, 0));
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
