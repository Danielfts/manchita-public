import { Component, inject } from '@angular/core';
import { NgbModal } from '@ng-bootstrap/ng-bootstrap';
import { SourcesModalComponent } from '../sources-modal/sources-modal.component';

@Component({
  selector: 'app-tool-bubble',
  standalone: true,
  imports: [],
  templateUrl: './tool-bubble.component.html',
  styleUrl: './tool-bubble.component.scss',
})
export class ToolBubbleComponent {
  modalService = inject(NgbModal);

  open() {
    const modalRef = this.modalService.open(SourcesModalComponent);
  }
}
