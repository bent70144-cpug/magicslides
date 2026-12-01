import ExcelJS from 'exceljs';
import { SheetContent, WorksheetContent, migrateSheetContent } from '@/lib/types';
import { computeWorkbook, displayValue } from '@/lib/formula';

// Multi-workbook XLSX builder: header styling, zebra rows, frozen headers,
// computed formula results cached alongside real Excel formulas.

const HEADER_BG = 'FF065F46';
const ZEBRA_BG = 'FFF6FDF9';

export async function buildXlsx(contentInput: unknown): Promise<Buffer> {
  const content: SheetContent = migrateSheetContent(contentInput);
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Quartet AI Studio';
  wb.created = new Date();

  // compute all formulas once so every sheet gets cached results
  const computed = computeWorkbook(content.sheets);

  content.sheets.forEach((sheet, si) => {
    const safeName = (sheet.name || `Sheet${si + 1}`).replace(/[\\/*?:[\]]/g, ' ').trim().slice(0, 28) || `Sheet${si + 1}`;
    const ws = wb.addWorksheet(safeName, {
      views: [{ state: 'frozen', ySplit: 1 }],
    });

    ws.columns = sheet.headers.map(h => ({
      header: String(h ?? ''),
      width: Math.max(12, Math.min(34, String(h ?? '').length + 6)),
    }));

    const grid = computed.grids[si] ?? [];

    sheet.rows.forEach((row, ri) => {
      const outRow = ws.addRow([]);
      row.forEach((cell, ci) => {
        const target = outRow.getCell(ci + 1);
        const computedValue = grid[ri]?.[ci];

        if (typeof cell === 'string' && cell.trim().startsWith('=')) {
          const body = cell.trim().slice(1);
          if (typeof computedValue === 'number') {
            target.value = { formula: body, result: computedValue };
          } else {
            // error or non-numeric result — keep the raw text visible
            target.value = cell;
          }
        } else {
          target.value = cell;
          void computedValue;
        }
      });
    });

    // Header styling
    const headerRow = ws.getRow(1);
    headerRow.height = 22;
    headerRow.eachCell(cell => {
      cell.font = { bold: true, color: { argb: 'FFFAFAFA' } };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: HEADER_BG } };
      cell.alignment = { vertical: 'middle' };
      cell.border = { bottom: { style: 'thin', color: { argb: 'FF059669' } } };
    });

    // Zebra striping + numeric alignment
    const total = sheet.rows.length + 1;
    for (let r = 2; r <= total; r++) {
      const row = ws.getRow(r);
      if (r % 2 === 1) {
        row.eachCell({ includeEmpty: true }, cell => {
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: ZEBRA_BG } };
        });
      }
      row.eachCell({ includeEmpty: true }, cell => {
        if (typeof cell.value === 'number') cell.alignment = { horizontal: 'right' };
        // error strings (e.g. #DIV/0!) stand out in red
        if (typeof cell.value === 'string' && cell.value.startsWith('#')) {
          cell.font = { color: { argb: 'FFDC2626' } };
        }
      });
    }

    // chart note: exceljs cannot embed charts; the editor's chart stays in-app
    if (sheet.chart) {
      const noteRow = ws.addRow([]);
      const noteCell = noteRow.getCell(1);
      noteCell.value = `Chart (${sheet.chart.kind}) available in the editor: ${sheet.chart.data.map(d => `${d.label}=${displayValue(d.value)}`).join(', ')}`.slice(0, 250);
      noteCell.font = { italic: true, color: { argb: 'FF71717A' } };
    }
  });

  const out = await wb.xlsx.writeBuffer();
  return Buffer.from(out as ArrayBuffer);
}

/** Exposed for tests. */
export function sheetsOf(content: unknown): WorksheetContent[] {
  return migrateSheetContent(content).sheets;
}
