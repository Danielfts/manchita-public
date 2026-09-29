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
   * Opens a celebratory modal for a newly obtained medal and/or points.
   * @param options.medal  The medal to display (optional).
   * @param options.pointsGained  Points earned (optional, shown when > 0).
   * @param options.storyComplete  Celebrate finishing Manchita Explora instead
   *   of a single chapter (optional).
   * @returns The NgbModalRef result promise.
   */
  show(options: {
    medal?: MedalDto;
    pointsGained?: number;
    storyComplete?: boolean;
  }) {
    const modalRef = this.modalService.open(MedalModalComponent, {
      centered: true,
      backdrop: 'static',
      keyboard: false,
      windowClass: 'medal-celebration-modal',
    });
    if (options.medal) {
      modalRef.componentInstance.medal = options.medal;
    }
    modalRef.componentInstance.pointsGained = options.pointsGained ?? 0;
    modalRef.componentInstance.storyComplete = options.storyComplete ?? false;
    return modalRef;
  }
}
