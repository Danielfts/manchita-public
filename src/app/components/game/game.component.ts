import { Component, inject, OnDestroy, OnInit, signal } from '@angular/core';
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
  distinctUntilChanged,
  filter,
  firstValueFrom,
  map,
  Observable,
  shareReplay,
  Subject,
  switchMap,
  takeUntil,
  tap,
} from 'rxjs';
import { GameService } from '../../services/game.service';
import { ActivatedRoute, Router } from '@angular/router';
import GameSaveDTO, { GameChatDto } from '../../domain/game-save.dto';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import Chapter from '../../domain/chapter.dto';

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
export class GameComponent implements OnDestroy, OnInit {
  private readonly router = inject(Router);
  private readonly activatedRoute = inject(ActivatedRoute);
  private readonly gameService = inject(GameService);

  private readonly destroy$ = new Subject<void>();

  games: GameSaveDTO[] = [];

  chapters: Chapter[] = [];

  stepperIndex: number | null = null;

  onIndexChange(selectedIndex: number) {
    console.debug('Index changed to ', selectedIndex);
    this.stepperIndex = selectedIndex;
  }

  private _getRouteParams() {
    const paramMap = this.activatedRoute.snapshot.paramMap;
    const gameId = paramMap.get('gameId');
    const chapterId = paramMap.get('chapterId');
    const chatId = paramMap.get('chatId');
    return { gameId, chapterId, chatId };
  }

  async ngOnInit(): Promise<void> {
    const { gameId, chapterId, chatId } = this._getRouteParams();
    if (chapterId === null && chatId === null) {
      this.stepperIndex = 0;
    } else {
    }
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }
}
