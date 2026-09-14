import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { DatePipe, NgClass } from '@angular/common';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import Fuse from 'fuse.js';
import {
  ChatConversationSummaryDto,
  ContentOwnerDto,
  GameConversationSummaryDto,
} from '../../../domain';
import { UserRole } from '../../../domain/user.dto';
import { ChatService } from '../../../services';
import { GameService } from '../../../services/game.service';
import { reportKey, ReportService } from '../../../services/report.service';
import { SortOrder, UserService } from '../../../services/user.service';

export type ConversationTab = 'qna' | 'game';

type ConversationSortField =
  | 'ldapUsername'
  | 'givenName'
  | 'lastName'
  | 'program'
  | 'semester'
  | 'role'
  | 'title'
  | 'attemptCount'
  | 'messageCount'
  | 'completedChapterCount'
  | 'points'
  | 'startedAt'
  | 'lastActivityAt';

/** A QnA chat or a game, flattened so both tabs share one table. */
interface ConversationRow {
  id: string;
  owner: ContentOwnerDto;
  title: string;
  messageCount: number;
  attemptCount: number | null;
  completedChapterCount: number | null;
  points: number | null;
  startedAt: string;
  lastActivityAt: string | null;
  link: string[];
}

interface Column {
  field: ConversationSortField;
  label: string;
  align?: 'center';
}

const OWNER_COLUMNS: Column[] = [
  { field: 'ldapUsername', label: 'Usuario' },
  { field: 'givenName', label: 'Nombre' },
  { field: 'lastName', label: 'Apellido' },
  { field: 'program', label: 'Programa' },
  { field: 'semester', label: 'Sem.', align: 'center' },
  { field: 'role', label: 'Rol', align: 'center' },
];

/** Table columns per tab, in display order (the template follows it). */
const COLUMNS: Record<ConversationTab, Column[]> = {
  qna: [
    ...OWNER_COLUMNS,
    { field: 'title', label: 'Conversación' },
    { field: 'messageCount', label: 'Mensajes', align: 'center' },
    { field: 'startedAt', label: 'Iniciada' },
    { field: 'lastActivityAt', label: 'Última actividad' },
  ],
  game: [
    ...OWNER_COLUMNS,
    { field: 'title', label: 'Partida' },
    { field: 'attemptCount', label: 'Intentos', align: 'center' },
    { field: 'messageCount', label: 'Mensajes', align: 'center' },
    { field: 'completedChapterCount', label: 'Capítulos', align: 'center' },
    { field: 'points', label: 'Mofids', align: 'center' },
    { field: 'startedAt', label: 'Iniciada' },
    { field: 'lastActivityAt', label: 'Última actividad' },
  ],
};

/** Counts and dates are most useful highest-first; text ascending. */
const DESCENDING_FIRST = new Set<ConversationSortField>([
  'attemptCount',
  'messageCount',
  'completedChapterCount',
  'points',
  'startedAt',
  'lastActivityAt',
]);

