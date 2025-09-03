import { Component, inject, input, OnInit, signal } from '@angular/core';
import { ChatComponent } from '../../chat/chat.component';
import Chapter from '../../../domain/chapter.dto';
import { TitleCasePipe } from '@angular/common';
import { ChatService } from '../../../services';
import { marked } from 'marked';
import DOMPurify from 'dompurify';
import { DomSanitizer } from '@angular/platform-browser';
import { AppToastService } from '../../../services/app-toast.service';
import { GameChatDto } from '../../../domain/game-save.dto';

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
  imports: [ChatComponent, TitleCasePipe],
  templateUrl: './game-chat.component.html',
  styleUrl: './game-chat.component.scss',
})
export class GameChatComponent implements OnInit {
  private readonly chatService = inject(ChatService);
  private readonly sanitizer = inject(DomSanitizer);
  private readonly toastService = inject(AppToastService);
  chapter = input.required<Chapter>();
  gameChat = input.required<GameChatDto | null>();

  responsePending = signal<boolean>(false);
  messages = signal(new Map());
  promptSignal = signal('');
  allowSubmit = signal(true);
  handleReaction = () => {};
  handleComment = () => {};
  handlePromptSend = async () => {
    const chat = this.gameChat();
    console.debug(chat);
    if (chat === null || chat === undefined) return;
    const { gameId, id: chatId } = chat;
    this.responsePending.set(true);
    this.chatService
      .requestGameInteraction(gameId, chatId, this.promptSignal())
      .subscribe({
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
            return current;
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

  ngOnInit(): void {}
}
