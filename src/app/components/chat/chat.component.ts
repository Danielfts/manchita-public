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
import { Interaction, ReactionType } from '../../domain/chat-detail.dto';
import { ToolBubbleComponent } from './tool-bubble/tool-bubble.component';
import { ChatFeedbackComponent } from '../chat-feedback/chat-feedback.component';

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
  // Component state
  private paramSuscripion = new Subscription();
  chatId: string | null = null;
  prompt = new FormControl<string>('', { nonNullable: true });
  messages = signal<Interaction[]>([]);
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
    this.messages.set([...response.data.thread]);
    this.contentLoaded.set(true);
  }

  async handlePromptSend() {
    if (!this.chatId || this.prompt.value.trim() === '' || !this.allowSubmit())
      return;
    this.responsePending.set(true);
    let latestPrompt = this.prompt.value;
    this.prompt.setValue('');
    if (this.isNewChat() && !this.contentLoaded()) {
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
      next: (data) => {
        this.messages.update((current) => {
          current.push(data);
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
    console.debug('initializing component');
    const routeSnapshot = this.activatedRoute.snapshot;
    console.debug(routeSnapshot.url);
    this.paramSuscripion = this.activatedRoute.paramMap.subscribe({
      next: (params) => {
        console.debug(params);
        this.contentLoaded.set(false);
        this.chatId = params.get('chatId');
        const isNew = this.chatId === 'new';
        if (!isNew) {
          if (this.isNewChat()) {
            this.contentLoaded.set(true);
            this.isNewChat.set(false);
            console.debug('Changed to existing chat');
            return;
          }
          this.loadChatData();
        } else {
          this.messages.set([]);
          this.isNewChat.set(true);
        }
      },
    });
  }

  ngOnDestroy(): void {
    this.paramSuscripion.unsubscribe();
  }
}
