import {
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  input,
  signal,
  TemplateRef,
  viewChild,
} from '@angular/core';
import { Interaction, ReactionType } from '../../domain/chat-detail.dto';
import { ApiResponse } from '../../domain';
import { NgbModal, NgbPopoverModule } from '@ng-bootstrap/ng-bootstrap';
import { FormControl, ReactiveFormsModule } from '@angular/forms';

@Component({
  selector: 'app-chat-feedback',
  standalone: true,
  imports: [NgbPopoverModule, ReactiveFormsModule],
  templateUrl: './chat-feedback.component.html',
  styleUrl: './chat-feedback.component.scss',
})
export class ChatFeedbackComponent {
  // DI
  private modalService = inject(NgbModal);

  // State
  ReactionType = ReactionType;
  interaction = input<Interaction>();
  chatId = input<string | null>();
  currentComment = computed(() => this.interaction()?.comment);
  commentControl = new FormControl('', { nonNullable: true });
  handleReaction = input.required<
    | undefined
    | ((
        chatId: string,
        messageId: string,
        reaction: ReactionType
      ) => Promise<ApiResponse<any>>)
  >();
  handleComment = input.required<
    | undefined
    | ((
        chatId: string,
        messageId: string,
        comment: string
      ) => Promise<ApiResponse<any>>)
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

  existingCommentEffect = effect(() => {
    const comment = this.currentComment();
    if (comment) this.commentControl.setValue(comment);
  });

  // Methods
  handleReactionButtonPress(reactionType: ReactionType) {
    this.optimisticReactionValue.set(reactionType);
    this.handleReaction()!(
      this.chatId()!,
      this.interaction()?.id!,
      reactionType
    ).then(() => console.log('hurray'));
  }

  openCommentsModal(content: TemplateRef<any>) {
    this.modalService
      .open(content, { centered: true })
      .result.then(() => {
        const comment = this.commentControl.value;
        console.debug(comment);
        const handler = this.handleComment();
        if (handler) handler(this.chatId()!, this.interaction()?.id!, comment);
      })
      .catch(() => {});
  }
}
