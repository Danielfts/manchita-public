import * as ExcelJS from 'exceljs';
import { Writable } from 'stream';
import { toCellText } from './report-format';

export type ReportCell = string | number | Date | null | undefined;

export interface ReportColumn<Row> {
  header: string;
  /** Column width in Excel character units. */
  width: number;
  value: (row: Row) => ReportCell;
  /**
   * `wrap` for prose that should flow onto several lines, `date` for a
   * date-time, `integer` for counts; plain text otherwise.
   */
  format?: 'wrap' | 'date' | 'integer';
}

const BRAND_BLUE = 'FF345BA6';
const MUTED_GREY = 'FF828282';
const DATE_FORMAT = 'dd/mm/yyyy hh:mm';

function toCellValue(value: ReportCell): string | number | Date | null {
  if (value === null || value === undefined) return null;
  return typeof value === 'string' ? toCellText(value) : value;
}

/**
 * A streaming xlsx workbook laid out for non-technical readers: an
 * "Información" sheet explaining the file, then one table per sheet with a
 * coloured, frozen, filterable header row.
 *
 * Rows are flushed to `output` as they are added, so a report over every
 * student's conversations never has to sit in memory as a whole. Sheets must
 * be written one after another.
 */
export class ReportWorkbook {
  private readonly workbook: ExcelJS.stream.xlsx.WorkbookWriter;

  constructor(output: Writable) {
    this.workbook = new ExcelJS.stream.xlsx.WorkbookWriter({
      stream: output,
      useStyles: true,
      useSharedStrings: false,
    });
    this.workbook.creator = 'Grafiguía';
    this.workbook.created = new Date();
  }

  addInfoSheet(
    title: string,
    details: Array<[string, ReportCell]>,
    notes: string[],
  ): void {
    const sheet = this.workbook.addWorksheet('Información');
    sheet.columns = [{ width: 30 }, { width: 100 }];

    const titleRow = sheet.addRow([title]);
    titleRow.getCell(1).font = {
      bold: true,
      size: 16,
      color: { argb: BRAND_BLUE },
    };
    titleRow.commit();
    sheet.addRow([]).commit();

    for (const [label, value] of details) {
      const row = sheet.addRow([label, toCellValue(value)]);
      row.getCell(1).font = { bold: true };
      row.getCell(1).alignment = { vertical: 'top' };
      const cell = row.getCell(2);
      cell.alignment = { vertical: 'top', horizontal: 'left', wrapText: true };
      if (value instanceof Date) cell.numFmt = DATE_FORMAT;
      row.commit();
    }

    if (notes.length > 0) {
      sheet.addRow([]).commit();
      const heading = sheet.addRow(['Cómo leer este archivo']);
      heading.getCell(1).font = {
        bold: true,
        size: 12,
        color: { argb: BRAND_BLUE },
      };
      heading.commit();
      for (const note of notes) {
        const row = sheet.addRow(['•', note]);
        row.getCell(1).alignment = { vertical: 'top', horizontal: 'right' };
        row.getCell(2).alignment = { vertical: 'top', wrapText: true };
        row.commit();
      }
    }

    sheet.commit();
  }

  /** Writes a table sheet and returns how many data rows it holds. */
  async addTableSheet<Row>(
    name: string,
    columns: ReportColumn<Row>[],
    rows: Iterable<Row> | AsyncIterable<Row>,
  ): Promise<number> {
    const sheet = this.workbook.addWorksheet(name, {
      views: [{ state: 'frozen', ySplit: 1 }],
    });
    sheet.columns = columns.map((column) => ({ width: column.width }));
    sheet.autoFilter = {
      from: { row: 1, column: 1 },
      to: { row: 1, column: columns.length },
    };

    const header = sheet.addRow(columns.map((column) => column.header));
    columns.forEach((_, index) => {
      const cell = header.getCell(index + 1);
      cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
      cell.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: BRAND_BLUE },
      };
      cell.alignment = { vertical: 'middle', wrapText: true };
    });
    header.commit();

    let count = 0;
    for await (const item of rows) {
      const row = sheet.addRow(
        columns.map((column) => toCellValue(column.value(item))),
      );
      columns.forEach((column, index) => {
        const cell = row.getCell(index + 1);
        cell.alignment = {
          vertical: 'top',
          wrapText: column.format === 'wrap',
        };
        if (column.format === 'date') cell.numFmt = DATE_FORMAT;
        if (column.format === 'integer') cell.numFmt = '0';
      });
      row.commit();
      count++;
    }

    if (count === 0) {
      const row = sheet.addRow(['No hay datos para mostrar.']);
      row.getCell(1).font = { italic: true, color: { argb: MUTED_GREY } };
      row.commit();
    }

    sheet.commit();
    return count;
  }

  /** Finishes the file and ends `output`. */
  commit(): Promise<void> {
    return this.workbook.commit();
  }
}
