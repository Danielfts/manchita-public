import { Component, inject } from '@angular/core';
import { GameService } from '../../services/game.service';
import { AppToastService } from '../../services/app-toast.service';
import { ActivatedRoute, Router } from '@angular/router';
import { filter, map } from 'rxjs';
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
  private readonly activatedRoute = inject(ActivatedRoute);

  storyId = this.activatedRoute.snapshot.parent?.paramMap.get('storyId') ?? '1';
  storyIdInt = parseInt(this.storyId);

  gamesAvailable$ = this.gameService
    .getGames()
    .pipe(
      map(
        (data) => {
          // For Story 1, show if any games exist; for Story 2, show if any games have Story 2 unlocked
          if (this.storyIdInt === 2) {
            return data.filter((item) => item.unlockedStory2At !== null).length > 0;
          }
          return data.length > 0;
        },
      ),
    );

  createNewGame = async () => {
    const { data } = await this.gameService.createGame(undefined);
    this.toastService.show('Juego creado exitosamente', '');
    this.router.navigate(['story', this.storyIdInt, 'game', data.id]);
  };
}
