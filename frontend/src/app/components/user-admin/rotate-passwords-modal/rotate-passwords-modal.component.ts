import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { NgbActiveModal } from '@ng-bootstrap/ng-bootstrap';
import { UserService } from '../../../services/user.service';
import UserDto, { UserRole } from '../../../domain/user.dto';
import { generateStrongPassword } from '../../../utils/password.util';
import { downloadCsv, toCsv } from '../../../utils/csv.util';

/** A rotated account paired with the plaintext password generated for it. */
interface GeneratedCredential {
  ldapUsername: string;
  givenName: string;
  lastName: string;
  password: string;
}

@Component({
  selector: 'app-rotate-passwords-modal',
  standalone: true,
  imports: [],
  templateUrl: './rotate-passwords-modal.component.html',
  styleUrl: './rotate-passwords-modal.component.scss',
})
export class RotatePasswordsModalComponent implements OnInit {
  readonly activeModal = inject(NgbActiveModal);
  private readonly userService = inject(UserService);

  /**
   * Candidates for rotation: USER-role accounts only. ADMIN and ROOT are
   * excluded here and, more importantly, rejected by the backend.
   */
  readonly candidates = computed(() =>
    this.userService.users().filter((user) => user.role === UserRole.USER),
  );

  /** Ids currently ticked. Every candidate starts selected. */
  readonly selectedIds = signal<Set<string>>(new Set());

  readonly selectedCount = computed(() => this.selectedIds().size);
  readonly allSelected = computed(
    () =>
      this.candidates().length > 0 &&
      this.selectedCount() === this.candidates().length,
  );

  isSubmitting = signal(false);
  errorMessage = signal('');

  /**
   * The generated credentials, held only in memory for the life of this modal.
   * Never persisted and never re-fetchable: once the modal closes they are
   * gone, which is the intended security property.
   */
  readonly credentials = signal<GeneratedCredential[] | null>(null);
  readonly hasDownloaded = signal(false);

  ngOnInit() {
    this.selectedIds.set(new Set(this.candidates().map((user) => user.id)));
  }

  isSelected(user: UserDto): boolean {
    return this.selectedIds().has(user.id);
  }

  toggleUser(user: UserDto) {
    this.selectedIds.update((current) => {
      const next = new Set(current);
      if (next.has(user.id)) {
        next.delete(user.id);
      } else {
        next.add(user.id);
      }
      return next;
    });
  }

  toggleAll() {
    const shouldSelectAll = !this.allSelected();
    this.selectedIds.set(
      shouldSelectAll
        ? new Set(this.candidates().map((user) => user.id))
        : new Set(),
    );
  }

  async rotate() {
    if (this.selectedCount() === 0 || this.isSubmitting()) return;

    this.isSubmitting.set(true);
    this.errorMessage.set('');

    const targets = this.candidates().filter((user) => this.isSelected(user));
    const generated = targets.map((user) => ({
      user,
      password: generateStrongPassword(),
    }));

    try {
      await this.userService.rotatePasswords(
        generated.map(({ user, password }) => ({
          userId: user.id,
          password,
        })),
      );
      this.credentials.set(
        generated.map(({ user, password }) => ({
          ldapUsername: user.ldapUsername,
          givenName: user.givenName,
          lastName: user.lastName,
          password,
        })),
      );
    } catch (error: unknown) {
      this.errorMessage.set(this.describeError(error));
    } finally {
      this.isSubmitting.set(false);
    }
  }

  private describeError(error: unknown): string {
    const message = (
      error as { error?: { message?: string | string[] } } | undefined
    )?.error?.message;
    if (Array.isArray(message)) return message.join('; ');
    return (
      message ??
      'Error al rotar las contraseñas. No se modificó ninguna cuenta.'
    );
  }

  downloadCredentials() {
    const credentials = this.credentials();
    if (!credentials) return;

    const csv = toCsv(
      ['ldapUsername', 'givenName', 'lastName', 'password'],
      credentials.map((credential) => [
        credential.ldapUsername,
        credential.givenName,
        credential.lastName,
        credential.password,
      ]),
    );
    const stamp = new Date().toISOString().slice(0, 10);
    downloadCsv(`credenciales-rotadas-${stamp}.csv`, csv);
    this.hasDownloaded.set(true);
  }

  /**
   * Closing discards the plaintext passwords for good, so warn first if they
   * have not been downloaded yet.
   */
  close() {
    if (this.credentials() && !this.hasDownloaded()) {
      const confirmed = confirm(
        'No ha descargado el archivo CSV. Las contraseñas generadas se perderán definitivamente y no podrán recuperarse. ¿Desea cerrar de todas formas?',
      );
      if (!confirmed) return;
    }
    this.credentials.set(null);
    this.activeModal.close(this.hasDownloaded() ? 'success' : 'closed');
  }
}
