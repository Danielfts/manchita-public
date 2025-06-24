import {
  Component,
  computed,
  inject,
  OnDestroy,
  OnInit,
  signal,
} from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { Subscription } from 'rxjs';
import { ChatService } from '../../services';
import { FormControl, FormsModule, ReactiveFormsModule } from '@angular/forms';
import { ChatBubbleComponent } from './chat-bubble/chat-bubble.component';
import { Interaction } from '../../domain/chat-detail.dto';

@Component({
  selector: 'app-chat',
  standalone: true,
  imports: [FormsModule, ChatBubbleComponent, ReactiveFormsModule],
  templateUrl: './chat.component.html',
  styleUrl: './chat.component.scss',
})
export class ChatComponent implements OnInit, OnDestroy {
  // Injects
  private readonly activatedRoute = inject(ActivatedRoute);
  private readonly service = inject(ChatService);
  // Component state
  private paramSuscripion = new Subscription();
  chatId: string | null = null;
  prompt = new FormControl<string>('', { nonNullable: true });
  messages = signal<Interaction[]>([]);
  contentLoaded = signal<boolean>(false);
  promptValid = signal<boolean>(false);
  responsePending = signal<boolean>(false);
  allowSubmit = computed(() => {
    if (this.promptValid() && !this.responsePending() && this.contentLoaded())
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

  handlePromptSend() {
    if (!this.chatId || this.prompt.value.trim() === '' || !this.allowSubmit())
      return;
    this.responsePending.set(true);
    let latestPrompt = this.prompt.value;
    this.prompt.setValue('');
    this.service.requestLlmInteracion(this.chatId, latestPrompt).subscribe({
      next: (data) => {
        this.messages.update((current) => {
          current.push(data);
          return current;
        });
      },
      complete: () => {
        this.responsePending.set(false);
      },
    });
  }

  // Lifecycle methods
  constructor() {
    this.prompt.valueChanges.subscribe((value) => {
      if (value.trim() === '') this.promptValid.set(false);
      else this.promptValid.set(true);
    });
  }

  ngOnInit(): void {
    const routeSnapshot = this.activatedRoute.snapshot;
    console.debug(routeSnapshot.url);
    this.paramSuscripion = this.activatedRoute.paramMap.subscribe({
      next: (params) => {
        console.debug(params);
        this.contentLoaded.set(false);
        this.chatId = params.get('chatId');
        if (this.chatId) {
          this.loadChatData();
        }
      },
    });
  }

  ngOnDestroy(): void {
    this.paramSuscripion.unsubscribe();
  }
}
