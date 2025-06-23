import { Component, inject, OnDestroy, OnInit, signal } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { Subscription } from 'rxjs';
import { ChatService } from '../../services';
import { FormsModule } from '@angular/forms';
import { ApiLlmResponse } from '../../services/chat.service';
import { ChatBubbleComponent } from './chat-bubble/chat-bubble.component';

@Component({
  selector: 'app-chat',
  standalone: true,
  imports: [FormsModule, ChatBubbleComponent],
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
  prompt: string = '';
  latestHumanMessage = '';
  latestResponse: string = '';
  messages = signal<ApiLlmResponse[]>([]);

  // Component methods

  private async loadChatData(): Promise<void> {
    if (!this.chatId) return;
    const response = await this.service.getChatDetail(this.chatId);
    console.debug(response);
  }

  handlePromptSend() {
    if (!this.chatId) return;
    this.latestResponse = '';
    this.latestHumanMessage = '';
    this.service
      .requestLlmInteracion(this.chatId, this.prompt)
      .subscribe((data) => {
        if (this.prompt) this.prompt = '';
        this.messages.update((current) => {
          current.push(data);
          return current;
        });
        if (data.type === 'ai') {
          this.latestResponse += data.content;
        } else if (data.type === 'human') {
          this.latestHumanMessage += data.content;
        }
      });
  }

  // Inherited methods
  ngOnInit(): void {
    const routeSnapshot = this.activatedRoute.snapshot;
    console.debug(routeSnapshot.url);
    this.paramSuscripion = this.activatedRoute.paramMap.subscribe({
      next: (params) => {
        console.debug(params);
        this.chatId = params.get('chatId');
        this.loadChatData();
      },
    });
  }

  ngOnDestroy(): void {
    this.paramSuscripion.unsubscribe();
  }
}
