import { Component, inject, input, OnInit } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ChatSessionDTO } from '../../domain';
import { ChatService } from '../../services';
import { TitleCasePipe } from '@angular/common';

@Component({
  selector: 'app-sidebar',
  standalone: true,
  imports: [RouterLink, TitleCasePipe],
  templateUrl: './sidebar.component.html',
  styleUrl: './sidebar.component.scss',
})
export class SidebarComponent implements OnInit {
  // injections
  private readonly chatService = inject(ChatService);
  // inputs
  // chatSummaries = input<ChatSessionDTO[]>([]);
  chatSummaries: ChatSessionDTO[] = [];
  // state
  userGivenName: string = 'Juan Perez';
  userIgn: string = 'IGN 1';
  userPoints: number = 1000;
  userProfilePictureUrl: string | null = null;

  getChatHistory() {
    this.chatService.getChatHistory().then((response) => {
      this.chatSummaries = response.data;
      console.log(this.chatSummaries);
    });
  }
  ngOnInit(): void {
    this.getChatHistory();
  }
}
