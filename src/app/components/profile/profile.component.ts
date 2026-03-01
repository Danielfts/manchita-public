import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../services/auth.service';
import { UserService } from '../../services/user.service';
import { UserRole } from '../../domain/user.dto';
import { RankingEntryDto } from '../../domain';

@Component({
  selector: 'app-profile',
  standalone: true,
  imports: [RouterLink, DecimalPipe],
  templateUrl: './profile.component.html',
  styleUrl: './profile.component.scss',
})
export class ProfileComponent implements OnInit {
  private readonly authService = inject(AuthService);
  private readonly userService = inject(UserService);
  profile = this.authService.profile;

  rankings = signal<(RankingEntryDto & { isCurrentUser: boolean })[]>([]);

  async ngOnInit() {
    const data = await this.userService.getRanking();
    const fullName =
      `${this.profile()?.givenName ?? ''} ${this.profile()?.lastName ?? ''}`.trim();
    this.rankings.set(
      data.map((entry) => ({
        ...entry,
        isCurrentUser: entry.name === fullName,
      })),
    );
  }

  isAdminOrRoot = computed(() => {
    const role = this.profile()?.role;
    return role === UserRole.ROOT || role === UserRole.ADMIN;
  });

  async clearMedals() {
    const id = this.profile()?.id;
    if (!id) return;
    await this.userService.clearUserMedals(id);
    await this.authService.requestProfile();
  }

  async clearPoints() {
    await this.userService.clearMyPoints();
    await this.authService.requestProfile();
  }

  latestMedal = computed(() => {
    const profileData = this.profile();
    if (!profileData || !profileData.medals || profileData.medals.length === 0)
      return;
    // Sort medals by dateAcquired ascending, then pick the last
    const medals = [...profileData.medals].sort(
      (a, b) =>
        new Date(a.dateAcquired).valueOf() - new Date(b.dateAcquired).valueOf(),
    );
    const latestMedal = medals.at(-1)!;
    latestMedal.dateAcquired = new Date(latestMedal.dateAcquired);
    return latestMedal;
  });
}
