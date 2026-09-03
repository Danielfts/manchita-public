/**
 * Building and downloading CSV files client-side.
 */

export type CsvValue = string | number | null | undefined;

/**
 * Quotes a single field per RFC 4180: fields containing a comma, quote or
 * line break are wrapped in quotes, and embedded quotes are doubled.
 */
function escapeCsvValue(value: CsvValue): string {
  const text = value === null || value === undefined ? '' : String(value);
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/**
 * Renders rows as CSV text. Escaping matters here because the data includes
 * names and programs that legitimately contain commas and accents.
 */
export function toCsv(headers: string[], rows: CsvValue[][]): string {
  return (
    [headers, ...rows]
      .map((row) => row.map(escapeCsvValue).join(','))
      .join('\r\n') + '\r\n'
  );
}

/**
 * Triggers a download of `content` as a CSV file.
 *
 * A UTF-8 BOM is prepended so that Excel renders Spanish accents correctly
 * instead of mojibake; without it, opening the file by double-click in Excel
 * mangles names like "Bermúdez".
 */
export function downloadCsv(filename: string, content: string): void {
  const blob = new Blob(['﻿', content], {
    type: 'text/csv;charset=utf-8;',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
