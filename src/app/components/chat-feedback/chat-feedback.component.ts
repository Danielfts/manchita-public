import {
  Component,
  computed,
  inject,
  input,
  signal,
  TemplateRef,
} from '@angular/core';
import { Interaction, ReactionType } from '../../domain/chat-detail.dto';
import { ApiResponse } from '../../domain';
import { NgbModal, NgbPopoverModule } from '@ng-bootstrap/ng-bootstrap';
import { MatStepContent } from '@angular/material/stepper';

@Component({
  selector: 'app-chat-feedback',
  standalone: true,
  imports: [NgbPopoverModule, MatStepContent],
  templateUrl: './chat-feedback.component.html',
  styleUrl: './chat-feedback.component.scss',
})
export class ChatFeedbackComponent {
  private modalService = inject(NgbModal);
  ReactionType = ReactionType;
  interaction = input<Interaction>();
  chatId = input<string>();
  handleReaction =
    input.required<
      (
        chatId: string,
        messageId: string,
        reaction: ReactionType
      ) => Promise<ApiResponse<any>>
    >();
  handleComment =
    input.required<
      (
        chatId: string,
        messageId: string,
        comment: string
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

  openCommentsModal(content: TemplateRef<any>) {
    this.modalService
      .open(content, { centered: true })
      .result.then((result: string) => {
        console.debug(result);
        this.handleComment()(this.chatId()!, this.interaction()?.id!, result);
      })
      .catch(() => {});
  }
}
