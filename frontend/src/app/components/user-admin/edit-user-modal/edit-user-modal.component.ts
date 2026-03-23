import { Component, inject, OnInit } from '@angular/core';
import {
  FormBuilder,
  FormGroup,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import { NgbActiveModal } from '@ng-bootstrap/ng-bootstrap';
import { UpdateUserDto, UserService } from '../../../services/user.service';
import { CommonModule } from '@angular/common';
import UserDto from '../../../domain/user.dto';

@Component({
  selector: 'app-edit-user-modal',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule],
  templateUrl: './edit-user-modal.component.html',
  styleUrl: './edit-user-modal.component.scss',
})
export class EditUserModalComponent implements OnInit {
  readonly activeModal = inject(NgbActiveModal);
  private readonly fb = inject(FormBuilder);
  private readonly userService = inject(UserService);

  user!: UserDto;

  editUserForm!: FormGroup;
  isSubmitting = false;
  errorMessage = '';

  roles = [
    { value: 'USER', label: 'Usuario' },
    { value: 'ADMIN', label: 'Administrador' },
  ];

  ngOnInit() {
    this.editUserForm = this.fb.group({
      ldapUsername: [
        this.user.ldapUsername,
        [Validators.required, Validators.minLength(3)],
      ],
      role: [this.user.role],
      givenName: [this.user.givenName, [Validators.required]],
      lastName: [this.user.lastName, [Validators.required]],
      email: [this.user.email, [Validators.required, Validators.email]],
      program: [this.user.program, [Validators.required]],
      semester: [
        Number(this.user.semester),
        [Validators.required, Validators.min(1), Validators.max(20)],
      ],
    });
  }

  get f() {
    return this.editUserForm.controls;
  }

  async onSubmit() {
    if (this.editUserForm.invalid) {
      this.editUserForm.markAllAsTouched();
      return;
    }

    this.isSubmitting = true;
    this.errorMessage = '';

    try {
      const dto: UpdateUserDto = this.editUserForm.value;
      await this.userService.updateUser(this.user.id, dto);
      this.activeModal.close('success');
    } catch (error: any) {
      this.errorMessage =
        error?.error?.message ||
        'Error al actualizar el usuario. Intente de nuevo.';
      this.isSubmitting = false;
    }
  }

  onCancel() {
    this.activeModal.dismiss('cancel');
  }
}
