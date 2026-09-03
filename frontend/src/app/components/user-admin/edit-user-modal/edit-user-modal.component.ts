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
import UserDto, { UserRole } from '../../../domain/user.dto';
import { AuthService } from '../../../services/auth.service';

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
  private readonly authService = inject(AuthService);

  user!: UserDto;

  editUserForm!: FormGroup;
  isSubmitting = false;
  errorMessage = '';

  /**
   * Whether the role field can be changed.
   *
   * The backend refuses to reassign the ROOT role or to let anyone change
   * their own role, and the role options here only cover USER/ADMIN — so
   * submitting a ROOT user's role at all would fail validation. In both cases
   * the control is hidden and the field is left out of the payload.
   */
  isRoleEditable = false;

  roles = [
    { value: 'USER', label: 'Usuario' },
    { value: 'ADMIN', label: 'Administrador' },
  ];

  ngOnInit() {
    const isSelf = this.authService.profile()?.id === this.user.id;
    const isRootTarget = this.user.role === UserRole.ROOT;
    this.isRoleEditable = !isSelf && !isRootTarget;

    this.editUserForm = this.fb.group({
      ldapUsername: [
        this.user.ldapUsername,
        [Validators.required, Validators.minLength(3)],
      ],
      givenName: [this.user.givenName, [Validators.required]],
      lastName: [this.user.lastName, [Validators.required]],
      email: [this.user.email, [Validators.required, Validators.email]],
      program: [this.user.program, [Validators.required]],
      // min(0) rather than min(1): the seeded ROOT account has semester 0
      // ("System"), and this form must stay saveable when editing it.
      semester: [
        Number(this.user.semester),
        [Validators.required, Validators.min(0), Validators.max(20)],
      ],
    });

    if (this.isRoleEditable) {
      this.editUserForm.addControl('role', this.fb.control(this.user.role));
    }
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
