import { Component, computed, input } from '@angular/core';
import { Interaction, ReactionType } from '../../domain/chat-detail.dto';
import { ApiResponse } from '../../domain';

@Component({
  selector: 'app-chat-feedback',
  standalone: true,
  imports: [],
  templateUrl: './chat-feedback.component.html',
  styleUrl: './chat-feedback.component.scss',
})
export class ChatFeedbackComponent {
  ReactionType = ReactionType;
  interaction = input<Interaction>();
  chatId = input<string>();
  handleReaction =
    input<
      (
        chatId: string,
        messageId: string,
        reaction: ReactionType
      ) => Promise<ApiResponse<any>>
    >();
  thumbsUpClasses = computed(() => {
    const interaction = this.interaction();
    const reaction = interaction?.reaction || null;
    return {
      'bi-hand-thumbs-up': reaction !== ReactionType.LIKE,
      'bi-hand-thumbs-up-fill': reaction === ReactionType.LIKE,
    };
  });

  thumbsDownClasses = computed(() => {
    const interaction = this.interaction();
    const reaction = interaction?.reaction || null;
    return {
      'bi-hand-thumbs-down': reaction !== ReactionType.DISLIKE,
      'bi-hand-thumbs-down-fill': reaction === ReactionType.DISLIKE,
    };
  });
}
