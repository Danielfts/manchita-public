import { IsEnum } from 'class-validator';
import { AppMode } from '../entities/mode-activity-session.entity';

export class ModePingDto {
  @IsEnum(AppMode)
  mode!: AppMode;
}
