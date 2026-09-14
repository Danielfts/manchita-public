import * as ExcelJS from 'exceljs';
import { PassThrough } from 'stream';
import { EXCEL_CELL_TEXT_LIMIT } from './report-format';
import { ReportWorkbook } from './report-workbook';

type Row = { name: string; text: string; at: Date | null; count: number };

/** Writes a workbook through `build` and parses the bytes back. */
async function roundTrip(
  build: (book: ReportWorkbook) => Promise<void>,
): Promise<ExcelJS.Workbook> {
  const output = new PassThrough();
  const chunks: Buffer[] = [];
  output.on('data', (chunk: Buffer) => chunks.push(chunk));
  const finished = new Promise((resolve) => output.on('end', resolve));

  const book = new ReportWorkbook(output);
  await build(book);
  await book.commit();
  await finished;

  const workbook = new ExcelJS.Workbook();
  // exceljs types `load` against an older Buffer declaration than @types/node.
  await workbook.xlsx.load(Buffer.concat(chunks) as unknown as ArrayBuffer);
  return workbook;
}

describe('ReportWorkbook', () => {
  const columns = [
    { header: 'Nombre', width: 20, value: (row: Row) => row.name },
    {
      header: 'Texto',
      width: 80,
      value: (row: Row) => row.text,
      format: 'wrap' as const,
    },
    {
      header: 'Fecha',
      width: 18,
      value: (row: Row) => row.at,
      format: 'date' as const,
    },
    {
      header: 'Cantidad',
      width: 8,
      value: (row: Row) => row.count,
      format: 'integer' as const,
    },
  ];

  it('writes an information sheet followed by styled, filterable tables', async () => {
    // Async, like the batched thread loaders the bulk reports stream from.
    async function* rows(): AsyncGenerator<Row> {
      await Promise.resolve();
      yield {
        name: 'Ada Bermúdez',
        text: `línea uno${String.fromCharCode(7)}\nlínea dos`,
        at: new Date(Date.UTC(2026, 8, 13, 10, 0, 0)),
        count: 3,
      };
    }

    const workbook = await roundTrip(async (book) => {
      book.addInfoSheet('Prueba', [['Nombre', 'Ada']], ['Una nota']);
      await book.addTableSheet('Datos', columns, rows());
    });

    expect(workbook.worksheets.map((sheet) => sheet.name)).toEqual([
      'Información',
      'Datos',
    ]);

    const info = workbook.getWorksheet('Información')!;
    expect(info.getCell('A1').value).toBe('Prueba');
    expect(info.getCell('A3').value).toBe('Nombre');
    expect(info.getCell('B3').value).toBe('Ada');

    const data = workbook.getWorksheet('Datos')!;
    expect(data.getRow(1).values).toEqual([
      undefined,
      'Nombre',
      'Texto',
      'Fecha',
      'Cantidad',
    ]);
    expect(data.getCell('A1').fill).toMatchObject({
      type: 'pattern',
      fgColor: { argb: 'FF345BA6' },
    });
    expect(data.views[0]).toMatchObject({ state: 'frozen', ySplit: 1 });
    expect(data.autoFilter).toBeTruthy();

    // The BEL character would make Excel refuse the file.
    expect(data.getCell('B2').value).toBe('línea uno\nlínea dos');
    expect(data.getCell('B2').alignment).toMatchObject({ wrapText: true });
    expect(data.getCell('C2').numFmt).toBe('dd/mm/yyyy hh:mm');
    expect((data.getCell('C2').value as Date).toISOString()).toBe(
      '2026-09-13T10:00:00.000Z',
    );
    expect(data.getCell('D2').value).toBe(3);
  });

  it('truncates text past the Excel cell limit and says so', async () => {
    const workbook = await roundTrip((book) =>
      book
        .addTableSheet('Datos', columns, [
          { name: 'Largo', text: 'x'.repeat(40000), at: null, count: 1 },
        ])
        .then(() => undefined),
    );

    const text = workbook.getWorksheet('Datos')!.getCell('B2').value as string;
    expect(text).toHaveLength(EXCEL_CELL_TEXT_LIMIT);
    expect(text).toMatch(/recortado por el límite de Excel\]$/);
  });

  it('explains an empty table instead of leaving a bare header', async () => {
    const workbook = await roundTrip((book) =>
      book.addTableSheet('Vacía', columns, []).then(() => undefined),
    );

    expect(workbook.getWorksheet('Vacía')!.getCell('A2').value).toBe(
      'No hay datos para mostrar.',
    );
  });
});
