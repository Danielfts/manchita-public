import { Transform } from 'class-transformer';
import { IsBoolean, IsOptional, IsUUID } from 'class-validator';

/**
 * Filters for the cross-user conversation browser, shared by the QnA chat and
 * the game listings. Sorting and paging happen client-side over the full list.
 */
export class FindConversationsQueryDto {
  /** Narrows the listing to a single owner, for the "conversations of X" link. */
  @IsOptional()
  @IsUUID()
  userId?: string;

  /** When true, conversations with no messages yet are excluded. */
  @IsOptional()
  @Transform(({ value }: { value: unknown }) => {
    if (typeof value === 'boolean') return value;
    if (typeof value === 'string') return value.toLowerCase() === 'true';
    return value;
  })
  @IsBoolean()
  onlyWithMessages: boolean = false;
}
