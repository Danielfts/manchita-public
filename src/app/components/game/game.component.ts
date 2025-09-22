import { Component, inject } from '@angular/core';
import { MatIcon } from '@angular/material/icon';
import { MatStepperModule } from '@angular/material/stepper';
import {
  STEPPER_GLOBAL_OPTIONS,
  StepperSelectionEvent,
} from '@angular/cdk/stepper';
import { GameChatComponent } from './game-chat/game-chat.component';

import { AsyncPipe, TitleCasePipe } from '@angular/common';
import {
  BehaviorSubject,
  combineLatest,
  filter,
  map,
  Observable,
  tap,
} from 'rxjs';
import { GameService } from '../../services/game.service';
import { ActivatedRoute } from '@angular/router';
import { GameChatDto } from '../../domain/game-save.dto';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';

@Component({
  selector: 'app-game',
  standalone: true,
  imports: [
    MatStepperModule,
    MatIcon,
    MatProgressSpinnerModule,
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
  private readonly activatedRoute = inject(ActivatedRoute);
  private readonly gameService = inject(GameService);
  games$ = this.gameService.getGames();
  chapters$ = this.gameService.getChapters();
  selectedIndex$ = new BehaviorSubject<number>(0);
  selectedChapter$ = combineLatest([this.selectedIndex$, this.chapters$]).pipe(
    map(([i, c]) => c[i] ?? null)
  );
  private readonly paramMap = this.activatedRoute.paramMap;

  routeGameId$ = this.paramMap.pipe(
    map((value) => value.get('gameId')),
    filter((value) => value !== null)
  );
  routeChapterId$ = this.paramMap.pipe(map((value) => value.get('chapterId')));

  routeChatId$ = this.paramMap.pipe(map((value) => value.get('chatId')));

  selectedChat$: Observable<GameChatDto | null> = combineLatest([
    this.games$,
    this.routeGameId$,
    this.selectedChapter$,
  ]).pipe(
    tap(() => console.debug('Updating selected chat')),
    map((data) => {
      const [games, gameId, chapter] = data;
      const game = games.find((v) => v.id === gameId);
      const chat = game?.chats.find((v) => v.chapterId === chapter.id);
      if (!chat) return null;
      console.debug('---Selected Chat---');
      console.debug(data);
      console.debug(game);
      console.debug(chat);
      return chat;
    })
  );

  onIndexChange(event: StepperSelectionEvent) {
    this.selectedIndex$.next(event.selectedIndex);
  }
}
