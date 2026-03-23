import { Component, inject, input, signal } from '@angular/core';
import { NgbModal } from '@ng-bootstrap/ng-bootstrap';
import { SourcesModalComponent } from '../sources-modal/sources-modal.component';
import { Interaction } from '../../../domain/chat-detail.dto';

@Component({
  selector: 'app-tool-bubble',
  standalone: true,
  imports: [],
  templateUrl: './tool-bubble.component.html',
  styleUrl: './tool-bubble.component.scss',
})
export class ToolBubbleComponent {
  modalService = inject(NgbModal);
  toolMessage = input<Interaction | null>(null);
  open() {
    const modalRef = this.modalService.open(SourcesModalComponent, {
      size: 'lg',
    });
    console.debug(this.toolMessage()?.artifact);
    modalRef.componentInstance.interaction.set(this.toolMessage());
  }
}
