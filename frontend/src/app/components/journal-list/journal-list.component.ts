import { Component, inject, OnInit, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { GameService } from '../../services/game.service';
import GameSaveDTO from '../../domain/game-save.dto';

@Component({
  selector: 'app-journal-list',
  standalone: true,
  imports: [RouterLink, DatePipe],
  templateUrl: './journal-list.component.html',
  styleUrl: './journal-list.component.scss',
})
export class JournalListComponent implements OnInit {
  private readonly gameService = inject(GameService);

  games = signal<GameSaveDTO[]>([]);
  loading = signal(true);

  async ngOnInit() {
    try {
      const result = await this.gameService.requestGames();
      this.games.set(result.data);
    } finally {
      this.loading.set(false);
    }
  }
}
