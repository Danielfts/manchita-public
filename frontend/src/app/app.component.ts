import { Component, inject, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterOutlet } from '@angular/router';
import { ToastsComponent } from './components/toasts/toasts.component';
import { AuthService } from './services/auth.service';
import { ActivityTrackingService } from './services/activity-tracking.service';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [CommonModule, RouterOutlet, ToastsComponent],
  templateUrl: './app.component.html',
  styleUrl: './app.component.scss',
})
export class AppComponent implements OnInit {
  readonly authService = inject(AuthService);
  readonly activityTracking = inject(ActivityTrackingService);
  title = 'manchita-rag-front';

  ngOnInit(): void {
    this.authService.requestProfile();
    this.activityTracking.init();
  }
}
