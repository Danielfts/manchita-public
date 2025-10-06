import {
  Component,
  computed,
  inject,
  input,
  model,
  OnChanges,
  OnInit,
  signal,
  SimpleChanges,
} from '@angular/core';
import { ChatComponent } from '../../chat/chat.component';
import Chapter from '../../../domain/chapter.dto';
import { TitleCasePipe } from '@angular/common';
import { ChatService } from '../../../services';
import { marked } from 'marked';
import DOMPurify from 'dompurify';
import { DomSanitizer } from '@angular/platform-browser';
import { AppToastService } from '../../../services/app-toast.service';
import { GameChatDto } from '../../../domain/game-save.dto';
import { ParsedInteraction } from '../../../domain/chat-detail.dto';
import { NgbDropdownModule } from '@ng-bootstrap/ng-bootstrap';
import { GameService } from '../../../services/game.service';
import { Router } from '@angular/router';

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
  private readonly sanitizer = inject(DomSanitizer);
  private readonly toastService = inject(AppToastService);
  chapter = input.required<Chapter>();
  chapterChats = input.required<GameChatDto[] | null>();
  sortedChapterChats = computed(() => {
    const chats = this.chapterChats() || [];
    return chats.sort(
      (a, b) =>
        new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
    );
  });
  gameChat = model.required<GameChatDto | null>();
  attemptNumber = computed(() => {
    const chats = this.sortedChapterChats();
    const selectedChat = this.gameChat();
    if (chats === null || selectedChat === null) return 0;
    const index = chats.findIndex((v) => (v.id = selectedChat.id));
    return index + 1;
  });

  messages = signal<Map<string, ParsedInteraction>>(new Map());
  promptSignal = signal('');
  responsePending = signal<boolean>(false);
  allowSubmit = computed(
    () => !this.responsePending() && this.gameChat() !== null
  );
  handleReaction = () => {};
  handleComment = () => {};
  handlePromptSend = async () => {
    if (!this.allowSubmit()) return;
    const chat = this.gameChat();
    if (chat === null || chat === undefined) return;
    const { gameId, id: chatId } = chat;
    this.responsePending.set(true);
    const prompt = this.promptSignal();
    this.promptSignal.set('');
    this.chatService.requestGameInteraction(gameId, chatId, prompt).subscribe({
      next: async (data) => {
        if (data.type === 'ai-chunk') {
          const existingInteraction = this.messages().get(data.id!);
          if (existingInteraction && existingInteraction.type === 'ai-chunk')
            data.content = existingInteraction.content += data.content;
        }
        const unsanitizedHtml = await marked.parse(data.content);
        const sanitizedHtml = DOMPurify.sanitize(unsanitizedHtml);
        const htmlContent =
          this.sanitizer.bypassSecurityTrustHtml(sanitizedHtml);
        const parsedInteraction = { ...data, htmlContent };
        this.messages.update((current) => {
          current.set(parsedInteraction.id!, parsedInteraction);
          return new Map(current);
        });
      },
      error: (error) => {
        console.error(error);
        this.toastService.show(
          'Hubo un error inesperado en la interacción',
          ''
        );
      },
      complete: () => {
        this.responsePending.set(false);
      },
    });
  };

  createChatInChapter = async () => {
    const gameId = this.gameChat()?.gameId;
    const chapterId = this.gameChat()?.chapterId;
    if (gameId === undefined || chapterId === undefined) return;
    console.debug('Creating new chat');
    const result = await this.gameService.createChatInChapter(
      gameId,
      chapterId
    );
    console.debug(result.data);
  };

  navigateToChatId = (chatId: string) => {
    const gameId = this.gameChat()?.gameId;
    const chapterId = this.gameChat()?.chapterId;
    if (gameId === undefined || chapterId === undefined) return;
    console.log(chatId);
    console.log(this.chapterChats());
    // this.router.navigate([
    //   '/',
    //   'game',
    //   gameId,
    //   'chapter',
    //   chapterId,
    //   'chat',
    //   chatId,
    // ]);
  };

  ngOnInit(): void {}

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['gameChat']) {
      const existingThread = this.gameChat()?.thread ?? [];
      const parsedThread: ParsedInteraction[] = existingThread.map((item) => ({
        ...item,
        htmlContent: item.content,
      }));
      const threadMap = new Map(parsedThread.map((m) => [m.id!, m]));
      this.messages.set(threadMap);
    }
  }
}
