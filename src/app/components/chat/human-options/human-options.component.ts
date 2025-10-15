import { Component, input } from '@angular/core';
import { HumanOptions, Interaction } from '../../../domain/chat-detail.dto';

@Component({
  selector: 'app-human-options',
  standalone: true,
  imports: [],
  templateUrl: './human-options.component.html',
  styleUrl: './human-options.component.scss',
})
export class HumanOptionsComponent {
  options = input.required<HumanOptions>();
}
