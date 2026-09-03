import { Component, inject } from '@angular/core';
import {
  ReactiveFormsModule,
  FormGroup,
  FormControl,
  Validators,
} from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import { Router } from '@angular/router';
import { AuthService } from '../../services/auth.service';
import { AppToastService } from '../../services/app-toast.service';
@Component({
  selector: 'app-login',
  standalone: true,
  imports: [ReactiveFormsModule],
  templateUrl: './login.component.html',
  styleUrl: './login.component.scss',
})
export class LoginComponent {
  readonly router = inject(Router);
  readonly authService = inject(AuthService);
  readonly toastService = inject(AppToastService);

  loginForm = new FormGroup({
    username: new FormControl<string | null>(null, [Validators.required]),
    password: new FormControl<string | null>(null, [Validators.required]),
  });

  async submit() {
    const formValue = this.loginForm.value;
    try {
      const result = await this.authService.getNewAccessToken(
        formValue.username!,
        formValue.password!
      );
      this.router.navigate(['menu'], { relativeTo: null });
    } catch (error) {
      this.toastService.show(
        'Inicio de sesión fallido',
        this.getLoginErrorMessage(error)
      );
    }
  }

  private getLoginErrorMessage(error: unknown): string {
    if (!(error instanceof HttpErrorResponse)) {
      return 'Ocurrió un error inesperado. Inténtalo de nuevo.';
    }

    if (error.status === 0) {
      return 'No se pudo contactar al servidor. Verifica tu conexión a internet e inténtalo de nuevo.';
    }

    switch (error.status) {
      case 401:
        return 'Usuario o contraseña incorrectos.';
      case 400:
        return 'Los datos ingresados no son válidos.';
      case 403:
        return 'No tienes permiso para iniciar sesión.';
      case 404:
        return 'El servicio de inicio de sesión no está disponible.';
      case 429:
        return 'Demasiados intentos. Espera un momento antes de volver a intentarlo.';
    }

    if (error.status >= 500) {
      return 'El servidor no está disponible en este momento. Inténtalo más tarde.';
    }

    return 'No se pudo iniciar sesión. Inténtalo de nuevo.';
  }
}
