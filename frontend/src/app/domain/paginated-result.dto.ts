/**
 * Mirror of the backend `PaginatedResult<T>` envelope, which lives inside the
 * `data` field of `ApiResponse<T>`.
 */
export interface PaginatedResult<T> {
  items: T[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}