/** Fields the search bar matches against. */
const SEARCH_KEYS = [
  'owner.ldapUsername',
  'owner.givenName',
  'owner.lastName',
  'owner.email',
  'owner.program',
  'title',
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

function sortValue(
  row: ConversationRow,
  field: ConversationSortField,
): string | number | null {
  switch (field) {
    case 'ldapUsername':
    case 'givenName':
    case 'lastName':
    case 'program':
    case 'role':
    case 'semester':
      return row.owner[field];
    case 'startedAt':
      return new Date(row.startedAt).getTime();
    case 'lastActivityAt':
      return row.lastActivityAt ? new Date(row.lastActivityAt).getTime() : null;
    default:
      return row[field];
  }
}

/** Orders two sort values; empty values always go last. */
function compareValues(
  a: string | number | null,
  b: string | number | null,
  direction: 1 | -1,
): number {
  if (a === null || b === null) {
    return a === b ? 0 : a === null ? 1 : -1;
  }
  if (typeof a === 'number' && typeof b === 'number') {
    return (a - b) * direction;
  }
  return (
    String(a).localeCompare(String(b), 'es', { sensitivity: 'base' }) *
    direction
  );
}

/**
 * Cross-user AI conversation browser for ROOT and ADMIN, with one tab per
 * assistant the students use: the QnA chat and the game.
 *
 * Which conversations appear is decided entirely by the backend from the role
 * stored in the database (strictly-lower rank only); this component never
 * filters for authorization, only for convenience. Both lists load up front,
 * so switching tabs is instant; searching, sorting and paging run client-side.
 */
@Component({
  selector: 'app-user-conversations',
  standalone: true,
  imports: [RouterLink, NgClass, DatePipe],
  templateUrl: './user-conversations.component.html',
  styleUrls: [
    '../user-journals/user-journals.component.scss',
    './user-conversations.component.scss',
  ],
})
export class UserConversationsComponent implements OnInit {
  private readonly chatService = inject(ChatService);
  private readonly gameService = inject(GameService);
  private readonly userService = inject(UserService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  readonly reportService = inject(ReportService);

  tab = signal<ConversationTab>('qna');
  chats = signal<ChatConversationSummaryDto[]>([]);
  games = signal<GameConversationSummaryDto[]>([]);
  loading = signal(true);
  loadError = signal<string | undefined>(undefined);

  /**
   * Only conversations with messages, on by default: every new game creates an
   * empty chat per chapter, which would otherwise bury the ones with content.
   */
  onlyWithMessages = signal(true);

  /** Set from `?userId=`, when arriving from the user admin table or a viewer. */
  userIdFilter = signal<string | undefined>(undefined);

  searchTerm = signal('');
  sortBy = signal<ConversationSortField>('lastActivityAt');
  sortOrder = signal<SortOrder>('DESC');

  currentPage = signal(1);
  itemsPerPage = 10;

  columns = computed(() => COLUMNS[this.tab()]);

  rows = computed<ConversationRow[]>(() =>
    this.tab() === 'qna'
      ? this.chats().map((chat) => ({
          id: chat.chatId,
          owner: chat.owner,
          title: chat.chatName || 'Conversación sin título',
          messageCount: chat.messageCount,
          attemptCount: null,
          completedChapterCount: null,
          points: null,
          startedAt: chat.createdAt,
          lastActivityAt: chat.updatedAt,
          link: ['/user-admin/conversations/chats', chat.chatId],
        }))
      : this.games().map((game) => ({
          id: game.gameId,
          owner: game.owner,
          title: game.gameName || 'Partida sin nombre',
          messageCount: game.messageCount,
          attemptCount: game.attemptCount,
          completedChapterCount: game.completedChapterCount,
          points: game.points,
          startedAt: game.createdAt,
          lastActivityAt: game.lastActivityAt,
          link: ['/user-admin/conversations/games', game.gameId],
        })),
  );

  /**
   * The owner shown in the "filtered by student" chip. Read from the user list
   * first, because a student with no conversations produces no row to take a
   * name from — exactly when the chip has to explain the empty table.
   */
  filteredUserLabel = computed(() => {
    const id = this.userIdFilter();
    if (!id) return undefined;
    const user = this.userService.users().find((item) => item.id === id);
    const owner =
      user ??
      [...this.chats(), ...this.games()].find((item) => item.owner.id === id)
        ?.owner;
    return owner
      ? `${owner.givenName} ${owner.lastName} (${owner.ldapUsername})`
      : undefined;
  });

  /** Rebuilt only when the rows change, not on every keystroke. */
  private readonly fuse = computed(
    () =>
      new Fuse(this.rows(), {
        keys: SEARCH_KEYS,
        threshold: 0.35,
        ignoreLocation: true,
        getFn: (obj, path) => {
          const keys = Array.isArray(path) ? path : path.split('.');
          let value: unknown = obj;
          for (const key of keys) {
            value = (value as Record<string, unknown> | undefined)?.[key];
          }
          return typeof value === 'string' ? normalizeForSearch(value) : '';
        },
      }),
  );

  sortedRows = computed(() => {
    const term = this.searchTerm().trim();
    const rows = term
      ? this.fuse()
          .search(normalizeForSearch(term))
          .map((result) => result.item)
      : this.rows();
    const field = this.sortBy();
    const direction = this.sortOrder() === 'ASC' ? 1 : -1;
    return [...rows].sort((a, b) =>
      compareValues(sortValue(a, field), sortValue(b, field), direction),
    );
  });

  totalRows = computed(() => this.sortedRows().length);
  totalPages = computed(() => Math.ceil(this.totalRows() / this.itemsPerPage));

  /** The current page, clamped into range after the list shrinks. */
  readonly safePageNumber = computed(() =>
    Math.min(this.currentPage(), Math.max(this.totalPages(), 1)),
  );

  paginatedRows = computed(() => {
    const start = (this.safePageNumber() - 1) * this.itemsPerPage;
    return this.sortedRows().slice(start, start + this.itemsPerPage);
  });

  displayRange = computed(() => {
    if (this.totalRows() === 0) return { start: 0, end: 0 };
    const start = (this.safePageNumber() - 1) * this.itemsPerPage + 1;
    const end = Math.min(
      this.safePageNumber() * this.itemsPerPage,
      this.totalRows(),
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
    const query = this.route.snapshot.queryParamMap;
    this.tab.set(query.get('tab') === 'game' ? 'game' : 'qna');
    const userId = query.get('userId');
    this.userIdFilter.set(userId ?? undefined);

    // Only needed to name the filtered student in the chip; on a hard refresh
    // the shared user list is still empty, so fill it once.
    if (userId && this.userService.users().length === 0) {
      await this.userService.getAllUsers().catch(() => undefined);
    }

    await this.load();
  }

  /** Fetches both conversation lists with the current server-side filters. */
  private async load() {
    this.loading.set(true);
    this.loadError.set(undefined);
    const query = {
      userId: this.userIdFilter(),
      onlyWithMessages: this.onlyWithMessages(),
    };
    try {
      const [chats, games] = await Promise.all([
        this.chatService.getUserConversations(query),
        this.gameService.getUserGameConversations(query),
      ]);
      this.chats.set(chats);
      this.games.set(games);
    } catch (error) {
      console.error('Error al cargar las conversaciones:', error);
      this.loadError.set(
        'No se pudieron cargar las conversaciones. Intente nuevamente.',
      );
      this.chats.set([]);
      this.games.set([]);
    } finally {
      this.loading.set(false);
    }
  }

  selectTab(tab: ConversationTab) {
    if (tab === this.tab()) return;
    this.tab.set(tab);
    this.currentPage.set(1);
    if (!COLUMNS[tab].some((column) => column.field === this.sortBy())) {
      this.sortBy.set('lastActivityAt');
      this.sortOrder.set('DESC');
    }
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { tab },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  onSearchInput(value: string) {
    this.searchTerm.set(value);
    this.currentPage.set(1);
  }

  clearSearch() {
    this.onSearchInput('');
  }

  async toggleOnlyWithMessages(checked: boolean) {
    this.onlyWithMessages.set(checked);
    this.currentPage.set(1);
    await this.load();
  }

  /** Drops the single-student filter and returns to the full listing. */
  async clearUserFilter() {
    this.userIdFilter.set(undefined);
    this.currentPage.set(1);
    await this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { tab: this.tab() },
    });
    await this.load();
  }

  /** Sorts by `field`, toggling direction when it is already the active column. */
  sortByField(field: ConversationSortField) {
    if (this.sortBy() === field) {
      this.sortOrder.update((order) => (order === 'ASC' ? 'DESC' : 'ASC'));
    } else {
      this.sortBy.set(field);
      this.sortOrder.set(DESCENDING_FIRST.has(field) ? 'DESC' : 'ASC');
    }
    this.currentPage.set(1);
  }

  /** Bootstrap icon reflecting this column's sort state. */
  sortIcon(field: ConversationSortField): string {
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

  // Downloads

  isRowDownloading(row: ConversationRow): boolean {
    return this.reportService.isPending(
      this.tab() === 'qna' ? reportKey.chat(row.id) : reportKey.game(row.id),
    );
  }

  downloadRow(row: ConversationRow) {
    if (this.tab() === 'qna') {
      void this.reportService.downloadChat(row.id);
    } else {
      void this.reportService.downloadGame(row.id);
    }
  }

  isBulkDownloading(): boolean {
    return this.reportService.isPending(
      reportKey.conversations(this.userIdFilter()),
    );
  }

  /** Every conversation with messages, QnA and game, for the current scope. */
  downloadAll() {
    void this.reportService.downloadConversations(this.userIdFilter());
  }

  // Pagination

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
