import { Component, inject } from '@angular/core';
import {
  FormBuilder,
  FormGroup,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import { CommonModule } from '@angular/common';
import { NgbActiveModal } from '@ng-bootstrap/ng-bootstrap';
import UserDto from '../../../domain/user.dto';
import { UserService } from '../../../services/user.service';
import {
  generateStrongPassword,
  PASSWORD_MIN_LENGTH,
  PASSWORD_PATTERN,
} from '../../../utils/password.util';

@Component({
  selector: 'app-reset-password-modal',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule],
  templateUrl: './reset-password-modal.component.html',
  styleUrl: './reset-password-modal.component.scss',
})
export class ResetPasswordModalComponent {
  readonly activeModal = inject(NgbActiveModal);
  private readonly fb = inject(FormBuilder);
  private readonly userService = inject(UserService);

  user!: UserDto;

  resetPasswordForm: FormGroup;
  isSubmitting = false;
  errorMessage = '';
  showPassword = false;

  constructor() {
    this.resetPasswordForm = this.fb.group({
      password: [
        '',
        [
          Validators.required,
          Validators.minLength(PASSWORD_MIN_LENGTH),
          Validators.pattern(PASSWORD_PATTERN),
        ],
      ],
    });
  }

  get f() {
    return this.resetPasswordForm.controls;
  }

  async onSubmit() {
    if (this.resetPasswordForm.invalid) {
      this.resetPasswordForm.markAllAsTouched();
      return;
    }

    this.isSubmitting = true;
    this.errorMessage = '';

    try {
      await this.userService.resetUserPassword(this.user.id, {
        password: this.resetPasswordForm.value.password,
      });
      this.activeModal.close('success');
    } catch (error: any) {
      this.errorMessage =
        error?.error?.message ||
        'Error al restablecer la contraseña. Intente de nuevo.';
      this.isSubmitting = false;
    }
  }

  generatePassword() {
    this.resetPasswordForm.get('password')!.setValue(generateStrongPassword());
    this.showPassword = true;
  }

  onCancel() {
    this.activeModal.dismiss('cancel');
  }
}
