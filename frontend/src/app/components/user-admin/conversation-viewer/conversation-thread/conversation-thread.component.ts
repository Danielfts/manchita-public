import { Component, computed, inject, input } from '@angular/core';
import { DomSanitizer } from '@angular/platform-browser';
import DOMPurify from 'dompurify';
import { Marked } from 'marked';
import {
  Interaction,
  ParsedInteraction,
  ReactionType,
} from '../../../../domain/chat-detail.dto';
import {
  ChatBubbleComponent,
  ChatMode,
} from '../../../chat/chat-bubble/chat-bubble.component';
import { ToolBubbleComponent } from '../../../chat/tool-bubble/tool-bubble.component';

/**
 * The student-facing chats' Markdown settings (line breaks, GFM, raw HTML
 * dropped), on a private instance so this component does not depend on — or
 * change — the global `marked` options those chats set.
 */
const markdown = new Marked({
  breaks: true,
  gfm: true,
  renderer: { html: () => '' },
});

/**
 * What `ChatComponent` shows of a thread: messages with content, and the
 * sources button of a retrieval. Titles and empty prompts stay hidden.
 */
function isShown(interaction: Interaction): boolean {
  switch (interaction.type) {
    case 'human':
    case 'ai':
      return !!interaction.content?.trim();
    case 'tool':
      return interaction.name === 'retrieve';
    default:
      return false;
  }
}

/**
 * A read-only rendering of a stored conversation, using the same bubbles the
 * student saw, for ROOT/ADMIN reading someone else's conversation.
 */
@Component({
  selector: 'app-conversation-thread',
  standalone: true,
  imports: [ChatBubbleComponent, ToolBubbleComponent],
  templateUrl: './conversation-thread.component.html',
  styleUrl: './conversation-thread.component.scss',
})
export class ConversationThreadComponent {
  private readonly sanitizer = inject(DomSanitizer);

  thread = input.required<Interaction[]>();
  mode = input<ChatMode>('chat');
  /** Shows the reactions and comments the student left (QnA only). */
  showFeedback = input(false);

  readonly ReactionType = ReactionType;

  items = computed<ParsedInteraction[]>(() =>
    this.thread()
      .filter(isShown)
      .map((interaction) => ({
        ...interaction,
        htmlContent: this.sanitizer.bypassSecurityTrustHtml(
          DOMPurify.sanitize(
            markdown.parse(interaction.content ?? '', { async: false }),
          ),
        ),
      })),
  );
}
