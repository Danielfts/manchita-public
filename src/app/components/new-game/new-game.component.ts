import { Component, inject } from '@angular/core';
import { GameService } from '../../services/game.service';
import { AppToastService } from '../../services/app-toast.service';
import { Router } from '@angular/router';

@Component({
  selector: 'app-new-game',
  standalone: true,
  imports: [],
  templateUrl: './new-game.component.html',
  styleUrl: './new-game.component.scss',
})
export class NewGameComponent {
  private readonly gameService = inject(GameService);
  private readonly toastService = inject(AppToastService);
  private readonly router = inject(Router);
  createNewGame = async () => {
    const { data } = await this.gameService.createGame();
    this.toastService.show('Juego creado exitosamente', '');
    this.router.navigate(['game', data.id]);
  };
}
