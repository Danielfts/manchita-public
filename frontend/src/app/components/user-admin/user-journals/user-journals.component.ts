import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { DatePipe, NgClass } from '@angular/common';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import Fuse from 'fuse.js';
import { GameService } from '../../../services/game.service';
import { JournalSortField, UserJournalSummaryDto } from '../../../domain';
import { UserRole } from '../../../domain/user.dto';
import { SortOrder, UserService } from '../../../services/user.service';
import { reportKey, ReportService } from '../../../services/report.service';

/** Fields the search bar matches against. */
const SEARCH_KEYS = [
  'ldapUsername',
  'givenName',
  'lastName',
  'email',
  'program',
  'gameName',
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

/**
 * Cross-user journal browser for ROOT and ADMIN.
 *
 * Which journals appear is decided entirely by the backend from the role
 * stored in the database (strictly-lower rank only); this component never
 * filters for authorization, only for convenience.
 */
@Component({
  selector: 'app-user-journals',
  standalone: true,
  imports: [RouterLink, NgClass, DatePipe],
  templateUrl: './user-journals.component.html',
  styleUrl: './user-journals.component.scss',
})
export class UserJournalsComponent implements OnInit {
  private readonly gameService = inject(GameService);
  private readonly userService = inject(UserService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  readonly reportService = inject(ReportService);
  readonly reportKey = reportKey;

  journals = signal<UserJournalSummaryDto[]>([]);
  loading = signal(true);
  loadError = signal<string | undefined>(undefined);

  /**
   * Only journals with at least one chapter entry, on by default: the point of
   * the page is reading what students wrote, and a fresh cohort is mostly
   * empty games. The toggle is server-side, so it also shrinks the payload.
   */
  onlyWithEntries = signal(true);

  /** Set from `?userId=`, when arriving from a row of the user admin table. */
  userIdFilter = signal<string | undefined>(undefined);

  /** Table columns, in display order, that can be sorted on the server. */
  readonly sortableColumns: Array<{
    field: JournalSortField;
    label: string;
    align?: 'center';
  }> = [
    { field: 'ldapUsername', label: 'Usuario' },
    { field: 'givenName', label: 'Nombre' },
    { field: 'lastName', label: 'Apellido' },
    { field: 'program', label: 'Programa' },
    { field: 'semester', label: 'Sem.', align: 'center' },
    { field: 'role', label: 'Rol', align: 'center' },
    { field: 'gameName', label: 'Partida' },
    { field: 'entryCount', label: 'Entradas', align: 'center' },
    { field: 'completedChapterCount', label: 'Capítulos', align: 'center' },
    { field: 'points', label: 'Mofids', align: 'center' },
    { field: 'createdAt', label: 'Creada' },
    { field: 'updatedAt', label: 'Actualizada' },
  ];

  // Search state. Filtering runs client-side over the eagerly-loaded list.
  searchTerm = signal('');

  // Sorting state. Sorting runs server-side; changing it refetches.
  sortBy = signal<JournalSortField>('updatedAt');
  sortOrder = signal<SortOrder>('DESC');

  // Pagination state
  currentPage = signal(1);
  itemsPerPage = 10;

  /**
   * The owner shown in the "filtered by student" chip, if any.
   *
   * Read from the user list rather than from the rows, because a student with
   * no journals at all produces no row to take a name from — which is exactly
   * the case where the chip has to explain why the table is empty.
   */
  filteredUserLabel = computed(() => {
    const id = this.userIdFilter();
    if (!id) return undefined;
    const user = this.userService.users().find((item) => item.id === id);
    if (user) {
      return `${user.givenName} ${user.lastName} (${user.ldapUsername})`;
    }
    const row = this.journals().find((item) => item.userId === id);
    return row
      ? `${row.givenName} ${row.lastName} (${row.ldapUsername})`
      : undefined;
  });

  /**
   * The Fuse index, rebuilt only when the underlying list changes rather than
   * on every keystroke. `getFn` strips diacritics because Fuse does not fold
   * accents on its own and the data here is Spanish.
   */
  private readonly fuse = computed(
    () =>
      new Fuse(this.journals(), {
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

  filteredJournals = computed(() => {
    const term = this.searchTerm().trim();
    if (!term) return this.journals();
    return this.fuse()
      .search(normalizeForSearch(term))
      .map((result) => result.item);
  });

  totalJournals = computed(() => this.filteredJournals().length);
  totalPages = computed(() =>
    Math.ceil(this.totalJournals() / this.itemsPerPage),
  );

  /**
   * The current page, clamped into range. Narrowing the search would otherwise
   * strand the view on an empty page.
   */
  readonly safePageNumber = computed(() =>
    Math.min(this.currentPage(), Math.max(this.totalPages(), 1)),
  );

  paginatedJournals = computed(() => {
    const start = (this.safePageNumber() - 1) * this.itemsPerPage;
    return this.filteredJournals().slice(start, start + this.itemsPerPage);
  });

  displayRange = computed(() => {
    if (this.totalJournals() === 0) return { start: 0, end: 0 };
    const start = (this.safePageNumber() - 1) * this.itemsPerPage + 1;
    const end = Math.min(
      this.safePageNumber() * this.itemsPerPage,
      this.totalJournals(),
    );
    return { start, end };
  });

  isFirstPage = computed(() => this.safePageNumber() <= 1);
  isLastPage = computed(() => this.safePageNumber() >= this.totalPages());

  pageNumbers = computed(() => {
    const total = this.totalPages();
    const current = this.safePageNumber();
    const pages: number[] = [];

    // Show max 5 page numbers
    let startPage = Math.max(1, current - 2);
    let endPage = Math.min(total, current + 2);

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
    const userId = this.route.snapshot.queryParamMap.get('userId');
    this.userIdFilter.set(userId ?? undefined);

    // Only needed to name the filtered student in the chip; on a hard refresh
    // the shared user list is still empty, so fill it once.
    if (userId && this.userService.users().length === 0) {
      await this.userService.getAllUsers().catch(() => undefined);
    }

    await this.load();
  }

  /** Fetches every visible journal with the current server-side filters. */
  private async load() {
    this.loading.set(true);
    this.loadError.set(undefined);
    try {
      const result = await this.gameService.getUserJournals({
        sortBy: this.sortBy(),
        sortOrder: this.sortOrder(),
        onlyWithEntries: this.onlyWithEntries(),
        userId: this.userIdFilter(),
      });
      this.journals.set(result.items);
    } catch (error) {
      console.error('Error al cargar las bitácoras:', error);
      this.loadError.set(
        'No se pudieron cargar las bitácoras. Intente nuevamente.',
      );
      this.journals.set([]);
    } finally {
      this.loading.set(false);
    }
  }

  isBulkDownloading(): boolean {
    return this.reportService.isPending(
      reportKey.journals(this.userIdFilter()),
    );
  }

  /**
   * Every journal with entries for the current scope (one student, or all).
   * The "Solo con bitácoras" switch does not apply: empty journals have
   * nothing to export.
   */
  downloadAll() {
    void this.reportService.downloadJournals(this.userIdFilter());
  }

  onSearchInput(value: string) {
    this.searchTerm.set(value);
    this.currentPage.set(1);
  }

  clearSearch() {
    this.onSearchInput('');
  }

  async toggleOnlyWithEntries(checked: boolean) {
    this.onlyWithEntries.set(checked);
    this.currentPage.set(1);
    await this.load();
  }

  /** Drops the single-student filter and returns to the full listing. */
  async clearUserFilter() {
    this.userIdFilter.set(undefined);
    this.currentPage.set(1);
    await this.router.navigate([], {
      relativeTo: this.route,
      queryParams: {},
    });
    await this.load();
  }

  /**
   * Sorts by `field`, toggling direction when it is already the active column.
   * Sorting happens on the server, so this refetches.
   */
  async sortByField(field: JournalSortField) {
    if (this.sortBy() === field) {
      this.sortOrder.update((order) => (order === 'ASC' ? 'DESC' : 'ASC'));
    } else {
      this.sortBy.set(field);
      // Counts and dates are most useful highest-first; text ascending.
      this.sortOrder.set(
        field === 'entryCount' ||
          field === 'completedChapterCount' ||
          field === 'points' ||
          field === 'createdAt' ||
          field === 'updatedAt'
          ? 'DESC'
          : 'ASC',
      );
    }
    this.currentPage.set(1);
    await this.load();
  }

  /** Bootstrap icon reflecting this column's sort state. */
  sortIcon(field: JournalSortField): string {
    if (this.sortBy() !== field) return 'bi-arrow-down-up';
    return this.sortOrder() === 'ASC' ? 'bi-sort-down-alt' : 'bi-sort-down';
  }

  getRoleBadgeClass(role: UserRole): string {
    switch (role) {
      case UserRole.ROOT:
        return 'bg-danger';
      case UserRole.ADMIN:
        return 'bg-warning text-dark';
      default:
        return 'bg-primary';
    }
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
}
