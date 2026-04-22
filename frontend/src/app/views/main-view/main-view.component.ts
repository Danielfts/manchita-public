import {
  Component,
  inject,
  OnInit,
  signal,
  TemplateRef,
  WritableSignal,
} from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { SidebarComponent } from '../../components/sidebar/sidebar.component';
import { ModalDismissReasons, NgbModal, NgbModalRef } from '@ng-bootstrap/ng-bootstrap';
import { DisclaimerComponent } from '../../components/disclaimer/disclaimer.component';

@Component({
  selector: 'app-main-view',
  standalone: true,
  imports: [SidebarComponent, RouterOutlet],
  templateUrl: './main-view.component.html',
  styleUrl: './main-view.component.scss',
})
export class MainViewComponent implements OnInit {
  private modalService = inject(NgbModal);
  private openModal: boolean =
    localStorage.getItem('dont-show-modal') !== 'true';
  closeResult: WritableSignal<string> = signal('');

  // Custom methods
  openDisclaimerModal() {
    const modalRef = this.modalService.open(DisclaimerComponent, {
      ariaLabelledBy: 'disclaimer modal',
      centered: true,
      size: 'lg',
    });
    modalRef.result.then(
      (result) => {
        this.closeResult.set(`Closed with: ${result}`);
      },
      (reason) => {
        this.closeResult.set(`Dismissed ${this.getDismissReason(reason)}`);
      }
    );
  }

  private getDismissReason(reason: any): string {
    switch (reason) {
      case ModalDismissReasons.ESC:
        return 'by pressing ESC';
      case ModalDismissReasons.BACKDROP_CLICK:
        return 'by clicking on a backdrop';
      default:
        return `with: ${reason}`;
    }
  }

  // Component lifecycle
  ngOnInit(): void {
    if (this.openModal) {
      this.openDisclaimerModal();
    }
  }
}
