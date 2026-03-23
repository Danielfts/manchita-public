import { Component, inject } from '@angular/core';
import { NgbActiveModal } from '@ng-bootstrap/ng-bootstrap';

@Component({
  selector: 'app-disclaimer',
  standalone: true,
  imports: [],
  templateUrl: './disclaimer.component.html',
  styleUrl: './disclaimer.component.scss',
})
export class DisclaimerComponent {
  activeModal = inject(NgbActiveModal);

  closeAndDontShow() {
    localStorage.setItem('dont-show-modal', 'true');
    this.activeModal.close();
  }
}
