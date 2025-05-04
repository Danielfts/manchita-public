import { Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ChatSessionDTO } from '../../domain';

@Component({
  selector: 'app-sidebar',
  standalone: true,
  imports: [RouterLink],
  templateUrl: './sidebar.component.html',
  styleUrl: './sidebar.component.scss',
})
export class SidebarComponent {
  // inputs
  chatSummaries = input<ChatSessionDTO[]>([]);
  // state
  userGivenName: string = 'Juan Perez';
  userIgn: string = 'IGN 1';
  userPoints: number = 1000;
  userProfilePictureUrl: string | null = null;
}
