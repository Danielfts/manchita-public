import { Component, inject } from '@angular/core';
import {
  FormBuilder,
  FormGroup,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import { NgbActiveModal } from '@ng-bootstrap/ng-bootstrap';
import { CreateUserDto, UserService } from '../../../services/user.service';
import { CommonModule } from '@angular/common';

@Component({
  selector: 'app-create-user-modal',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule],
  templateUrl: './create-user-modal.component.html',
  styleUrl: './create-user-modal.component.scss',
})
export class CreateUserModalComponent {
  readonly activeModal = inject(NgbActiveModal);
  private readonly fb = inject(FormBuilder);
  private readonly userService = inject(UserService);

  createUserForm: FormGroup;
  isSubmitting = false;
  errorMessage = '';
  showPassword = false;

  roles = [
    { value: 'USER', label: 'Usuario' },
    { value: 'ADMIN', label: 'Administrador' },
  ];

  constructor() {
    this.createUserForm = this.fb.group({
      ldapUsername: ['', [Validators.required, Validators.minLength(3)]],
      role: ['USER'],
      givenName: ['', [Validators.required]],
      lastName: ['', [Validators.required]],
      email: ['', [Validators.required, Validators.email]],
      program: ['', [Validators.required]],
      semester: [
        1,
        [Validators.required, Validators.min(1), Validators.max(20)],
      ],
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
      imageUrl: [''],
    });
  }

  get f() {
    return this.createUserForm.controls;
  }

  async onSubmit() {
    if (this.createUserForm.invalid) {
      this.createUserForm.markAllAsTouched();
      return;
    }

    this.isSubmitting = true;
    this.errorMessage = '';

    try {
      const formValue = this.createUserForm.value;
      const createUserDto: CreateUserDto = {
        ...formValue,
        imageUrl: formValue.imageUrl || null,
      };

      await this.userService.createUser(createUserDto);
      this.activeModal.close('success');
    } catch (error: any) {
      this.errorMessage =
        error?.error?.message || 'Error al crear el usuario. Intente de nuevo.';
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

    this.createUserForm.get('password')!.setValue(password);
    this.showPassword = true;
  }

  onCancel() {
    this.activeModal.dismiss('cancel');
  }
}
