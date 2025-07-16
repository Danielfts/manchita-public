import { Component } from '@angular/core';
import { ChatComponent } from '../chat/chat.component';

@Component({
  selector: 'app-game-chat',
  standalone: true,
  imports: [ChatComponent],
  templateUrl: './game-chat.component.html',
  styleUrl: './game-chat.component.scss',
})
export class GameChatComponent {}
