import { Component, signal } from '@angular/core';
import { MatStepperModule } from '@angular/material/stepper';

@Component({
  selector: 'app-game',
  standalone: true,
  imports: [MatStepperModule],
  templateUrl: './game.component.html',
  styleUrl: './game.component.scss',
})
export class GameComponent {
  chapterNames = signal<string[]>(['ch1', 'ch1', 'ch1', 'ch1']);
}
