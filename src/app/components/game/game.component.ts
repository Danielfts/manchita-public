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
  filter,
  firstValueFrom,
  map,
  Observable,
  Subject,
  switchMap,
  takeUntil,
  tap,
} from 'rxjs';
import { GameService } from '../../services/game.service';
import { ActivatedRoute, Router } from '@angular/router';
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
export class GameComponent implements OnDestroy, OnInit {
  private readonly router = inject(Router);
  private readonly activatedRoute = inject(ActivatedRoute);
  private readonly gameService = inject(GameService);
  private readonly paramMap = this.activatedRoute.paramMap;
  private readonly destroy$ = new Subject<void>();

  routeGameId$ = this.paramMap.pipe(
    map((value) => value.get('gameId')),
    filter((value) => value !== null)
  );
  routeChapterId$ = this.paramMap.pipe(map((value) => value.get('chapterId')));
  routeChatId$ = this.paramMap.pipe(map((value) => value.get('chatId')));

  games$ = this.gameService.getGames();
  selectedGame$ = combineLatest([this.games$, this.routeGameId$]).pipe(
    map(([games, routeGameId]) => games.find((v) => v.id === routeGameId)),
    filter((v) => v !== undefined)
  );
  chapters$ = this.gameService.getChapters();
  stepperIndex: number | null = null;
  selectedIndex$ = new BehaviorSubject<number | null>(null);
  navigateToChapter$ = combineLatest([
    this.selectedGame$,
    this.routeGameId$,
    this.selectedIndex$,
    this.chapters$,
  ]).pipe(
    tap(([game, gameId, index, chapters]) => {
      console.debug('navigating to chapter');
      if (index === null) return;
      const selectedChapter = chapters.at(index);
      if (selectedChapter === undefined) return;
      const chat = game?.chats.find((v) => v.chapterId === selectedChapter.id);
      if (chat === undefined) return;
      this.router.navigate([
        '/',
        'game',
        gameId,
        'chapter',
        selectedChapter.id,
        'chat',
        chat.id,
      ]);
    })
  );

  selectedChapter$ = combineLatest([this.chapters$, this.routeChapterId$]).pipe(
    map(([chapters, id]) => chapters.find((v) => v.id === id) ?? null)
  );

  chapterChats$: Observable<GameChatDto[] | null> = combineLatest([
    this.selectedGame$,
    this.selectedChapter$,
  ]).pipe(
    tap(() => console.debug('Updating selected chat')),
    switchMap(async ([game, chapter]) => {
      if (!chapter) return null;
      const chats = (
        await this.gameService.getChatsByChapter(game!.id, chapter.id)
      ).data;
      return chats;
    })
  );

  selectedChat$ = this.chapterChats$.pipe(map((chats) => chats?.at(0) ?? null));

  chatChapterData$ = combineLatest([
    this.routeChapterId$,
    this.routeChatId$,
    this.selectedChapter$,
    this.selectedChat$,
    this.chapterChats$,
  ]).pipe(
    map(([chapterId, chatId, chapter, chat, chapterChats]) => {
      const shouldShow = !![
        chapterId,
        chatId,
        chapter,
        chat,
        chapterChats,
      ].every(Boolean);
      return { shouldShow, chapter, chat, chapterChats };
    })
  );

  onIndexChange(selectedIndex: number) {
    console.debug('Index changed to ', selectedIndex);
    this.stepperIndex = selectedIndex;
    this.selectedIndex$.next(selectedIndex);
  }
  async ngOnInit(): Promise<void> {
    this.navigateToChapter$.pipe(takeUntil(this.destroy$)).subscribe();
    const paramMap = this.activatedRoute.snapshot.paramMap;
    const chapterId = paramMap.get('chapterId');
    const chatId = paramMap.get('chatid');
    if (chapterId === null && chatId === null) {
      this.selectedIndex$.next(0);
      this.stepperIndex = 0;
    } else {
      const chapters = await firstValueFrom(
        this.chapters$.pipe(filter((v) => v.length > 0))
      );
      let chapterIndex: number | null = chapters.findIndex(
        (v) => v.id === chapterId
      );
      chapterIndex = chapterIndex === -1 ? null : chapterIndex;
      this.selectedIndex$.next(chapterIndex);
      this.stepperIndex = chapterIndex;
    }
  }
  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
    this.selectedIndex$.complete();
  }
}
