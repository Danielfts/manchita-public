import {
  Component,
  effect,
  input,
  model,
  OnDestroy,
  OnInit,
} from '@angular/core';
import { FormControl, FormsModule, ReactiveFormsModule } from '@angular/forms';
import {
  HumanOptions,
  ParsedInteraction,
  ReactionType,
} from '../../domain/chat-detail.dto';
import { ChatFeedbackComponent } from '../chat-feedback/chat-feedback.component';
import {
  ChatBubbleComponent,
  ChatMode,
} from './chat-bubble/chat-bubble.component';
import { ToolBubbleComponent } from './tool-bubble/tool-bubble.component';
import { ApiResponse } from '../../domain';
import { HumanOptionsComponent } from './human-options/human-options.component';

@Component({
  selector: 'app-chat',
  standalone: true,
  imports: [
    FormsModule,
    ChatBubbleComponent,
    ReactiveFormsModule,
    ToolBubbleComponent,
    ChatFeedbackComponent,
    HumanOptionsComponent,
  ],
  templateUrl: './chat.component.html',
  styleUrl: './chat.component.scss',
})
export class ChatComponent implements OnInit, OnDestroy {
  chatId = input.required<string | null>();
  messages = input.required<Map<string, ParsedInteraction | HumanOptions>>();
  allowSubmit = input.required<boolean>();
  mode = input<ChatMode>('chat');
  handleReaction = input.required<
    | undefined
    | ((
        chatId: string,
        messageId: string,
        reaction: ReactionType,
      ) => Promise<ApiResponse<any>>)
  >();
  handleComment = input.required<
    | undefined
    | ((
        chatId: string,
        messageId: string,
        comment: string,
      ) => Promise<ApiResponse<any>>)
  >();
  promptModel = model<string>('');
  prompt = new FormControl<string>('', { nonNullable: true });
  promptChanges = this.prompt.valueChanges.subscribe((value) => {
    this.promptModel.set(value);
  });
  private promptModelEffect = effect(() => {
    const value = this.promptModel();
    if (this.prompt.value !== value) {
      this.prompt.setValue(value, { emitEvent: false });
    }
  });
  handlePromptSend = input.required<undefined | (() => Promise<void>)>();
  ngOnInit(): void {}
  ngOnDestroy(): void {
    this.promptChanges.unsubscribe();
  }

  send = () => {
    const handler = this.handlePromptSend();
    if (handler) handler();
  };

  // Type guards
  isOptionsItem(item: HumanOptions | ParsedInteraction): item is HumanOptions {
    return item instanceof HumanOptions;
  }

  isContentItem(
    item: HumanOptions | ParsedInteraction,
  ): item is ParsedInteraction {
    return !!(item as ParsedInteraction).htmlContent;
  }
}
