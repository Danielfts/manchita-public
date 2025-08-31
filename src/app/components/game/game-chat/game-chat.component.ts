import { Component, inject, input, signal } from '@angular/core';
import { ChatComponent } from '../../chat/chat.component';
import Chapter from '../../../domain/chapter.dto';
import { TitleCasePipe } from '@angular/common';
import { ChatService } from '../../../services';
import { marked } from 'marked';
import DOMPurify from 'dompurify';
import { DomSanitizer } from '@angular/platform-browser';
import { AppToastService } from '../../../services/app-toast.service';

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
export class GameChatComponent {
  private readonly chatService = inject(ChatService);
  private readonly sanitizer = inject(DomSanitizer);
  private readonly toastService = inject(AppToastService);
  chapter = input.required<Chapter>();
  chatId = null;
  responsePending = signal<boolean>(false);
  messages = signal(new Map());
  promptSignal = signal('');
  allowSubmit = signal(true);
  handleReaction = () => {};
  handleComment = () => {};
  handlePromptSend = async () => {
    this.responsePending.set(true);
    this.chatService
      .requestGameInteraction(this.chatId!, this.promptSignal())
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
          if (data.type === 'tool' && data.name === 'title') {
            this.chatService.updateChatTitleInUI(this.chatId!, data.content);
          }
          this.chatService.moveChatSummaryToStart(this.chatId!);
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
}
