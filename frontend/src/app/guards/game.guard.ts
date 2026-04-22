import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { GameService } from '../services/game.service';
import { firstValueFrom } from 'rxjs';

export const gameGuard: CanActivateFn = async (route, state) => {
  const gameService = inject(GameService);
  const router = inject(Router);
  const games = await firstValueFrom(gameService.getGames());
  const storyId = route.paramMap.get('storyId');
  
  // Filter games: all games for Story 1, only games with Story 2 unlocked for Story 2
  let filteredGames = games;
  if (storyId === '2') {
    filteredGames = games.filter((item) => item.unlockedStory2At !== null);
  }
  
  if (filteredGames.length === 0) {
    return router.createUrlTree(['/', 'story', storyId, 'game', 'new']);
  }

  const parseDate = (date: Date | string | null | undefined) => {
    if (!date) return Number.NEGATIVE_INFINITY;
    const time = new Date(date).getTime();
    return Number.isNaN(time) ? Number.NEGATIVE_INFINITY : time;
  };

  const sortedGames = [...filteredGames].sort((a, b) => {
    const updatedDiff = parseDate(b.updatedAt) - parseDate(a.updatedAt);
    if (updatedDiff !== 0) return updatedDiff;

    const createdDiff = parseDate(b.createdAt) - parseDate(a.createdAt);
    if (createdDiff !== 0) return createdDiff;

    return b.id.localeCompare(a.id);
  });

  const mostRecentGame = sortedGames[0] ?? filteredGames[0];
  return router.createUrlTree([
    '/',
    'story',
    storyId,
    'game',
    mostRecentGame.id,
  ]);
};
