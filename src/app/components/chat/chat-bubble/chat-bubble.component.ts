import { Component, computed, input } from '@angular/core';
import { ApiLlmResponse } from '../../../services/chat.service';

@Component({
  selector: 'app-chat-bubble',
  standalone: true,
  imports: [],
  templateUrl: './chat-bubble.component.html',
  styleUrl: './chat-bubble.component.scss',
})
export class ChatBubbleComponent {
  message = input<ApiLlmResponse>();
  bubbleClass = computed(() => [
    'chat-bubble',
    this.message()?.type === 'ai' ? 'ai-message' : 'human-message',
  ]);
}
