import { Component, inject } from '@angular/core';
import {
  ReactiveFormsModule,
  FormGroup,
  FormControl,
  Validators,
} from '@angular/forms';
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
    console.log(formValue);
    try {
      const result = await this.authService.getNewAccessToken(
        formValue.username!,
        formValue.password!
      );
      this.router.navigate(['menu'], { relativeTo: null });
    } catch (error) {
      this.toastService.show(
        'Inicio de sesión fallido',
        'Usuario o contraseña incorrectos'
      );
    }
  }
}
