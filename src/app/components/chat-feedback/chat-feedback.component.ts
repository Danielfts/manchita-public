import { Component, computed, input, signal } from '@angular/core';
import { Interaction, ReactionType } from '../../domain/chat-detail.dto';
import { ApiResponse } from '../../domain';
import { NgbPopoverModule } from '@ng-bootstrap/ng-bootstrap';

@Component({
  selector: 'app-chat-feedback',
  standalone: true,
  imports: [NgbPopoverModule],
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
  optimisticReactionValue = signal<ReactionType | null>(null);
  thumbsUpClasses = computed(() => {
    const interaction = this.interaction();
    let reaction = interaction?.reaction || null;
    const optimisticValue = this.optimisticReactionValue();
    if (optimisticValue) {
      reaction = optimisticValue;
    }
    return {
      'bi-hand-thumbs-up': reaction !== ReactionType.LIKE,
      'bi-hand-thumbs-up-fill': reaction === ReactionType.LIKE,
    };
  });

  thumbsDownClasses = computed(() => {
    const interaction = this.interaction();
    let reaction = interaction?.reaction || null;
    const optimisticValue = this.optimisticReactionValue();
    if (optimisticValue) {
      reaction = optimisticValue;
    }
    return {
      'bi-hand-thumbs-down': reaction !== ReactionType.DISLIKE,
      'bi-hand-thumbs-down-fill': reaction === ReactionType.DISLIKE,
    };
  });

  handleReactionButtonPress(reactionType: ReactionType) {
    this.optimisticReactionValue.set(reactionType);
    this.handleReaction()!(
      this.chatId()!,
      this.interaction()?.id!,
      reactionType
    );
  }
}
