import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { GameService } from '../services/game.service';
import { firstValueFrom } from 'rxjs';

export const gameGuard: CanActivateFn = async (route, state) => {
  const gameService = inject(GameService);
  const router = inject(Router);
  const games = await firstValueFrom(gameService.getGames());
  const storyId = route.paramMap.get('storyId');
  const filteredGames = games.filter(
    (item) => item.story.toString() === storyId,
  );
  if (filteredGames.length === 0) {
    return router.createUrlTree(['/', 'story', storyId, 'game', 'new']);
  }
  return router.createUrlTree([
    '/',
    'story',
    storyId,
    'game',
    filteredGames[0].id,
  ]);
};
