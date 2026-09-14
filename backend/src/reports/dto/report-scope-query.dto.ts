import { IsOptional, IsUUID } from 'class-validator';

/** Scope of a bulk report: one user's content, or everyone the actor supervises. */
export class ReportScopeQueryDto {
  @IsOptional()
  @IsUUID()
  userId?: string;
}
