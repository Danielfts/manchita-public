/**
 * Counts the chapter entries stored in a game's `journal` JSONB column.
 *
 * Guarded by `jsonb_typeof` because `jsonb_object_keys` raises on a non-object
 * value; the column defaults to `{}` but nothing at the database level forces
 * it to stay an object.
 *
 * @param gameAlias - Query alias of the `game` table
 */
export function journalEntryCountSql(gameAlias: string): string {
  return `CASE WHEN jsonb_typeof(${gameAlias}.journal) = 'object' THEN (SELECT COUNT(*)::int FROM jsonb_object_keys(${gameAlias}.journal)) ELSE 0 END`;
}
