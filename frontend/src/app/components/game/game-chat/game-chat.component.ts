import {
  Component,
  computed,
  inject,
  input,
  OnChanges,
  OnInit,
  output,
  signal,
  SimpleChanges,
} from '@angular/core';
import { ChatComponent } from '../../chat/chat.component';
import { ChatMode } from '../../chat/chat-bubble/chat-bubble.component';
import Chapter from '../../../domain/chapter.dto';
import { TitleCasePipe } from '@angular/common';
import { ChatService } from '../../../services';
import { marked } from 'marked';
import DOMPurify from 'dompurify';
import { DomSanitizer } from '@angular/platform-browser';
import { AppToastService } from '../../../services/app-toast.service';
import { GameChatDto } from '../../../domain/game-save.dto';
import {
  HumanOptions,
  Interaction,
  ParsedInteraction,
} from '../../../domain/chat-detail.dto';
import { NgbDropdownModule } from '@ng-bootstrap/ng-bootstrap';
import { GameService } from '../../../services/game.service';
import { Router } from '@angular/router';
import { filter, lastValueFrom, Observable, tap } from 'rxjs';
import { AFFIRMATIONS } from '../constants/affirmations';
import { AuthService } from '../../../services/auth.service';
import { UserRole } from '../../../domain/user.dto';
import { NgbModal } from '@ng-bootstrap/ng-bootstrap';
import { GraphModalComponent } from '../../graph-modal/graph-modal.component';

const renderer = new marked.Renderer();
renderer.html = () => '';

marked.setOptions({
  breaks: true,
  gfm: true,
  renderer,
});

@Component({
  selector: 'app-game-chat',
  standalone: true,
  imports: [ChatComponent, TitleCasePipe, NgbDropdownModule],
  templateUrl: './game-chat.component.html',
  styleUrl: './game-chat.component.scss',
})
export class GameChatComponent implements OnInit, OnChanges {
  private readonly router = inject(Router);
  private readonly chatService = inject(ChatService);
  private readonly gameService = inject(GameService);
  private readonly authService = inject(AuthService);
  private readonly modalService = inject(NgbModal);
  private readonly sanitizer = inject(DomSanitizer);
  private readonly toastService = inject(AppToastService);
  isAdmin = computed(() => {
    const role = this.authService.profile()?.role;
    return role === UserRole.ROOT || role === UserRole.ADMIN;
  });
  chapter = input.required<Chapter | null>();
  /**
   * The floating Manchita over the chapter banner.
   *
   * Story 2 is a different character — Manchita Explora — so it gets its own
   * single gif rather than cycling the Temadigra set. Story 1 keeps rotating
   * through the seven so consecutive chapters do not look identical.
   */
  manchitaGif = computed(() => {
    const chapter = this.chapter();
    if (!chapter) return 'assets/manchita-gifs/Comp Manchita.gif';
    if (chapter.story === 2) return 'assets/manchita-gifs/manchita-explora.gif';
    const gifNames = [
      'Comp Manchita.gif',
      'Comp Manchita_1.gif',
      'Comp Manchita_2.gif',
      'Comp Manchita_3.gif',
      'Comp Manchita_4.gif',
      'Comp Manchita_5.gif',
      'Comp Manchita_6.gif',
    ];
    const index = (chapter.index - 1) % gifNames.length;
    return `assets/manchita-gifs/${gifNames[index]}`;
  });
  points = input<number>(0);
  mode = input<ChatMode>('game');
  /**
   * Whether `chapter` is the opening chapter of the story on screen.
   *
   * Derived by the parent from the story-filtered chapter list. The child only
   * ever receives a single chapter, so it cannot tell on its own, and hardcoding
   * `index === 1 || index === 11` would put the story boundary in yet another
   * place.
   */
  isFirstChapterOfStory = input<boolean>(false);
  chapterChats = input.required<GameChatDto[] | null>();
  sortedChapterChats = computed(() => {
    const chats = this.chapterChats() || [];
    return chats.sort(
      (a, b) =>
        new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime(),
    );
  });
  selectedGameChat = input.required<GameChatDto | null>();
  createChat = input.required<() => void>();
  navigateToChatId = input.required<(chatId: string) => void>();
  chapterCompleted = output<void>();
  attemptNumber = computed(() => {
    const chats = this.sortedChapterChats();
    const selectedChat = this.selectedGameChat();
    if (chats === null || selectedChat === null) return 0;
    const index = chats.findIndex((v) => v.id === selectedChat.id);
    return index + 1;
  });

