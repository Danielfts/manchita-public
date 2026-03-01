import { inject, Injectable } from '@angular/core';
import { NgbModal } from '@ng-bootstrap/ng-bootstrap';
import { MedalModalComponent } from '../components/medal-modal/medal-modal.component';
import MedalDto from '../domain/medal.dto';

@Injectable({
  providedIn: 'root',
})
export class MedalModalService {
  private readonly modalService = inject(NgbModal);

  /**
   * Opens a celebratory modal for a newly obtained medal.
   * @param medal The medal to display.
   * @returns The NgbModalRef result promise.
   */
  show(medal: MedalDto) {
    const modalRef = this.modalService.open(MedalModalComponent, {
      centered: true,
      backdrop: 'static',
      keyboard: false,
      windowClass: 'medal-celebration-modal',
    });
    modalRef.componentInstance.medal = medal;
    return modalRef;
  }
}
