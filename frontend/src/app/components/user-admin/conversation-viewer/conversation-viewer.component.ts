import {
  Component,
  computed,
  DestroyRef,
  inject,
  OnInit,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { DatePipe, TitleCasePipe } from '@angular/common';
import {
  ActivatedRoute,
  Router,
  RouterLink,
  RouterLinkActive,
} from '@angular/router';
import { STEPPER_GLOBAL_OPTIONS } from '@angular/cdk/stepper';
import { MatIcon } from '@angular/material/icon';
import { MatStepperModule } from '@angular/material/stepper';
import { NgbDropdownModule } from '@ng-bootstrap/ng-bootstrap';
import { combineLatest } from 'rxjs';
import Chapter from '../../../domain/chapter.dto';
import {
  ChatConversationDetailDto,
  ChatConversationSummaryDto,
  ContentOwnerDto,
  GameChatConversationDto,
  GameConversationAttemptDto,
  GameConversationDetailDto,
  GameConversationSummaryDto,
} from '../../../domain';
import { ChatService } from '../../../services';
import { GameService } from '../../../services/game.service';
import { reportKey, ReportService } from '../../../services/report.service';
import { ConversationThreadComponent } from './conversation-thread/conversation-thread.component';

export type ConversationKind = 'qna' | 'game';

interface AttemptOption extends GameConversationAttemptDto {
  /** 1-based, in creation order — what the student's dropdown calls "Intento". */
  number: number;
}

/** What the game view is showing, resolved from the URL with defaults. */
interface GameSelection {
  story: number;
  chapter: Chapter | undefined;
  attempts: AttemptOption[];
  attempt: AttemptOption | undefined;
}

interface SelectionQuery {
  story: string | null;
  chapter: string | null;
  attempt: string | null;
}

/** The two game modes as the assistant menu presents them. */
const STORIES = [
  { story: 1, name: 'Manchita Guía', image: 'assets/manchita-buttons/guia.png' },
  {
    story: 2,
    name: 'Manchita Explora',
    image: 'assets/manchita-buttons/explora.png',
  },
];

const NOT_AVAILABLE =
  'No se pudo cargar esta conversación. Puede que ya no exista o que no tengas permiso para verla.';

/** The most recently written item that has messages, if any. */
function latestWithMessages<T extends { messageCount: number; updatedAt: string }>(
  items: T[],
): T | undefined {
  return items
    .filter((item) => item.messageCount > 0)
    .reduce<T | undefined>(
      (latest, item) =>
        !latest || new Date(item.updatedAt) > new Date(latest.updatedAt)
          ? item
          : latest,
      undefined,
    );
}

/**
 * Read-only view of another user's AI conversations for ROOT and ADMIN, laid
 * out like the screens the student uses: a sidebar listing their chats or
 * games, and — for games — story tabs, the chapter stepper and the attempt
 * dropdown. The route declares which kind via `data.conversationKind`.
 *
 * For games, the story, chapter and attempt live in the query string so a
 * specific attempt can be linked to; missing or stale values fall back to the
 * student's latest activity. Which conversations load at all is decided by the
 * backend's rank rules.
 */
@Component({
  selector: 'app-conversation-viewer',
  standalone: true,
  imports: [
    RouterLink,
    RouterLinkActive,
    DatePipe,
    TitleCasePipe,
    MatStepperModule,
    MatIcon,
    NgbDropdownModule,
    ConversationThreadComponent,
  ],
  providers: [
    {
      provide: STEPPER_GLOBAL_OPTIONS,
      useValue: { displayDefaultIndicatorType: false },
    },
  ],
  templateUrl: './conversation-viewer.component.html',
  styleUrl: './conversation-viewer.component.scss',
})
export class ConversationViewerComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly chatService = inject(ChatService);
  private readonly gameService = inject(GameService);
  readonly reportService = inject(ReportService);

  readonly reportKey = reportKey;
  readonly stories = STORIES;
  kind: ConversationKind = 'qna';

  owner = signal<ContentOwnerDto | undefined>(undefined);
  chatSummaries = signal<ChatConversationSummaryDto[]>([]);
  gameSummaries = signal<GameConversationSummaryDto[]>([]);
  loading = signal(true);
  loadError = signal<string | undefined>(undefined);

  // QnA
  chat = signal<ChatConversationDetailDto | undefined>(undefined);

  // Game
  game = signal<GameConversationDetailDto | undefined>(undefined);
  chapters = signal<Chapter[]>([]);
  selection = signal<GameSelection | undefined>(undefined);
  attemptThread = signal<GameChatConversationDto | undefined>(undefined);
  threadLoading = signal(false);

  storyChapters = computed(() => {
    const story = this.selection()?.story ?? 1;
    return this.chapters()
      .filter((chapter) => chapter.story === story)
      .sort((a, b) => a.index - b.index);
  });

  selectedStepIndex = computed(() => {
    const chapterId = this.selection()?.chapter?.id;
    return Math.max(
      0,
      this.storyChapters().findIndex((chapter) => chapter.id === chapterId),
    );
  });

  /** Back to the list, narrowed to this student, on the tab of this view. */
  backQueryParams = computed(() => ({
    tab: this.kind,
    userId: this.owner()?.id ?? null,
  }));

  /** Discards responses that arrive after a newer navigation. */
  private requestId = 0;

  /** The in-flight load of a game, shared by back-to-back route emissions. */
  private gameRequest?: {
    gameId: string;
    promise: Promise<[GameConversationDetailDto, Chapter[]]>;
  };

  ngOnInit() {
    this.kind =
      this.route.snapshot.data['conversationKind'] === 'game' ? 'game' : 'qna';

    combineLatest([this.route.paramMap, this.route.queryParamMap])
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(([params, query]) => {
        if (this.kind === 'qna') {
          void this.showChat(params.get('chatId') ?? '');
        } else {
          void this.showGame(params.get('gameId') ?? '', {
            story: query.get('story'),
            chapter: query.get('chapter'),
            attempt: query.get('attempt'),
          });
        }
      });
  }

  // ===== QnA =====

  private async showChat(chatId: string) {
    if (this.chat()?.chatId === chatId) return;
    const request = ++this.requestId;
    this.loading.set(true);
    this.loadError.set(undefined);
    try {
      const chat = await this.chatService.getUserConversation(chatId);
      if (request !== this.requestId) return;
      this.chat.set(chat);
      this.setOwner(chat.owner);
    } catch (error) {
      if (request !== this.requestId) return;
      console.error('Error al cargar la conversación:', error);
      this.chat.set(undefined);
      this.loadError.set(NOT_AVAILABLE);
    } finally {
      if (request === this.requestId) this.loading.set(false);
    }
  }

  // ===== Game =====

  private async showGame(gameId: string, query: SelectionQuery) {
    const request = ++this.requestId;
    this.loadError.set(undefined);

    if (this.game()?.gameId !== gameId) {
      this.loading.set(true);
      this.attemptThread.set(undefined);
      if (this.gameRequest?.gameId !== gameId) {
        this.gameRequest = {
          gameId,
          promise: Promise.all([
            this.gameService.getUserGameConversation(gameId),
            this.gameService.loadChapters(),
          ]),
        };
      }
      try {
        const [game, chapters] = await this.gameRequest.promise;
        if (request !== this.requestId) return;
        this.game.set(game);
        this.chapters.set(chapters);
        this.setOwner(game.owner);
      } catch (error) {
        if (request !== this.requestId) return;
        console.error('Error al cargar el juego:', error);
        this.gameRequest = undefined;
        this.game.set(undefined);
        this.selection.set(undefined);
        this.loadError.set(NOT_AVAILABLE);
        return;
      } finally {
        if (request === this.requestId) this.loading.set(false);
      }
    }

    const selection = this.resolveSelection(query);
    this.selection.set(selection);

    const attempt = selection.attempt;
    if (!attempt) {
      this.attemptThread.set(undefined);
      this.threadLoading.set(false);
      return;
    }
    if (this.attemptThread()?.id === attempt.id) {
      this.threadLoading.set(false);
      return;
    }

    this.threadLoading.set(true);
    try {
      const thread = await this.gameService.getUserGameChat(gameId, attempt.id);
      if (request !== this.requestId) return;
      this.attemptThread.set(thread);
    } catch (error) {
      if (request !== this.requestId) return;
      console.error('Error al cargar el intento:', error);
      this.attemptThread.set(undefined);
      this.loadError.set('No se pudo cargar este intento. Intente nuevamente.');
    } finally {
      if (request === this.requestId) this.threadLoading.set(false);
    }
  }

  /**
   * Turns the query string into a selection. Anything missing or no longer
   * valid falls back to where the student last wrote something, then to the
   * start of the story, the way the student's own game opens where they left
   * off.
   */
  private resolveSelection(query: SelectionQuery): GameSelection {
    const game = this.game()!;
    const chapters = this.chapters();
    const latest = latestWithMessages(game.chats);
    const latestChapter = chapters.find(
      (chapter) => chapter.id === latest?.chapterId,
    );

    const requestedStory = Number(query.story);
    const story =
      requestedStory === 1 ||
      (requestedStory === 2 && this.isStoryAvailable(2))
        ? requestedStory
        : (latestChapter?.story ?? 1);

    const storyChapters = chapters
      .filter((chapter) => chapter.story === story)
      .sort((a, b) => a.index - b.index);
    const chapter =
      storyChapters.find((item) => item.id === query.chapter) ??
      (latestChapter?.story === story ? latestChapter : undefined) ??
      storyChapters[0];

    const attempts = game.chats
      .filter((item) => item.chapterId === chapter?.id)
      .sort(
        (a, b) =>
          new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime(),
      )
      .map((item, index) => ({ ...item, number: index + 1 }));
    const attempt =
      attempts.find((item) => item.id === query.attempt) ??
      latestWithMessages(attempts) ??
      attempts.at(-1);

    return { story, chapter, attempts, attempt };
  }

  /** Story 2 opens once the student unlocks it by finishing story 1. */
  isStoryAvailable(story: number): boolean {
    if (story === 1) return true;
    const game = this.game();
    if (!game) return false;
    return (
      game.unlockedStory2At !== null ||
      this.chapters().some(
        (chapter) =>
          chapter.story === story &&
          game.chats.some((attempt) => attempt.chapterId === chapter.id),
      )
    );
  }

  isChapterCompleted(chapter: Chapter): boolean {
    return this.game()?.completedChapterIds.includes(chapter.id) ?? false;
  }

  selectStory(story: number) {
    if (story === this.selection()?.story || !this.isStoryAvailable(story)) {
      return;
    }
    this.navigateSelection({ story });
  }

  /**
   * The stepper also reports programmatic index changes; ignoring the current
   * chapter keeps that from dropping an attempt given in the URL.
   */
  onStepChange(index: number) {
    const chapter = this.storyChapters()[index];
    if (!chapter || chapter.id === this.selection()?.chapter?.id) return;
    this.navigateSelection({ story: chapter.story, chapter: chapter.id });
  }

  selectAttempt(attemptId: string) {
    const selection = this.selection();
    if (!selection?.chapter || attemptId === selection.attempt?.id) return;
    this.navigateSelection({
      story: selection.story,
      chapter: selection.chapter.id,
      attempt: attemptId,
    });
  }

  private navigateSelection(query: {
    story: number;
    chapter?: string;
    attempt?: string;
  }) {
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: {
        story: query.story,
        chapter: query.chapter ?? null,
        attempt: query.attempt ?? null,
      },
    });
  }

  // ===== Sidebar =====

  private setOwner(owner: ContentOwnerDto) {
    const changed = this.owner()?.id !== owner.id;
    this.owner.set(owner);
    if (changed) void this.loadSidebar(owner.id);
  }

  /** The student's other chats or games, like their own sidebar lists them. */
  private async loadSidebar(userId: string) {
    try {
      if (this.kind === 'qna') {
        this.chatSummaries.set(
          await this.chatService.getUserConversations({ userId }),
        );
      } else {
        this.gameSummaries.set(
          await this.gameService.getUserGameConversations({ userId }),
        );
      }
    } catch (error) {
      console.error('Error al cargar la lista del estudiante:', error);
    }
  }
}
