import { IsUUID } from 'class-validator';

/** Whose activity summary to read. */
export class ActivityScopeQueryDto {
  @IsUUID()
  userId!: string;
}
