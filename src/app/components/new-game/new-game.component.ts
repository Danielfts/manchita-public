import { Component, inject } from '@angular/core';
import { GameService } from '../../services/game.service';
import { AppToastService } from '../../services/app-toast.service';
import { Router } from '@angular/router';
import { map } from 'rxjs';
import { AsyncPipe } from '@angular/common';

@Component({
  selector: 'app-new-game',
  standalone: true,
  imports: [AsyncPipe],
  templateUrl: './new-game.component.html',
  styleUrl: './new-game.component.scss',
})
export class NewGameComponent {
  private readonly gameService = inject(GameService);
  private readonly toastService = inject(AppToastService);
  private readonly router = inject(Router);
  gamesAvailable$ = this.gameService
    .getGames()
    .pipe(map((data) => data.length > 0));
  createNewGame = async () => {
    const { data } = await this.gameService.createGame();
    this.toastService.show('Juego creado exitosamente', '');
    this.router.navigate(['game', data.id]);
  };
}
