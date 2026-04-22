import { Injectable, signal } from '@angular/core';

export type DisclaimerMode = 'qna' | 'game' | 'pro' | null;

@Injectable({
  providedIn: 'root',
})
export class DisclaimerService {
  currentMode = signal<DisclaimerMode>('qna');

  updateMode(sidebarMode: 'chat' | 'game' | 'pro' | null) {
    // Map sidebar mode to disclaimer mode
    const disclaimerMode: DisclaimerMode =
      sidebarMode === 'chat' ? 'qna' : (sidebarMode as DisclaimerMode);
    this.currentMode.set(disclaimerMode);
  }
}
