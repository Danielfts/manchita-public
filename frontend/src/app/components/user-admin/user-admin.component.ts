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
import Fuse from 'fuse.js';
import {
  SortOrder,
  UserService,
  UserSortField,
} from '../../services/user.service';
import { NgClass } from '@angular/common';
import { NgbModal } from '@ng-bootstrap/ng-bootstrap';
import { CreateUserModalComponent } from './create-user-modal/create-user-modal.component';
import { EditUserModalComponent } from './edit-user-modal/edit-user-modal.component';
import { ResetPasswordModalComponent } from './reset-password-modal/reset-password-modal.component';
import { RotatePasswordsModalComponent } from './rotate-passwords-modal/rotate-passwords-modal.component';
import { AuthService } from '../../services/auth.service';
import { UserDto } from '../../domain';
import { UserRole } from '../../domain/user.dto';
import { downloadCsv, toCsv } from '../../utils/csv.util';

/** Fields the search bar matches against. */
const SEARCH_KEYS = [
  'ldapUsername',
  'givenName',
  'lastName',
  'email',
  'program',
];

/**
 * Lowercases and strips diacritics, so "bermudez" matches "Bermúdez".
 * Applied to both the indexed values and the query.
 */
function normalizeForSearch(value: string): string {
  return value
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase();
}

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
  currentUserId = computed(() => this.authService.profile()?.id);

  /** Whether the signed-in user may manage other accounts at all. */
  isAdminOrRoot = computed(() => {
    const role = this.currentUserRole();
    return role === UserRole.ROOT || role === UserRole.ADMIN;
  });

  canResetPasswords = this.isAdminOrRoot;

  /**
   * The ROOT account is only manageable by ROOT itself; the backend enforces
   * this, and mirroring it here keeps buttons from offering guaranteed 403s.
   */
  private canManage(user: UserDto): boolean {
    if (!this.isAdminOrRoot()) return false;
    if (user.role === UserRole.ROOT) {
      return this.currentUserRole() === UserRole.ROOT;
    }
    return true;
  }

  canEditUser(user: UserDto): boolean {
    return this.canManage(user);
  }

  canResetUserPassword(user: UserDto): boolean {
    return this.canManage(user);
  }

  /**
   * Whether the signed-in account outranks `user` and may therefore read their
   * journals and AI conversations. Mirrors the strictly-lower-rank rule the
   * backend enforces, so the shortcuts are not offered where they would only
   * return an empty list.
   */
  canSupervise(user: UserDto): boolean {
    const role = this.currentUserRole();
    if (role === UserRole.ROOT) return user.role !== UserRole.ROOT;
    if (role === UserRole.ADMIN) return user.role === UserRole.USER;
    return false;
  }

  /** Nobody may delete themselves, and the ROOT account is never deletable. */
  canDeleteUser(user: UserDto): boolean {
    if (!this.isAdminOrRoot()) return false;
    if (user.role === UserRole.ROOT) return false;
    return user.id !== this.currentUserId();
  }

  @ViewChild('csvInput') csvInput?: ElementRef<HTMLInputElement>;

  isImportingCsv = signal(false);
  importSummary = signal<
    { createdCount: number; failedCount: number; totalRows: number } | undefined
  >(undefined);
  importError = signal<string | undefined>(undefined);

  /** Table columns, in display order, that can be sorted on the server. */
  readonly sortableColumns: Array<{ field: UserSortField; label: string }> = [
    { field: 'ldapUsername', label: 'Usuario LDAP' },
    { field: 'givenName', label: 'Nombre' },
    { field: 'lastName', label: 'Apellido' },
    { field: 'email', label: 'Email' },
    { field: 'program', label: 'Programa' },
    { field: 'semester', label: 'Semestre' },
    { field: 'role', label: 'Rol' },
  ];

  // Search state. Filtering runs client-side over the eagerly-loaded list.
  searchTerm = signal('');

  // Sorting state. Sorting runs server-side; changing it refetches.
  sortBy = signal<UserSortField>('createdAt');
  sortOrder = signal<SortOrder>('ASC');

  // Pagination state
  currentPage = signal(1);
  itemsPerPage = 10;

  /**
   * The Fuse index, rebuilt only when the underlying user list changes rather
   * than on every keystroke.
   *
   * `getFn` strips diacritics so that searching "bermudez" finds "Bermúdez";
   * Fuse does not fold accents on its own, and the data here is Spanish.
   */
  private readonly fuse = computed(
    () =>
      new Fuse(this.users(), {
        keys: SEARCH_KEYS,
        threshold: 0.35,
        ignoreLocation: true,
        getFn: (obj, path) => {
          const key = Array.isArray(path) ? path[0] : path;
          const value = (obj as unknown as Record<string, unknown>)[key];
          return typeof value === 'string' ? normalizeForSearch(value) : '';
        },
      }),
  );

  filteredUsers = computed(() => {
    const term = this.searchTerm().trim();
    if (!term) return this.users();
    return this.fuse()
      .search(normalizeForSearch(term))
      .map((result) => result.item);
  });

  // Computed pagination values, derived from the filtered list
  totalUsers = computed(() => this.filteredUsers().length);
  totalPages = computed(() => Math.ceil(this.totalUsers() / this.itemsPerPage));

  /**
   * The current page, clamped into range. Deleting the last user on a page or
   * narrowing the search would otherwise strand the view on an empty page.
   */
  readonly safePageNumber = computed(() =>
    Math.min(this.currentPage(), Math.max(this.totalPages(), 1)),
  );

  paginatedUsers = computed(() => {
    const start = (this.safePageNumber() - 1) * this.itemsPerPage;
    return this.filteredUsers().slice(start, start + this.itemsPerPage);
  });

  displayRange = computed(() => {
    if (this.totalUsers() === 0) return { start: 0, end: 0 };
    const start = (this.safePageNumber() - 1) * this.itemsPerPage + 1;
    const end = Math.min(this.safePageNumber() * this.itemsPerPage, this.totalUsers());
    return { start, end };
  });

  /** True when the pager is already showing the first/last page. */
  isFirstPage = computed(() => this.safePageNumber() <= 1);
  isLastPage = computed(() => this.safePageNumber() >= this.totalPages());

  pageNumbers = computed(() => {
    const total = this.totalPages();
    const current = this.safePageNumber();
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
    await this.loadUsers();
  }

  /** Fetches users with the current server-side sort applied. */
  private async loadUsers() {
    await this.userService.getAllUsers({
      sortBy: this.sortBy(),
      sortOrder: this.sortOrder(),
    });
  }

  onSearchInput(value: string) {
    this.searchTerm.set(value);
    this.currentPage.set(1);
  }

  clearSearch() {
    this.onSearchInput('');
  }

  /**
   * Sorts by `field`, toggling direction when it is already the active column.
   * Sorting happens on the server, so this refetches.
   */
  async sortByField(field: UserSortField) {
    if (this.sortBy() === field) {
      this.sortOrder.update((order) => (order === 'ASC' ? 'DESC' : 'ASC'));
    } else {
      this.sortBy.set(field);
      this.sortOrder.set('ASC');
    }
    this.currentPage.set(1);
    await this.loadUsers();
  }

  /** Bootstrap icon reflecting this column's sort state. */
  sortIcon(field: UserSortField): string {
    if (this.sortBy() !== field) return 'bi-arrow-down-up';
    return this.sortOrder() === 'ASC' ? 'bi-sort-down-alt' : 'bi-sort-down';
  }

  goToPage(page: number) {
    if (page >= 1 && page <= this.totalPages()) {
      this.currentPage.set(page);
    }
  }

  firstPage() {
    this.currentPage.set(1);
  }

  lastPage() {
    this.currentPage.set(Math.max(this.totalPages(), 1));
  }

  nextPage() {
    if (!this.isLastPage()) {
      this.currentPage.set(this.safePageNumber() + 1);
    }
  }

  previousPage() {
    if (!this.isFirstPage()) {
      this.currentPage.set(this.safePageNumber() - 1);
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

  /**
   * Opens the bulk rotation flow. Uses a static backdrop so the generated
   * passwords cannot be lost by a stray click outside the modal.
   */
  openRotatePasswordsModal() {
    const modalRef = this.modalService.open(RotatePasswordsModalComponent, {
      size: 'xl',
      backdrop: 'static',
      keyboard: false,
      scrollable: true,
    });
    modalRef.result.then(
      () => {},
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
