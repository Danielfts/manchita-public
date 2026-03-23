import { Component, inject } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { AuthService } from '../../services/auth.service';
import { AppToastService } from '../../services/app-toast.service';

@Component({
  selector: 'app-select-assistant',
  standalone: true,
  imports: [RouterLink],
  templateUrl: './select-assistant.component.html',
  styleUrl: './select-assistant.component.scss',
})
export class SelectAssistantComponent {
  private readonly authService = inject(AuthService);
  private readonly toastService = inject(AppToastService);
  profile = this.authService.profile;

  logout() {
    this.authService.logout();
    this.toastService.show('Sesión cerrada', '¡Vuelva pronto!');
  }
}
