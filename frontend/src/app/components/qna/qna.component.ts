import {
  Component,
  computed,
  inject,
  OnDestroy,
  OnInit,
  signal,
} from '@angular/core';
import { FormControl, FormsModule, ReactiveFormsModule } from '@angular/forms';
import { DomSanitizer } from '@angular/platform-browser';
import { ActivatedRoute, Router } from '@angular/router';
import DOMPurify from 'dompurify';
import { marked } from 'marked';
import { filter, Observable, Subscription } from 'rxjs';
import {
  Interaction,
  ParsedInteraction,
  ReactionType,
} from '../../domain/chat-detail.dto';
import { ChatService } from '../../services';
import { toSignal } from '@angular/core/rxjs-interop';
import { ChatComponent } from '../chat/chat.component';
import { AppToastService } from '../../services/app-toast.service';

const renderer = new marked.Renderer();
renderer.html = () => '';

marked.setOptions({
  breaks: true,
  gfm: true,
  renderer,
});

@Component({
  selector: 'app-qna',
  standalone: true,
  imports: [FormsModule, ReactiveFormsModule, ChatComponent],
  templateUrl: './qna.component.html',
  styleUrl: './qna.component.scss',
})
export class QnaComponent implements OnInit, OnDestroy {
  // Injects
  private readonly activatedRoute = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly service = inject(ChatService);
  private readonly sanitizer = inject(DomSanitizer);
  private readonly toastService = inject(AppToastService);
  // Component state
  private paramSuscripion = new Subscription();
  chatId: string | null = null;
  promptSignal = signal('');
  messages = signal<Map<string, ParsedInteraction>>(new Map());
  isNewChat = signal<boolean>(false);
  contentLoaded = signal<boolean>(false);
  promptValid = computed<boolean>(() => {
    return this.promptSignal().trim() === '' ? false : true;
  });
  responsePending = signal<boolean>(false);
  allowSubmit = computed(() => {
    if (
      this.promptValid() &&
      !this.responsePending() &&
      (this.contentLoaded() || this.isNewChat())
    )
      return true;
    else return false;
  });

  // Component methods

  private async loadChatData(): Promise<void> {
    if (!this.chatId) return;
    const response = await this.service.getChatDetail(this.chatId);
    const messages = [...response.data.thread];
    const parsedMessagePromises: Promise<ParsedInteraction>[] = messages.map(
      async (interaction) => {
        const htmlContent = await marked.parse(interaction.content);
        const sanitizedHtml = this.sanitizer.bypassSecurityTrustHtml(
          DOMPurify.sanitize(htmlContent),
        );
        return { ...interaction, htmlContent: sanitizedHtml };
      },
    );
    const parsedMessages = await Promise.all(parsedMessagePromises);
    this.messages.set(new Map(parsedMessages.map((m) => [m.id!, m])));
    this.contentLoaded.set(true);
  }

  handlePromptSend = async () => {
    if (
      !this.chatId ||
      this.promptSignal().trim() === '' ||
      !this.allowSubmit()
    )
      return;
    this.responsePending.set(true);
    let latestPrompt = this.promptSignal();
    this.promptSignal.set('');
    if (this.isNewChat()) {
      const response = await this.service.createChat();
      this.chatId = response.data.id;
      this.service.addChatSummaryToStart(response.data);
      const navigation_complete = await this.router.navigate([
        'home',
        'chat',
        this.chatId,
      ]);
      if (!navigation_complete) return;
    }
    (
      this.service
        .requestQnAInteracion(this.chatId, latestPrompt)
        .pipe(
          filter((value) => value !== 'COMPLETE'),
        ) as Observable<Interaction>
    ).subscribe({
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
        if (data.type === 'tool' && data.name === 'title') {
          this.service.updateChatTitleInUI(this.chatId!, data.content);
        }
        this.service.moveChatSummaryToStart(this.chatId!);
      },
      error: () => {
        this.toastService.show(
          'Hubo un error inesperado en la interacción',
          '',
        );
      },
      complete: () => {
        this.responsePending.set(false);
      },
    });
  };

  handleReaction = async (
    chatId: string,
    messageId: string,
    reaction: ReactionType,
  ) => {
    return await this.service.updateMessageReaction(
      chatId,
      messageId,
      reaction,
    );
  };

  handleComment = async (
    chatId: string,
    messageId: string,
    comment: string,
  ) => {
    return await this.service.updateMessageComment(chatId, messageId, comment);
  };

  // Lifecycle methods
  constructor() {}

  ngOnInit(): void {
    this.paramSuscripion = this.activatedRoute.paramMap.subscribe({
      next: (params) => {
        console.debug('---Change---');
        this.contentLoaded.set(false);
        const previousChatId = this.chatId;
        this.chatId = params.get('chatId');
        const isNew = this.chatId === 'new';
        const wasNew = this.isNewChat();
        // Four cases
        // From an existing chat to another. isNewChat is false, isNew is false
        //  and chat data should be loaded
        if (!wasNew && !isNew) {
          this.messages.set(new Map());
          this.loadChatData();
        }
        // From an existing chat to a new chat. Usually because such chat was deleted.
        else if (!wasNew && isNew) {
          this.messages.set(new Map());
          this.isNewChat.set(true);
        }
        // From a new chat to an existing chat. The chat was new. Now it isn't.
        //  The id has changed.
        else if (wasNew && !isNew && previousChatId !== this.chatId) {
          this.messages.set(new Map());
          this.loadChatData();
          this.isNewChat.set(false);
        }
        // From a new chat to a blank chat. The chat was new. Now it isn't.
        //  The id hasn't changed
        else if (wasNew && !isNew && previousChatId === this.chatId) {
          this.isNewChat.set(false);
          this.contentLoaded.set(true);
        }
      },
    });
  }

  ngOnDestroy(): void {
    this.paramSuscripion.unsubscribe();
  }
}
