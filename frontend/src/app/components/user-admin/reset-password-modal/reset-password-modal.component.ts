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
          Validators.minLength(8),
          Validators.pattern(
            /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&#])[A-Za-z\d@$!%*?&#]{8,}$/,
          ),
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
    const lower = 'abcdefghijklmnopqrstuvwxyz';
    const upper = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
    const digits = '0123456789';
    const special = '@$!%*?&#';
    const all = lower + upper + digits + special;

    const getRandom = (chars: string) =>
      chars[Math.floor(Math.random() * chars.length)];

    const required = [
      getRandom(lower),
      getRandom(upper),
      getRandom(digits),
      getRandom(special),
    ];
    const extra = Array.from({ length: 8 }, () => getRandom(all));
    const password = [...required, ...extra]
      .sort(() => Math.random() - 0.5)
      .join('');

    this.resetPasswordForm.get('password')!.setValue(password);
    this.showPassword = true;
  }

  onCancel() {
    this.activeModal.dismiss('cancel');
  }
}
