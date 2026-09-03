import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../services/auth.service';
import { UserService } from '../../services/user.service';
import { UserRole } from '../../domain/user.dto';
import { RankingEntryDto } from '../../domain';
import { NgbModal, ModalDismissReasons } from '@ng-bootstrap/ng-bootstrap';
import { DisclaimerComponent } from '../disclaimer/disclaimer.component';
import { EditUserModalComponent } from '../user-admin/edit-user-modal/edit-user-modal.component';
import { ResetPasswordModalComponent } from '../user-admin/reset-password-modal/reset-password-modal.component';

@Component({
  selector: 'app-profile',
  standalone: true,
  imports: [RouterLink, DecimalPipe],
  templateUrl: './profile.component.html',
  styleUrl: './profile.component.scss',
})
export class ProfileComponent implements OnInit {
  private readonly authService = inject(AuthService);
  private readonly userService = inject(UserService);
  private readonly modalService = inject(NgbModal);
  profile = this.authService.profile;

  rankings = signal<(RankingEntryDto & { isCurrentUser: boolean })[]>([]);

  async ngOnInit() {
    const data = await this.userService.getRanking();
    const fullName =
      `${this.profile()?.givenName ?? ''} ${this.profile()?.lastName ?? ''}`.trim();
    this.rankings.set(
      data.map((entry) => ({
        ...entry,
        isCurrentUser: entry.name === fullName,
      })),
    );
  }

  isAdminOrRoot = computed(() => {
    const role = this.profile()?.role;
    return role === UserRole.ROOT || role === UserRole.ADMIN;
  });

  async clearMedals() {
    const id = this.profile()?.id;
    if (!id) return;
    await this.userService.clearUserMedals(id);
    await this.authService.requestProfile();
  }

  /**
   * Opens the shared edit modal against the signed-in user's own account.
   * Available to ROOT/ADMIN only; regular users keep a read-only profile.
   */
  openEditProfileModal() {
    const profile = this.profile();
    if (!profile) return;
    const modalRef = this.modalService.open(EditUserModalComponent, {
      size: 'lg',
      backdrop: 'static',
      keyboard: false,
    });
    modalRef.componentInstance.user = profile;
    modalRef.result.then(
      async (result) => {
        if (result === 'success') await this.authService.requestProfile();
      },
      () => {},
    );
  }

  /** Opens the shared reset-password modal against your own account. */
  openChangePasswordModal() {
    const profile = this.profile();
    if (!profile) return;
    const modalRef = this.modalService.open(ResetPasswordModalComponent, {
      backdrop: 'static',
      keyboard: false,
    });
    modalRef.componentInstance.user = profile;
    modalRef.result.then(
      async (result) => {
        if (result === 'success') await this.authService.requestProfile();
      },
      () => {},
    );
  }

  openDisclaimerModal() {
    const modalRef = this.modalService.open(DisclaimerComponent, {
      ariaLabelledBy: 'disclaimer modal',
      centered: true,
      size: 'lg',
    });
    modalRef.result.then(
      (result) => {
        console.log('Disclaimer closed:', result);
      },
      (reason) => {
        console.log('Disclaimer dismissed:', reason);
      }
    );
  }

  restoreDisclaimerVisibility() {
    localStorage.removeItem('dont-show-modal');
  }

  latestMedal = computed(() => {
    const profileData = this.profile();
    if (!profileData || !profileData.medals || profileData.medals.length === 0)
      return;
    // Sort medals by dateAcquired ascending, then pick the last
    const medals = [...profileData.medals].sort(
      (a, b) =>
        new Date(a.dateAcquired).valueOf() - new Date(b.dateAcquired).valueOf(),
    );
    const latestMedal = medals.at(-1)!;
    latestMedal.dateAcquired = new Date(latestMedal.dateAcquired);
    return latestMedal;
  });
}
