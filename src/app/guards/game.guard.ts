import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { GameService } from '../services/game.service';
import { firstValueFrom } from 'rxjs';

export const gameGuard: CanActivateFn = async (route, state) => {
  const gameService = inject(GameService);
  const router = inject(Router);
  const games = await firstValueFrom(gameService.getGames());
  if (games.length === 0) return router.createUrlTree(['/', 'game', 'new']);
  return router.createUrlTree(['/', 'game', games[0].id]);
};
