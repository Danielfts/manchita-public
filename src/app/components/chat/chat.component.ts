import {
  Component,
  computed,
  inject,
  OnDestroy,
  OnInit,
  signal,
} from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { Subscription } from 'rxjs';
import { ChatService } from '../../services';
import { FormControl, FormsModule, ReactiveFormsModule } from '@angular/forms';
import { ChatBubbleComponent } from './chat-bubble/chat-bubble.component';
import { ParsedInteraction, ReactionType } from '../../domain/chat-detail.dto';
import { ToolBubbleComponent } from './tool-bubble/tool-bubble.component';
import { ChatFeedbackComponent } from '../chat-feedback/chat-feedback.component';
import { marked } from 'marked';
import { DomSanitizer } from '@angular/platform-browser';

marked.setOptions({
  breaks: true,
  gfm: true,
});

@Component({
  selector: 'app-chat',
  standalone: true,
  imports: [
    FormsModule,
    ChatBubbleComponent,
    ReactiveFormsModule,
    ToolBubbleComponent,
    ChatFeedbackComponent,
  ],
  templateUrl: './chat.component.html',
  styleUrl: './chat.component.scss',
})
export class ChatComponent implements OnInit, OnDestroy {
  // Injects
  private readonly activatedRoute = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly service = inject(ChatService);
  private readonly sanitizer = inject(DomSanitizer);
  // Component state
  private paramSuscripion = new Subscription();
  chatId: string | null = null;
  prompt = new FormControl<string>('', { nonNullable: true });
  messages = signal<ParsedInteraction[]>([]);
  isNewChat = signal<boolean>(false);
  contentLoaded = signal<boolean>(false);
  promptValid = signal<boolean>(false);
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
    console.debug(response);
    const messages = [...response.data.thread];
    const parsedMessagePromises: Promise<ParsedInteraction>[] = messages.map(
      async (interaction) => {
        const htmlContent = this.sanitizer.bypassSecurityTrustHtml(
          await marked.parse(interaction.content)
        );
        return { ...interaction, htmlContent };
      }
    );
    const parsedMessages = await Promise.all(parsedMessagePromises);
    this.messages.set(parsedMessages);
    this.contentLoaded.set(true);
  }

  async handlePromptSend() {
    if (!this.chatId || this.prompt.value.trim() === '' || !this.allowSubmit())
      return;
    this.responsePending.set(true);
    let latestPrompt = this.prompt.value;
    this.prompt.setValue('');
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
    this.service.requestLlmInteracion(this.chatId, latestPrompt).subscribe({
      next: async (data) => {
        const htmlContent = this.sanitizer.bypassSecurityTrustHtml(
          await marked.parse(data.content)
        );
        const parsedInteraction = { ...data, htmlContent };
        this.messages.update((current) => {
          current.push(parsedInteraction);
          return current;
        });
        if (data.type === 'title') {
          this.service.updateChatTitle(this.chatId!, data.content);
        }
        this.service.moveChatSummaryToStart(this.chatId!);
      },
      complete: () => {
        this.responsePending.set(false);
      },
    });
  }

  handleReaction = async (
    chatId: string,
    messageId: string,
    reaction: ReactionType
  ) => {
    return await this.service.updateMessageReaction(
      chatId,
      messageId,
      reaction
    );
  };

  handleComment = async (
    chatId: string,
    messageId: string,
    comment: string
  ) => {
    return await this.service.updateMessageComment(chatId, messageId, comment);
  };

  // Lifecycle methods
  constructor() {
    this.prompt.valueChanges.subscribe((value) => {
      if (value.trim() === '') this.promptValid.set(false);
      else this.promptValid.set(true);
    });
  }

  ngOnInit(): void {
    this.paramSuscripion = this.activatedRoute.paramMap.subscribe({
      next: (params) => {
        this.contentLoaded.set(false);
        const previousChatId = this.chatId;
        this.chatId = params.get('chatId');
        const isNew = this.chatId === 'new';
        const wasNew = this.isNewChat();
        // Four cases
        // From an existing chat to another. isNewChat is false, isNew is false
        //  and chat data should be loaded
        if (!wasNew && !isNew) {
          this.messages.set([]);
          this.loadChatData();
        }
        // From an existing chat to a new chat. Usually because such chat was deleted.
        else if (!wasNew && isNew) {
          this.messages.set([]);
          this.isNewChat.set(true);
        }
        // From a new chat to an existing chat. The chat was new. Now it isn't.
        //  The id has changed.
        else if (wasNew && !isNew && previousChatId !== this.chatId) {
          this.messages.set([]);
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
