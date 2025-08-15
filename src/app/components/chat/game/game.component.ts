import { Component, inject } from '@angular/core';
import { MatIcon } from '@angular/material/icon';
import { MatStepperModule } from '@angular/material/stepper';
import {
  STEPPER_GLOBAL_OPTIONS,
  StepperSelectionEvent,
} from '@angular/cdk/stepper';
import { GameChatComponent } from '../../game-chat/game-chat.component';
import { GameService } from '../../../services/game.service';
import { AsyncPipe, TitleCasePipe } from '@angular/common';
import { BehaviorSubject, combineLatest, map } from 'rxjs';

@Component({
  selector: 'app-game',
  standalone: true,
  imports: [
    MatStepperModule,
    MatIcon,
    GameChatComponent,
    AsyncPipe,
    TitleCasePipe,
  ],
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
  private readonly gameService = inject(GameService);
  chapters$ = this.gameService.getChapters();
  selectedIndex$ = new BehaviorSubject<number>(0);
  selectedChapter$ = combineLatest([this.selectedIndex$, this.chapters$]).pipe(
    map(([i, c]) => c[i] ?? null)
  );

  onIndexChange(event: StepperSelectionEvent) {
    console.debug(event.selectedIndex);
    this.selectedIndex$.next(event.selectedIndex);
  }
}
