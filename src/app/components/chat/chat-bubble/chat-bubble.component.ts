import { Component, computed, input } from '@angular/core';
import { ParsedInteraction } from '../../../domain/chat-detail.dto';

export type ChatMode = 'chat' | 'game' | 'pro';

@Component({
  selector: 'app-chat-bubble',
  standalone: true,
  imports: [],
  templateUrl: './chat-bubble.component.html',
  styleUrl: './chat-bubble.component.scss',
})
export class ChatBubbleComponent {
  message = input<ParsedInteraction>();
  mode = input<ChatMode>('chat');
  bubbleClass = computed(() => {
    let bubbleClass: string[] = [];
    const type = this.message()?.type;
    switch (type) {
      case 'human':
        bubbleClass = ['human-message'];
        break;
      case 'ai':
        bubbleClass = [`ai-message`, `ai-${this.mode()}`];
        break;
      case 'ai-chunk':
        bubbleClass = [`ai-message`, `ai-${this.mode()}`];
        break;
      case 'tool':
        bubbleClass = ['tool-message'];
        break;

      default:
        break;
    }
    return ['chat-bubble', ...bubbleClass];
  });
}
