import { Component, computed, input } from '@angular/core';
import { ParsedInteraction } from '../../../domain/chat-detail.dto';

@Component({
  selector: 'app-chat-bubble',
  standalone: true,
  imports: [],
  templateUrl: './chat-bubble.component.html',
  styleUrl: './chat-bubble.component.scss',
})
export class ChatBubbleComponent {
  message = input<ParsedInteraction>();
  bubbleClass = computed(() => {
    let bubbleClass = '';
    switch (this.message()?.type) {
      case 'human':
        bubbleClass = 'human-message';
        break;
      case 'ai':
        bubbleClass = 'ai-message';
        break;
      case 'ai-chunk':
        bubbleClass = 'ai-message';
        break;
      case 'tool':
        bubbleClass = 'tool-message';
        break;
      case 'title':
        bubbleClass = 'title-message';
        break;

      default:
        break;
    }
    return ['chat-bubble', bubbleClass];
  });
}
