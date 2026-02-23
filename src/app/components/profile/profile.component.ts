import { Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../services/auth.service';

@Component({
  selector: 'app-profile',
  standalone: true,
  imports: [RouterLink],
  templateUrl: './profile.component.html',
  styleUrl: './profile.component.scss',
})
export class ProfileComponent {
  private readonly authService = inject(AuthService);
  profile = this.authService.profile;
  latestMedal = computed(() => {
    const profileData = this.profile();
    if (
      profileData === null ||
      (profileData && profileData.medals.length === 0)
    )
      return;
    const medals = profileData.medals.sort(
      (a, b) =>
        new Date(a.dateAcquired).valueOf() - new Date(b.dateAcquired).valueOf(),
    );
    const latestMedal = medals.at(-1)!;
    latestMedal.dateAcquired = new Date(latestMedal.dateAcquired);
    return latestMedal;
  });
}
