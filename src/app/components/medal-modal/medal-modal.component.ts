import { Component, inject, Input } from '@angular/core';
import { NgbActiveModal } from '@ng-bootstrap/ng-bootstrap';
import MedalDto from '../../domain/medal.dto';

@Component({
  selector: 'app-medal-modal',
  standalone: true,
  imports: [],
  templateUrl: './medal-modal.component.html',
  styleUrl: './medal-modal.component.scss',
})
export class MedalModalComponent {
  readonly activeModal = inject(NgbActiveModal);

  @Input() medal!: MedalDto;
}
