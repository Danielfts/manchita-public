import { Component, computed, input } from '@angular/core';
import { Interaction } from '../../../domain/chat-detail.dto';

@Component({
  selector: 'app-chat-bubble',
  standalone: true,
  imports: [],
  templateUrl: './chat-bubble.component.html',
  styleUrl: './chat-bubble.component.scss',
})
export class ChatBubbleComponent {
  message = input<Interaction>();
  bubbleClass = computed(() => [
    'chat-bubble',
    this.message()?.type === 'ai' ? 'ai-message' : 'human-message',
  ]);
}
