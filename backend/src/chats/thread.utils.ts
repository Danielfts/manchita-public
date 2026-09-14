import { Interaction } from './dto/interaction';

/**
 * What counts as "a message" when conversations are counted for supervision:
 * something the student wrote or the AI answered. Tool calls (retrieved
 * sources, generated titles) and the empty prompt the game sends to open a
 * chapter are left out, so a chapter that was opened but never played reads
 * as empty.
 */
export function isVisibleMessage(interaction: Interaction): boolean {
  return (
    (interaction.type === 'human' || interaction.type === 'ai') &&
    typeof interaction.content === 'string' &&
    interaction.content.trim() !== ''
  );
}

export function countVisibleMessages(
  thread: Interaction[] | null | undefined,
): number {
  return Array.isArray(thread) ? thread.filter(isVisibleMessage).length : 0;
}

/**
 * SQL twin of `countVisibleMessages` for a `json` thread column.
 *
 * Guarded by `json_typeof` because `json_array_elements` raises on a non-array
 * value, and the column is nullable.
 */
export function visibleMessageCountSql(threadColumn: string): string {
  return `CASE WHEN json_typeof(${threadColumn}) = 'array' THEN (SELECT COUNT(*)::int FROM json_array_elements(${threadColumn}) AS msg WHERE msg->>'type' IN ('human', 'ai') AND btrim(COALESCE(msg->>'content', '')) <> '') ELSE 0 END`;
}
