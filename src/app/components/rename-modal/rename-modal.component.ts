import { Component, inject, Input } from '@angular/core';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { NgbActiveModal } from '@ng-bootstrap/ng-bootstrap';

@Component({
  selector: 'app-rename-modal',
  standalone: true,
  imports: [ReactiveFormsModule],
  templateUrl: './rename-modal.component.html',
  styleUrl: './rename-modal.component.scss',
})
export class RenameModalComponent {
  activeModal = inject(NgbActiveModal);
  control = new FormControl('', { nonNullable: true });
  constructor() {
    this.control.disable();
  }
  close = () => {
    this.activeModal.close(this.control.value);
  };
  public setName(name: string) {
    this.control.setValue(name);
    this.control.enable();
  }
}
