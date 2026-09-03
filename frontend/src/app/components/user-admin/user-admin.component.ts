import {
  Component,
  computed,
  ElementRef,
  inject,
  OnInit,
  signal,
  ViewChild,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { UserService } from '../../services/user.service';
import { NgClass } from '@angular/common';
import { NgbModal } from '@ng-bootstrap/ng-bootstrap';
import { CreateUserModalComponent } from './create-user-modal/create-user-modal.component';
import { EditUserModalComponent } from './edit-user-modal/edit-user-modal.component';
import { ResetPasswordModalComponent } from './reset-password-modal/reset-password-modal.component';
import { AuthService } from '../../services/auth.service';
import { UserDto } from '../../domain';
import { downloadCsv, toCsv } from '../../utils/csv.util';

@Component({
  selector: 'app-user-admin',
  standalone: true,
  imports: [RouterLink, NgClass],
  templateUrl: './user-admin.component.html',
  styleUrl: './user-admin.component.scss',
})
export class UserAdminComponent implements OnInit {
  private readonly userService = inject(UserService);
  private readonly modalService = inject(NgbModal);
  private readonly authService = inject(AuthService);

  users = this.userService.users;
  currentUserRole = computed(() => this.authService.profile()?.role);
  private readonly passwordResetAllowedRoles: Array<'ROOT' | 'ADMIN'> = [
    'ROOT',
  ];
  canResetPasswords = computed(() => {
    const role = this.currentUserRole();
    return (
      !!role &&
      this.passwordResetAllowedRoles.includes(role as 'ROOT' | 'ADMIN')
    );
  });

  @ViewChild('csvInput') csvInput?: ElementRef<HTMLInputElement>;

  isImportingCsv = signal(false);
  importSummary = signal<
    { createdCount: number; failedCount: number; totalRows: number } | undefined
  >(undefined);
  importError = signal<string | undefined>(undefined);

  // Pagination state
  currentPage = signal(1);
  itemsPerPage = 10;

  // Computed pagination values
  totalUsers = computed(() => this.users().length);
  totalPages = computed(() => Math.ceil(this.totalUsers() / this.itemsPerPage));

  paginatedUsers = computed(() => {
    const start = (this.currentPage() - 1) * this.itemsPerPage;
    const end = start + this.itemsPerPage;
    return this.users().slice(start, end);
  });

  displayRange = computed(() => {
    const start = (this.currentPage() - 1) * this.itemsPerPage + 1;
    const end = Math.min(
      this.currentPage() * this.itemsPerPage,
      this.totalUsers(),
    );
    return { start, end };
  });

  pageNumbers = computed(() => {
    const total = this.totalPages();
    const current = this.currentPage();
    const pages: number[] = [];

    // Show max 5 page numbers
    let startPage = Math.max(1, current - 2);
    let endPage = Math.min(total, current + 2);

    // Adjust if we're near the start or end
    if (current <= 3) {
      endPage = Math.min(5, total);
    }
    if (current >= total - 2) {
      startPage = Math.max(1, total - 4);
    }

    for (let i = startPage; i <= endPage; i++) {
      pages.push(i);
    }

    return pages;
  });

  async ngOnInit() {
    await this.userService.getAllUsers();
  }

  goToPage(page: number) {
    if (page >= 1 && page <= this.totalPages()) {
      this.currentPage.set(page);
    }
  }

  nextPage() {
    if (this.currentPage() < this.totalPages()) {
      this.currentPage.update((page) => page + 1);
    }
  }

  previousPage() {
    if (this.currentPage() > 1) {
      this.currentPage.update((page) => page - 1);
    }
  }

  getRoleBadgeClass(role: string): string {
    switch (role) {
      case 'ROOT':
        return 'bg-danger';
      case 'ADMIN':
        return 'bg-warning text-dark';
      case 'USER':
      default:
        return 'bg-primary';
    }
  }

  async deleteUser(userId: string, username: string) {
    const confirmed = confirm(
      `¿Está seguro de que desea eliminar al usuario "${username}"? Esta acción no se puede deshacer.`,
    );

    if (!confirmed) {
      return;
    }

    try {
      await this.userService.deleteUser(userId);
      // The service will automatically refresh the users list
    } catch (error) {
      console.error('Error al eliminar usuario:', error);
      alert('Error al eliminar el usuario. Por favor, intente nuevamente.');
    }
  }

  openCreateUserModal() {
    const modalRef = this.modalService.open(CreateUserModalComponent, {
      size: 'lg',
      backdrop: 'static',
      keyboard: false,
    });

    modalRef.result.then(
      (result) => {
        if (result === 'success') {
          // Optional: Show success message
          console.log('Usuario creado exitosamente');
        }
      },
      (reason) => {
        // Modal dismissed
        console.log('Modal cerrado:', reason);
      },
    );
  }

  openEditUserModal(user: UserDto) {
    const modalRef = this.modalService.open(EditUserModalComponent, {
      size: 'lg',
      backdrop: 'static',
      keyboard: false,
    });

    modalRef.componentInstance.user = user;

    modalRef.result.then(
      (result) => {
        if (result === 'success') {
          console.log('Usuario actualizado exitosamente');
        }
      },
      () => {},
    );
  }

  openResetPasswordModal(user: UserDto) {
    const modalRef = this.modalService.open(ResetPasswordModalComponent, {
      backdrop: 'static',
      keyboard: false,
    });

    modalRef.componentInstance.user = user;

    modalRef.result.then(
      (result) => {
        if (result === 'success') {
          console.log('Contraseña restablecida exitosamente');
        }
      },
      () => {},
    );
  }

  downloadExampleCsv() {
    const csvContent = toCsv(
      [
        'ldapUsername',
        'role',
        'givenName',
        'lastName',
        'email',
        'program',
        'semester',
        'password',
        'imageUrl',
      ],
      [
        [
          'jdoe',
          'USER',
          'John',
          'Doe',
          'john.doe@example.com',
          'Ingenieria de Sistemas',
          5,
          'SecurePass123!',
          'https://example.com/avatar.jpg',
        ],
      ],
    );
    downloadCsv('users-import-template.csv', csvContent);
  }

  openCsvPicker() {
    this.csvInput?.nativeElement.click();
  }

  async onCsvSelected(event: Event) {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) {
      return;
    }

    if (!file.name.toLowerCase().endsWith('.csv')) {
      this.importError.set('El archivo debe tener formato .csv');
      this.importSummary.set(undefined);
      input.value = '';
      return;
    }

    this.isImportingCsv.set(true);
    this.importError.set(undefined);
    this.importSummary.set(undefined);

    try {
      const response = await this.userService.importUsersFromCsv(file);
      if (response.data) {
        this.importSummary.set({
          createdCount: response.data.createdCount,
          failedCount: response.data.failedCount,
          totalRows: response.data.totalRows,
        });
      }
    } catch (error: any) {
      const message = Array.isArray(error?.error?.message)
        ? error.error.message.join('; ')
        : error?.error?.message ||
          'Error al importar usuarios desde CSV. Intente nuevamente.';
      this.importError.set(message);
    } finally {
      this.isImportingCsv.set(false);
      input.value = '';
    }
  }
}
