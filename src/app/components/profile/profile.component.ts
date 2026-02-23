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

  mockInsignias = [
    { name: 'Explorador', img: 'assets/medals/Ins-01.png' },
    { name: 'Curioso', img: 'assets/medals/Ins-02.png' },
    { name: 'Persistente', img: 'assets/medals/Ins-03.png' },
    { name: 'Investigador', img: 'assets/medals/Ins-04.png' },
    { name: 'Colaborador', img: 'assets/medals/Ins-05.png' },
    { name: 'Estratega', img: 'assets/medals/Ins-06.png' },
    { name: 'Visionario', img: 'assets/medals/Ins-07.png' },
    { name: 'Innovador', img: 'assets/medals/Ins-08.png' },
    { name: 'Líder', img: 'assets/medals/Ins-09.png' },
    { name: 'Campeón', img: 'assets/medals/Ins-10.png' },
  ];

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
