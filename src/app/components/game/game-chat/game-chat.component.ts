import { Component, input } from '@angular/core';
import { ChatComponent } from '../../chat/chat.component';
import Chapter from '../../../domain/chapter.dto';
import { TitleCasePipe } from '@angular/common';

@Component({
  selector: 'app-game-chat',
  standalone: true,
  imports: [ChatComponent, TitleCasePipe],
  templateUrl: './game-chat.component.html',
  styleUrl: './game-chat.component.scss',
})
export class GameChatComponent {
  chapter = input.required<Chapter>();
  chatId = null;
  messages = new Map();
  allowSubmit = false;
  handleReaction = () => {};
  handleComment = () => {};
  handlePromptSend = () => {};
}
