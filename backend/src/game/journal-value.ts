/**
 * Shared handling for journal field envelopes.
 *
 * Journal fields are stored as `{ kind, value, editable }` render descriptors
 * rather than bare values, so the frontend knows whether to render text or a
 * Mermaid diagram. That envelope logic used to be written out separately in the
 * graph extractor, the Excel report and the dossier; it lives here now so the
 * three cannot drift.
 *
 * The frontend keeps its own hand-synced copy in
 * `frontend/src/app/components/journal-list/journal-detail/journal-detail.component.ts`
 * (`MERMAID_FIELD_KEYS`), the same arrangement as `AppView`. Keep them in step.
 */

/** Journal keys whose value is a Mermaid diagram rather than prose. */
export const MMD_FIELD_KEYS = new Set<string>(['conceptMap']);

export type JournalFieldKind = 'text' | 'mmd';

export interface JournalFieldEnvelope {
  kind: JournalFieldKind;
  value: unknown;
  editable: boolean;
}

/** Wrap a raw extracted value in its render descriptor. */
export function wrapJournalValue(
  key: string,
  value: unknown,
): JournalFieldEnvelope {
  return {
    kind: MMD_FIELD_KEYS.has(key) ? 'mmd' : 'text',
    value,
    editable: false,
  };
}

function isEnvelope(raw: unknown): raw is JournalFieldEnvelope {
  return typeof raw === 'object' && raw !== null && 'value' in raw;
}

/**
 * Read a journal field back as plain text.
 *
 * Accepts both the envelope form and the bare values written before envelopes
 * existed, so older games keep working. Arrays are joined, objects are
 * JSON-stringified, null/undefined become an empty string.
 */
export function unwrapJournalValue(raw: unknown): string {
  const value = isEnvelope(raw) ? raw.value : raw;
  if (value === null || value === undefined) return '';
  if (typeof value === 'string') return value;
  if (Array.isArray(value)) {
    return value.map((item) => unwrapJournalValue(item)).join('; ');
  }
  if (typeof value === 'object') return JSON.stringify(value);
  if (typeof value === 'number' || typeof value === 'boolean') {
    return String(value);
  }
  return JSON.stringify(value) ?? '';
}

/** Whether a stored journal field holds a Mermaid diagram. */
export function isDiagramField(key: string, raw: unknown): boolean {
  if (isEnvelope(raw)) return raw.kind === 'mmd';
  return MMD_FIELD_KEYS.has(key);
}
