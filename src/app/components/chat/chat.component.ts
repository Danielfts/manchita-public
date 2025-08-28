import { Component, input, signal } from '@angular/core';
import { FormControl, FormsModule, ReactiveFormsModule } from '@angular/forms';
import { marked } from 'marked';
import { ParsedInteraction, ReactionType } from '../../domain/chat-detail.dto';
import { ChatFeedbackComponent } from '../chat-feedback/chat-feedback.component';
import { ChatBubbleComponent } from './chat-bubble/chat-bubble.component';
import { ToolBubbleComponent } from './tool-bubble/tool-bubble.component';
import { ApiResponse } from '../../domain';

@Component({
  selector: 'app-chat',
  standalone: true,
  imports: [
    FormsModule,
    ChatBubbleComponent,
    ReactiveFormsModule,
    ToolBubbleComponent,
    ChatFeedbackComponent,
  ],
  templateUrl: './chat.component.html',
  styleUrl: './chat.component.scss',
})
export class ChatComponent {
  chatId = input.required<string | null>();
  messages = input.required<Map<string, ParsedInteraction>>();
  allowSubmit = input.required<boolean>();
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
  prompt = new FormControl<string>('', { nonNullable: true });
  handlePromptSend = input.required<() => Promise<void>>();
}
