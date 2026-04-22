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

  const mostRecentGame = sortedGames[0] ?? games[0];
  
  // For Story 2, only auto-route to game if Story 2 is unlocked
  if (storyId === '2' && mostRecentGame.unlockedStory2At === null) {
    return router.createUrlTree(['/', 'story', storyId, 'game', 'new']);
  }

  return router.createUrlTree([
    '/',
    'story',
    storyId,
    'game',
    mostRecentGame.id,
  ]);
};
