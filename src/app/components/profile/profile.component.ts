import { Component, computed, inject } from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../services/auth.service';
import { UserService } from '../../services/user.service';
import { UserRole } from '../../domain/user.dto';

@Component({
  selector: 'app-profile',
  standalone: true,
  imports: [RouterLink, DecimalPipe],
  templateUrl: './profile.component.html',
  styleUrl: './profile.component.scss',
})
export class ProfileComponent {
  private readonly authService = inject(AuthService);
  private readonly userService = inject(UserService);
  profile = this.authService.profile;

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

  readonly mockRankings = [
    {
      position: 1,
      name: 'Ana García',
      program: 'Ing. de Sistemas',
      points: 1540,
      isCurrentUser: false,
    },
    {
      position: 2,
      name: 'Carlos López',
      program: 'Diseño Industrial',
      points: 1320,
      isCurrentUser: false,
    },
    {
      position: 3,
      name: 'María Martínez',
      program: 'Ing. de Sistemas',
      points: 1180,
      isCurrentUser: true,
    },
    {
      position: 4,
      name: 'Luis Herrera',
      program: 'Contaduría Pública',
      points: 980,
      isCurrentUser: false,
    },
    {
      position: 5,
      name: 'Sofía Ramírez',
      program: 'Administración',
      points: 870,
      isCurrentUser: false,
    },
    {
      position: 6,
      name: 'Andrés Torres',
      program: 'Ing. de Sistemas',
      points: 760,
      isCurrentUser: false,
    },
    {
      position: 7,
      name: 'Valentina Cruz',
      program: 'Psicología',
      points: 640,
      isCurrentUser: false,
    },
    {
      position: 8,
      name: 'Juan Morales',
      program: 'Economía',
      points: 510,
      isCurrentUser: false,
    },
    {
      position: 9,
      name: 'Isabella Vargas',
      program: 'Derecho',
      points: 395,
      isCurrentUser: false,
    },
    {
      position: 10,
      name: 'Sebastián Díaz',
      program: 'Medicina',
      points: 280,
      isCurrentUser: false,
    },
  ];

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
