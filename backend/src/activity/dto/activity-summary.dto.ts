import { ContentOwnerDto } from 'src/user/dto/content-owner.dto';
import { AppArea, AppView } from '../app-view';

/** Accumulated time one user has spent, broken down by view and by area. */
export interface ActivitySummaryDto {
  userId: string;
  /** Sum of every view, in seconds. */
  totalSeconds: number;
  /** When the user was last seen on any view, or null if never tracked. */
  lastActiveAt: Date | null;
  /** Seconds per area; every area is present, zeros included. */
  areas: Record<AppArea, number>;
  /** Seconds per view; every view is present, zeros included. */
  views: Record<AppView, number>;
  /** Who the summary is about — only set when an actor reads someone else's. */
  owner?: ContentOwnerDto;
}
