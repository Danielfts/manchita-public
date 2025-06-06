import { Component, inject, OnDestroy, OnInit } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { Subscription } from 'rxjs';
import { ChatService } from '../../services';

@Component({
  selector: 'app-chat',
  standalone: true,
  imports: [],
  templateUrl: './chat.component.html',
  styleUrl: './chat.component.scss',
})
export class ChatComponent implements OnInit, OnDestroy {
  // Injects
  private readonly activatedRoute = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly service = inject(ChatService);
  // Component state
  private paramSuscripion = new Subscription();
  chatId: string | null = null;

  // Component methods

  private async loadChatData(): Promise<void> {
    if (!this.chatId) return;
    const response = await this.service.getChatDetail(this.chatId);
    console.debug(response);
  }

  // Inherited methods
  ngOnInit(): void {
    const routeSnapshot = this.activatedRoute.snapshot;
    console.debug(routeSnapshot.url);
    this.paramSuscripion = this.activatedRoute.paramMap.subscribe({
      next: (params) => {
        console.debug(params);
        this.chatId = params.get('chatId');
        this.loadChatData();
      },
    });
  }

  ngOnDestroy(): void {
    this.paramSuscripion.unsubscribe();
  }
}