  messages = signal<Map<string, ParsedInteraction | HumanOptions>>(new Map());
  promptSignal = signal('');
  responsePending = signal<boolean>(false);
  autoGeneratePending = signal<boolean>(false);
  cutsceneInProgress = signal<boolean>(true);
  allowSubmit = computed(
    () =>
      !this.cutsceneInProgress() &&
      !this.responsePending() &&
      this.selectedGameChat() !== null,
  );

  processInteraction = async (data: Interaction) => {
    if (data.type === 'ai-chunk') {
      const existingInteraction = this.messages().get(
        data.id!,
      ) as ParsedInteraction;
      if (existingInteraction && existingInteraction.type === 'ai-chunk')
        data.content = existingInteraction.content += data.content;
    }
    const unsanitizedHtml = await marked.parse(data.content);
    const sanitizedHtml = DOMPurify.sanitize(unsanitizedHtml);
    const htmlContent = this.sanitizer.bypassSecurityTrustHtml(sanitizedHtml);
    const parsedInteraction = { ...data, htmlContent };
    this.messages.update((current) => {
      current.set(parsedInteraction.id!, parsedInteraction);
      return new Map(current);
    });
  };

  handleReaction = () => {};
  handleComment = () => {};
  handleAutoGenerate = async () => {
    if (!this.isAdmin()) return;
    if (this.autoGeneratePending() || this.responsePending()) return;
    const chat = this.selectedGameChat();
    if (!chat) return;

    this.autoGeneratePending.set(true);
    let generatedContent = '';
    this.chatService.requestAutoGenerate(chat.gameId, chat.id).subscribe({
      next: (value) => {
        if (typeof value === 'string') return;
        if (value.type === 'ai-chunk') {
          generatedContent += value.content;
          return;
        }
        generatedContent = value.content;
      },
      error: (error) => {
        console.error(error);
        this.toastService.show('No se pudo generar una respuesta', '');
        this.autoGeneratePending.set(false);
      },
      complete: () => {
        if (generatedContent.trim().length > 0) {
          this.promptSignal.set(generatedContent);
        }
        this.autoGeneratePending.set(false);
      },
    });
  };

  handlePromptSend = async (triggerEmpty: boolean = false) => {
    if (!this.allowSubmit()) return;
    const chat = this.selectedGameChat();
    if (chat === null || chat === undefined) return;
    const { gameId, id: chatId } = chat;
    this.responsePending.set(true);
    const prompt = triggerEmpty ? '' : this.promptSignal();
    this.promptSignal.set('');
    this.chatService.requestGameInteraction(gameId, chatId, prompt).subscribe({
      next: (value) => {
        if (value === 'COMPLETE') {
          this.chapterCompleted.emit();
          return;
        } else {
          return this.processInteraction(value);
        }
      },
      error: (error) => {
        console.error(error);
        this.toastService.show(
          'Hubo un error inesperado en la interacción',
          '',
        );
        // `complete` never fires on an errored stream, so without this the
        // input stays disabled for the rest of the session and the chapter is
        // unrecoverable without a reload.
        this.responsePending.set(false);
      },
      complete: () => {
        this.responsePending.set(false);
      },
    });
  };

  openChapterGraph = async () => {
    const chapter = this.chapter();
    if (!chapter) return;
    try {
      const mermaidCode = await this.gameService.getChapterGraph(chapter.index);
      const modalRef = this.modalService.open(GraphModalComponent, {
        centered: true,
        size: 'xl',
      });
      modalRef.componentInstance.setMermaidCode(mermaidCode);
    } catch (error) {
      console.error(error);
      this.toastService.show('No se pudo obtener el grafo del capítulo', '');
    }
  };

