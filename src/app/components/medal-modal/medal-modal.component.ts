import { Component, inject, Input } from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { NgbActiveModal } from '@ng-bootstrap/ng-bootstrap';
import MedalDto from '../../domain/medal.dto';

@Component({
  selector: 'app-medal-modal',
  standalone: true,
  imports: [DecimalPipe],
  templateUrl: './medal-modal.component.html',
  styleUrl: './medal-modal.component.scss',
})
export class MedalModalComponent {
  readonly activeModal = inject(NgbActiveModal);

  @Input() medal?: MedalDto;
  @Input() pointsGained: number = 0;
}
