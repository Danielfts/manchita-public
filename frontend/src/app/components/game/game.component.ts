import { Component, inject, OnDestroy, OnInit } from '@angular/core';
import { MatIcon } from '@angular/material/icon';
import { MatStepperModule } from '@angular/material/stepper';
import { STEPPER_GLOBAL_OPTIONS } from '@angular/cdk/stepper';
import { GameChatComponent } from './game-chat/game-chat.component';

import { TitleCasePipe } from '@angular/common';
import { filter, firstValueFrom, Subject } from 'rxjs';
import { GameService } from '../../services/game.service';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import GameSaveDTO, { GameChatDto } from '../../domain/game-save.dto';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import Chapter from '../../domain/chapter.dto';
import MedalDto from '../../domain/medal.dto';
import { AuthService } from '../../services/auth.service';
import { MedalModalService } from '../../services/medal-modal.service';
import { MatButtonModule } from '@angular/material/button';

@Component({
  selector: 'app-game',
  standalone: true,
  imports: [
    MatStepperModule,
    MatIcon,
    MatProgressSpinnerModule,
    GameChatComponent,
    TitleCasePipe,
    RouterLink,
    MatButtonModule,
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
  private readonly authService = inject(AuthService);
  private readonly medalModalService = inject(MedalModalService);

  private readonly destroy$ = new Subject<void>();

  selectedStoryId: string | null = null;
  story2Unlocked: boolean = false;

  games: GameSaveDTO[] = [];
  selectedGame: GameSaveDTO | null = null;

  chapters: Chapter[] = [];
  selectedChapter: Chapter | null = null;

  gameChapterChats: GameChatDto[] = [];
  selectedChatId: string | null = null;
  selectedChat: GameChatDto | null = null;

  stepperIndex: number | null = null;

  async onIndexChange(selectedIndex: number) {
    console.debug('Index changed to ', selectedIndex);
    if (this.selectedGame === null || this.chapters.length === 0) {
      return;
    }
    this.stepperIndex = selectedIndex;
    this.selectedChapter = this.chapters.at(selectedIndex) ?? null;
    this.gameChapterChats = this.selectedGame!.chats.filter(
      (i) => i.chapterId === this.selectedChapter!.id,
    );
    const selectedChat = this.latestChat(this.gameChapterChats);
    this.selectedChatId = selectedChat?.id ?? null;
    if (this.selectedChatId !== null && this.selectedChapter) {
      await this._getChat(
        this.selectedGame.id,
        this.selectedChapter.id,
        this.selectedChatId,
      );
      this.navigateToChapterChat(this.selectedChapter.id, this.selectedChatId);
    }
  }

  /**
   * Most recently created chat in a chapter, or null when there are none.
   *
   * An unseeded `reduce` throws on an empty array, which is reachable whenever a
   * chapter has no attempts yet.
   */
  private latestChat(chats: GameChatDto[]): GameChatDto | null {
    if (chats.length === 0) return null;
    return chats.reduce((latest, current) =>
      new Date(current.createdAt) > new Date(latest.createdAt)
        ? current
        : latest,
    );
  }

  createChatInChapter = async () => {
    const chat = this.selectedChat;
    if (chat === null) return;
    const gameId = chat.gameId;
    const chapterId = chat.chapterId;
    console.debug('Creating new chat');
    const result = (
      await this.gameService.createChatInChapter(gameId, chapterId)
    ).data;
    this.selectedGame!.chats.push(result);
    this.gameChapterChats.push(result);
    this.selectedChatId = result.id;
    this.selectedChat = result;
    this.navigateToChapterChat(chapterId, result.id);
    console.debug(result);
  };

  onChapterCompleted = async () => {
    const gameId = this.selectedGame?.id;
    if (!gameId) return;
    const wasStory2Complete = this.selectedGame?.completedStory2At != null;
    const currentProfileValue = this.authService.profile();
    const [, updatedProfileResponse] = await Promise.all([
      this._getGame(gameId),
      this.authService.requestProfile(),
    ]);
    if (currentProfileValue && updatedProfileResponse) {
      const updatedProfile = updatedProfileResponse.data;
      const pointsGained = Math.max(
        0,
        updatedProfile.points - currentProfileValue.points,
      );
      const newMedals = updatedProfile.medals.filter(
        (m) => !currentProfileValue.medals.some((old) => old.name === m.name),
      );

      // Always show the modal to congratulate on chapter completion
      if (newMedals.length > 0) {
        for (const medal of newMedals) {
          const accepted = await this.waitForChapterCompletionModal({
            medal,
            pointsGained,
          });
          if (!accepted) return;
        }
      } else {
        // Show modal even with 0 points - to congratulate on chapter completion
        const accepted = await this.waitForChapterCompletionModal({
          pointsGained,
        });
        if (!accepted) return;
      }

      // Finishing chapter 20 stamps completedStory2At server-side. Reacting to
      // that transition, rather than to a hardcoded chapter index, keeps the
      // story boundary in one place.
      const justFinishedStory2 =
        !wasStory2Complete && this.selectedGame?.completedStory2At != null;
      if (justFinishedStory2) {
        await this.waitForChapterCompletionModal({ storyComplete: true });
        return;
      }

      await this.goToNextChapterIfAvailable();
    }
  };

  navigateToChat = async (chatId: string) => {
    console.debug('Clicked chat id: ' + chatId);
    const chaperChats = this.gameChapterChats;
    const gameId = this.selectedGame?.id;
    const chapterId = this.selectedChapter?.id;
    if (
      chaperChats.length === 0 ||
      gameId === undefined ||
      chapterId === undefined
    )
      return;
    const upToDateChat = await this.gameService.getChatInChapter(
      gameId,
      chapterId,
      chatId,
    );
    this.selectedChatId = chatId;
    this.selectedChat = upToDateChat;
    this.navigateToChapterChat(chapterId, chatId);
  };

  /**
   * Index of the first chapter of the story currently on screen.
   *
   * `chapters` is already filtered to one story and ordered by index, so this
   * is 1 for Manchita Guía and 11 for Manchita Explora. Deriving it beats
   * hardcoding either number: the story boundary already lives in the chapter
   * seed and in `unlockStory2`, and a fourth copy would be one too many.
   */
  get firstChapterIndex(): number | null {
    return this.chapters.at(0)?.index ?? null;
  }

  getStepperLabel(item: Chapter) {
    const index = item.index;
    if (index === this.firstChapterIndex) return item.shortTitle;
    // The previous chapter may be absent from `chapters` when it belongs to the
    // other story, so it is guarded rather than asserted.
    const previousChapter = this.chapters.find((ch) => ch.index === index - 1);
    if (!previousChapter) return item.shortTitle;
    const isCompleted = this.selectedGame?.completedChapters.some(
      (completed) => completed.chapterId === previousChapter.id,
    );
    return isCompleted ? item.shortTitle : '?';
  }

  getStepIsCompleted(item: Chapter) {
    const isCompleted = this.selectedGame?.completedChapters.some(
      (completed) => completed.chapterId === item.id,
    );
    return isCompleted;
  }

  private async waitForChapterCompletionModal(options: {
    pointsGained?: number;
    medal?: MedalDto;
    storyComplete?: boolean;
  }) {
    const modalRef = this.medalModalService.show(options);
    try {
      const result = await modalRef.result;
      return result === 'accept';
    } catch {
      return false;
    }
  }

  private getNextChapterIndex() {
    if (this.stepperIndex === null) return null;
    const nextIndex = this.stepperIndex + 1;
    if (nextIndex < 0 || nextIndex >= this.chapters.length) return null;
    return nextIndex;
  }

  private async goToNextChapterIfAvailable() {
    const nextChapterIndex = this.getNextChapterIndex();
    if (nextChapterIndex === null) return;
    await this.onIndexChange(nextChapterIndex);
  }

  private getInitialChapterIndex() {
    if (!this.selectedGame || this.chapters.length === 0) {
      return 0;
    }

    const completedChapterIds = new Set(
      this.selectedGame.completedChapters.map((item) => item.chapterId),
    );
    const completedChapters = this.chapters.filter((chapter) =>
      completedChapterIds.has(chapter.id),
    );

    if (completedChapters.length === 0) {
      return 0;
    }

    let latestCompletedChapter = completedChapters[0];
    for (const chapter of completedChapters) {
      if (chapter.index > latestCompletedChapter.index) {
        latestCompletedChapter = chapter;
      }
    }

    const nextChapter = this.chapters.find(
      (chapter) => chapter.index === latestCompletedChapter.index + 1,
    );

    const targetChapterId = nextChapter?.id ?? latestCompletedChapter.id;
    const targetChapterIndex = this.chapters.findIndex(
      (chapter) => chapter.id === targetChapterId,
    );

    return targetChapterIndex >= 0 ? targetChapterIndex : 0;
  }

  private initializeChapterAndChat(selectedIndex: number) {
    if (!this.selectedGame || this.chapters.length === 0) {
      this.stepperIndex = null;
      this.selectedChapter = null;
      this.gameChapterChats = [];
      this.selectedChatId = null;
      return;
    }

    const safeIndex =
      selectedIndex >= 0 && selectedIndex < this.chapters.length
        ? selectedIndex
        : 0;

    this.stepperIndex = safeIndex;
    this.selectedChapter = this.chapters.at(safeIndex) ?? null;

    if (!this.selectedChapter) {
      this.gameChapterChats = [];
      this.selectedChatId = null;
      return;
    }

    this.gameChapterChats = this.selectedGame.chats.filter(
      (item) => item.chapterId === this.selectedChapter!.id,
    );

    const selectedChat = this.latestChat(this.gameChapterChats);

    this.selectedChatId = selectedChat?.id ?? null;
    if (this.selectedChatId !== null) {
      this.navigateToChapterChat(this.selectedChapter.id, this.selectedChatId);
    }
  }

  private navigateToChapterChat(chapterId: string, chatId: string) {
    const gameId = this.selectedGame?.id;
    if (!gameId) return;
    const storyId = this.selectedStoryId;
    this.router.navigate([
      'story',
      storyId,
      'game',
      gameId,
      'chapter',
      chapterId,
      'chat',
      chatId,
    ]);
  }

  private _getRouteParams() {
    const currentParamMap = this.activatedRoute.snapshot.paramMap;
    const parentParamMap = this.activatedRoute.snapshot.parent?.paramMap;
    console.debug(currentParamMap);
    const gameId = currentParamMap.get('gameId');
    const chapterId = currentParamMap.get('chapterId');
    const chatId = currentParamMap.get('chatId');
    const storyId = parentParamMap!.get('storyId');
    return { gameId, chapterId, chatId, storyId };
  }

  private async _getChapters(storyId: number) {
    const allChapters = await firstValueFrom(
      this.gameService.getChapters().pipe(filter((i) => i.length > 0)),
    );
    
    // Filter chapters by story ID, keeping the API's index ordering.
    this.chapters = allChapters.filter((item) => item.story === storyId);

    console.debug(storyId);
    console.debug(this.chapters);
  }

  private async _getGame(gameId: string) {
    // TODO Improve reactivity and caching
    // this.games = await firstValueFrom(
    //   this.gameService.getGames(true).pipe(filter((i) => i.length > 0)),
    // );
    this.games = (await this.gameService.requestGames()).data;
    this.selectedGame = this.games.find((i) => i.id === gameId) ?? null;
    console.debug(this.selectedGame);
  }

  private async _getChat(gameId: string, chapterId: string, chatId: string) {
    this.selectedChat = await this.gameService.getChatInChapter(
      gameId,
      chapterId,
      chatId,
    );
  }

  async ngOnInit(): Promise<void> {
    console.debug('Initializing game component');
    // Get network data
    const { storyId, gameId, chapterId, chatId } = this._getRouteParams();
    this.selectedStoryId = storyId;
    const storyIdInt = parseInt(storyId ?? '1');
    const gamePromise = this._getGame(gameId!);
    const chapterPromise = this._getChapters(storyIdInt);
    await Promise.all([chapterPromise, gamePromise]);
    // Resolved only once the game has actually loaded. Computing it inside
    // _getChapters raced _getGame, so an unlocked Story 2 showed the lock
    // screen. `!= null` is deliberate: the DTO field is `string | null |
    // undefined`, and `!== null` would let `undefined` read as unlocked.
    this.story2Unlocked =
      storyIdInt !== 2 || this.selectedGame?.unlockedStory2At != null;
    if (chapterId === null && chatId === null) {
      this.initializeChapterAndChat(this.getInitialChapterIndex());
    } else {
      this.selectedChapter = this.chapters.find((i) => i.id === chapterId)!;
      this.gameChapterChats = this.selectedGame!.chats.filter(
        (i) => i.chapterId === chapterId,
      );
      this.selectedChatId = chatId;
      this.stepperIndex = this.chapters.findIndex((i) => i.id === chapterId);
      this._getChat(gameId!, chapterId!, chatId!);
    }
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }
}
