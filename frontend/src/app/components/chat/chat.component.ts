import {
  Component,
  ElementRef,
  effect,
  input,
  model,
  OnDestroy,
  OnInit,
  ViewChild,
  computed,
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
  @ViewChild('promptInput') promptInput?: ElementRef<HTMLTextAreaElement>;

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
  isGeneratingResponse = input<boolean>(false);
  handleAutoGenerate = input<undefined | (() => Promise<void>)>(undefined);
  wordCount = computed(() => {
    const text = this.promptModel().trim();
    return text === '' ? 0 : text.split(/\s+/).length;
  });
  promptChanges = this.prompt.valueChanges.subscribe((value) => {
    this.promptModel.set(value);
  });
  private promptModelEffect = effect(() => {
    const value = this.promptModel();
    if (this.prompt.value !== value) {
      this.prompt.setValue(value, { emitEvent: false });
    }
    queueMicrotask(() =>
      this.autoResizePrompt(this.promptInput?.nativeElement),
    );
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

  onPromptKeydown(event: KeyboardEvent) {
    // Keep Enter-to-send behavior while allowing Shift+Enter for a manual newline.
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      this.send();
    }
  }

  autoResizePrompt(textarea?: HTMLTextAreaElement) {
    if (!textarea) return;

    textarea.style.height = 'auto';

    const styles = getComputedStyle(textarea);
    const lineHeight = parseFloat(styles.lineHeight) || 24;
    const paddingY =
      (parseFloat(styles.paddingTop) || 0) +
      (parseFloat(styles.paddingBottom) || 0);
    const borderY =
      (parseFloat(styles.borderTopWidth) || 0) +
      (parseFloat(styles.borderBottomWidth) || 0);
    const maxHeight = lineHeight * 5 + paddingY + borderY;
    const nextHeight = Math.min(textarea.scrollHeight, maxHeight);

    textarea.style.height = `${nextHeight}px`;
    textarea.style.overflowY =
      textarea.scrollHeight > maxHeight ? 'auto' : 'hidden';
  }

  canAutoGenerate(): boolean {
    const hasMessages = this.messages().size > 0;
    const isGameOrPro = this.mode() === 'game' || this.mode() === 'pro';
    return (
      isGameOrPro &&
      hasMessages &&
      !this.isGeneratingResponse() &&
      !!this.handleAutoGenerate()
    );
  }

  autoGenerate(): void {
    const handler = this.handleAutoGenerate();
    if (handler) void handler();
  }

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