  ngOnInit(): void {}

  async ngOnChanges(changes: SimpleChanges): Promise<void> {
    if (changes['selectedGameChat']) {
      const existingThread = this.selectedGameChat()?.thread ?? [];
      const parsedThread: ParsedInteraction[] = await Promise.all(
        existingThread.map(async (item) => {
          const unsanitizedHtml = await marked.parse(item.content);
          const sanitizedHtml = DOMPurify.sanitize(unsanitizedHtml);
          const htmlContent =
            this.sanitizer.bypassSecurityTrustHtml(sanitizedHtml);
          return {
            ...item,
            htmlContent,
          };
        }),
      );
      const threadMap = new Map(parsedThread.map((m) => [m.id!, m]));
      this.messages.set(threadMap);
    }

    if (changes['selectedGameChat'] || changes['chapter']) {
      const chapter = this.chapter();
      const chat = this.selectedGameChat();
      if (chapter === null || chat === null) return;
      if (
        // Start Chapter
        chat.chapterId === chapter.id &&
        this.isFirstChapterOfStory() &&
        chat.thread.length === 0
      ) {
        this.triggerIntro(chat);
      } else if (chat.chapterId === chapter.id && chat.thread.length === 0) {
        // Trigger first interaction in other chapters
        this.cutsceneInProgress.set(false);
        this.handlePromptSend(true);
      } else if (chat.chapterId === chapter.id && chat.thread.length > 0) {
        // Enable prompt if the converstation already has messages
        this.cutsceneInProgress.set(false);
      }
      //  else if (
      //   // Ending chapter
      //   chat.chapterId === chapter.id &&
      //   chapter.index === 10 &&
      //   chat.thread.length === 0
      // ) {
      //   this.triggerCutscene(
      //     chat,
      //     this.chatService
      //       .triggerEnding(chat.gameId, chat.id)
      //       .pipe(filter((v) => v !== 'COMPLETE')) as Observable<Interaction>,
      //   );
      // }
    }
  }

  private async triggerIntro(chat: GameChatDto) {
    this.cutsceneInProgress.set(true);
    let continueCutscene = true;
    let index = 0;
    while (continueCutscene) {
      continueCutscene = await this.triggerCutscene(
        chat,
        this.chatService
          .triggerPrologue(chat.gameId, chat.id, index)
          .pipe(filter((v) => v !== 'COMPLETE')) as Observable<Interaction>,
      );
      if (continueCutscene) {
        index++;
        let resolveContinue: () => void;
        const continuePromise = new Promise<void>((resolve) => {
          resolveContinue = resolve;
        });
        this.messages.update((current) => {
          let id = 'human-options-' + index;
          const labels = AFFIRMATIONS;
          const random = Math.floor(Math.random() * labels.length);
          const label = labels[random];
          let options = new HumanOptions(id, [
            {
              label,
              action: () => {
                resolveContinue();
              },
            },
          ]);
          current.set(id, options);
          return new Map(current);
        });
        await continuePromise;
      }
    }
    console.debug('Cutscene finished');
    this.cutsceneInProgress.set(false);
    this.handlePromptSend(true);
  }

  private async triggerCutscene(
    chat: GameChatDto,
    source: Observable<Interaction>,
  ) {
    console.log('Trigger cutscene!!');
    this.responsePending.set(true);
    const pipedSource = source.pipe(
      tap((value) => this.processInteraction(value)),
    );
    try {
      await lastValueFrom(pipedSource);
      this.responsePending.set(false);
    } catch (error) {
      if (error instanceof MessageEvent && error.data === 'Not Found') {
        console.debug('Cutscene finished');
        this.responsePending.set(false);
      } else {
        console.error(error);
        this.toastService.show(
          'Hubo un error inesperado en la interacción',
          '',
        );
        // Release the input here too: a failed cutscene otherwise leaves the
        // chapter with no way to type and no way to retry.
        this.responsePending.set(false);
      }
      return false;
    }
    return true;
  }
}
