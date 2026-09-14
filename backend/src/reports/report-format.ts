import { UserRole } from 'src/user/entities/user.entity';

/**
 * Formatting shared by every downloadable report. The audience is teaching
 * staff opening the files in Excel, so everything here leans towards what
 * reads naturally in a spreadsheet rather than what round-trips into the app.
 */

/** The institution is in Cali; timestamps are shown on its wall clock. */
export const REPORT_TIME_ZONE = 'America/Bogota';

/** Excel refuses to store more than this many characters in one cell. */
export const EXCEL_CELL_TEXT_LIMIT = 32767;

const TRUNCATION_NOTICE = '… [texto recortado por el límite de Excel]';

const wallClock = new Intl.DateTimeFormat('en-US', {
  timeZone: REPORT_TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
});

/**
 * Re-expresses an instant as a Date whose UTC fields are the wall-clock time in
 * `REPORT_TIME_ZONE`.
 *
 * Excel dates carry no time zone and the xlsx writer serialises a Date from its
 * UTC fields, so without this shift every timestamp would show in UTC — five
 * hours ahead of what staff in Colombia expect.
 */
export function toReportDate(
  value: Date | string | null | undefined,
): Date | null {
  if (value === null || value === undefined) return null;
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  const parts = Object.fromEntries(
    wallClock.formatToParts(date).map((part) => [part.type, part.value]),
  );
  return new Date(
    Date.UTC(
      Number(parts.year),
      Number(parts.month) - 1,
      Number(parts.day),
      Number(parts.hour),
      Number(parts.minute),
      Number(parts.second),
    ),
  );
}

/** `YYYY-MM-DD` in the report time zone, for file names. */
export function reportDateStamp(now: Date = new Date()): string {
  return toReportDate(now)!.toISOString().slice(0, 10);
}

/** Characters XML 1.0 cannot carry; one of them makes Excel reject the file. */
const XML_INVALID_CHARACTERS =
  // eslint-disable-next-line no-control-regex
  /[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g;

/** Makes arbitrary stored text safe to place in a single cell. */
export function toCellText(value: string): string {
  const clean = value.replace(XML_INVALID_CHARACTERS, '');
  if (clean.length <= EXCEL_CELL_TEXT_LIMIT) return clean;
  return (
    clean.slice(0, EXCEL_CELL_TEXT_LIMIT - TRUNCATION_NOTICE.length) +
    TRUNCATION_NOTICE
  );
}

/**
 * Strips the Markdown the assistant writes in, so a cell reads as prose
 * instead of showing `**asterisks**` and `### hashes`. Structure that survives
 * as plain text — line breaks, numbered lists — is kept; bullets become "•".
 */
export function markdownToPlainText(markdown: string): string {
  return markdown
    .replace(/\r\n?/g, '\n')
    .replace(/^\s*```[^\n]*$/gm, '')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/^\s*>\s?/gm, '')
    .replace(/^\s*([-*_])(\s*\1){2,}\s*$/gm, '')
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '$1 ($2)')
    .replace(/(\*\*|__)(.+?)\1/g, '$2')
    .replace(/(^|[^*\w])\*(?!\s)([^*\n]+?)\*(?!\w)/g, '$1$2')
    .replace(/`([^`\n]+)`/g, '$1')
    .replace(/^(\s*)[-*+]\s+/gm, '$1• ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** Lowercase ASCII fragment for a file name, e.g. "Bermúdez Ruiz" → "bermudez-ruiz". */
export function slugForFilename(
  value: string | null | undefined,
  fallback: string,
): string {
  const slug = (value ?? '')
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .replace(/[^a-zA-Z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
    .replace(/-+$/g, '')
    .toLowerCase();
  return slug || fallback;
}

/** `Content-Disposition` for a download, with an RFC 5987 UTF-8 variant. */
export function contentDisposition(filename: string): string {
  const ascii = filename.replace(/[^\x20-\x7E]|["\\]/g, '_');
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(filename)}`;
}

/** Chapter titles are stored lowercase; "cruce de senderos" → "Cruce de senderos". */
export function sentenceCase(text: string): string {
  const trimmed = text.trim();
  return trimmed.charAt(0).toLocaleUpperCase('es') + trimmed.slice(1);
}

export function fullName(person: {
  givenName: string;
  lastName: string;
}): string {
  return `${person.givenName} ${person.lastName}`.trim();
}

export function roleLabel(role: UserRole): string {
  switch (role) {
    case UserRole.ROOT:
      return 'Root';
    case UserRole.ADMIN:
      return 'Administrador';
    default:
      return 'Estudiante';
  }
}

export function reactionLabel(reaction: string | undefined): string {
  switch (reaction) {
    case 'like':
      return 'Me gusta';
    case 'dislike':
      return 'No me gusta';
    default:
      return '';
  }
}

export function storyLabel(story: number | null | undefined): string {
  return story ? `Historia ${story}` : '';
}
