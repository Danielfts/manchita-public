import { IsEnum } from 'class-validator';
import { AppView } from '../app-view';

/** A heartbeat saying the user is still on this view. */
export class ViewPingDto {
  @IsEnum(AppView)
  view!: AppView;
}
