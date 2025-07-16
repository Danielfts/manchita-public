import { Component, signal } from '@angular/core';
import { MatIcon } from '@angular/material/icon';
import { MatStepperModule } from '@angular/material/stepper';
import { STEPPER_GLOBAL_OPTIONS } from '@angular/cdk/stepper';
import { GameChatComponent } from '../../game-chat/game-chat.component';

@Component({
  selector: 'app-game',
  standalone: true,
  imports: [MatStepperModule, MatIcon, GameChatComponent],
  templateUrl: './game.component.html',
  styleUrl: './game.component.scss',
  providers: [
    {
      provide: STEPPER_GLOBAL_OPTIONS,
      useValue: { displayDefaultIndicatorType: false },
    },
  ],
})
export class GameComponent {
  chapterNames = signal<string[]>(['ch1', 'ch2', 'ch3', 'ch4']);
}
