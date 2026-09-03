/**
 * Envelope for paginated collections.
 *
 * This lives inside the `data` field of the global `{ message, data }` wrapper
 * applied by `TransformResponseInterceptor`, so a paginated response looks like
 * `{ message, data: { items, total, page, limit, totalPages } }`.
 */
export interface PaginatedResult<T> {
  items: T[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

/**
 * Builds a {@link PaginatedResult}.
 *
 * When `limit` is omitted the caller asked for the whole collection, so the
 * result describes itself as a single full page (`page: 1`, `limit: total`,
 * `totalPages: 1`). Keeping every field a plain number means consumers never
 * have to branch on a null.
 */
export function buildPaginatedResult<T>(
  items: T[],
  total: number,
  page: number,
  limit?: number,
): PaginatedResult<T> {
  const effectiveLimit = limit ?? total;
  return {
    items,
    total,
    page: limit ? page : 1,
    limit: effectiveLimit,
    totalPages: effectiveLimit > 0 ? Math.ceil(total / effectiveLimit) : 1,
  };
}
