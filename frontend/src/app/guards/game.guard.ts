import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { GameService } from '../services/game.service';
import { firstValueFrom } from 'rxjs';

export const gameGuard: CanActivateFn = async (route, state) => {
  const gameService = inject(GameService);
  const router = inject(Router);
  const games = await firstValueFrom(gameService.getGames());
  const storyId = route.paramMap.get('storyId');
  
  if (games.length === 0) {
    return router.createUrlTree(['/', 'story', storyId, 'game', 'new']);
  }

  const parseDate = (date: Date | string | null | undefined) => {
    if (!date) return Number.NEGATIVE_INFINITY;
    const time = new Date(date).getTime();
    return Number.isNaN(time) ? Number.NEGATIVE_INFINITY : time;
  };

  const sortedGames = [...games].sort((a, b) => {
    const updatedDiff = parseDate(b.updatedAt) - parseDate(a.updatedAt);
    if (updatedDiff !== 0) return updatedDiff;

    const createdDiff = parseDate(b.createdAt) - parseDate(a.createdAt);
    if (createdDiff !== 0) return createdDiff;

    return b.id.localeCompare(a.id);
  });

  // For Story 2, prefer the most recent game that actually has it unlocked —
  // picking the newest game outright would bounce to `new` whenever that one
  // game is locked, even if an older unlocked one exists.
  // `!= null` is deliberate: the field is `string | null | undefined`.
  const target =
    storyId === '2'
      ? sortedGames.find((game) => game.unlockedStory2At != null)
      : (sortedGames[0] ?? games[0]);

  if (!target) {
    return router.createUrlTree(['/', 'story', storyId, 'game', 'new']);
  }

  return router.createUrlTree(['/', 'story', storyId, 'game', target.id]);
};
