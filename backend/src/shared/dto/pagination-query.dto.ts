import { Transform, Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, Max, Min } from 'class-validator';

export enum SortOrder {
  ASC = 'ASC',
  DESC = 'DESC',
}

/**
 * Base query parameters for paginated, sorted endpoints. Extend it and add a
 * `sortBy` constrained to an allow-list of column names.
 *
 * Note the `@Type(() => Number)` decorators: the global `ValidationPipe` runs
 * with `transform: true` but without `enableImplicitConversion`, so query
 * params arrive as strings and `@IsInt()` alone would reject `?page=2`.
 */
export class PaginationQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page: number = 1;

  /** Omitted means no LIMIT is applied and every row is returned. */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(500)
  limit?: number;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.toUpperCase() : value,
  )
  @IsIn([SortOrder.ASC, SortOrder.DESC])
  sortOrder: SortOrder = SortOrder.ASC;
}
