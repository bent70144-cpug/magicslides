import ExcelJS from 'exceljs';
import { SheetContent } from '@/lib/types';

export async function buildXlsx(content: SheetContent): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Quartet AI Studio';
  wb.created = new Date();

  const safeName = content.sheetName.replace(/[\\/*?:[\]]/g, ' ').trim().slice(0, 28) || 'Sheet1';
  const ws = wb.addWorksheet(safeName);

  ws.columns = content.headers.map(h => ({
    header: h,
    width: Math.max(12, Math.min(30, h.length + 6)),
  }));

  for (const row of content.rows) {
    ws.addRow(row);
  }

  // Header styling
  const headerRow = ws.getRow(1);
  headerRow.height = 22;
  headerRow.eachCell(cell => {
    cell.font = { bold: true, color: { argb: 'FFFAFAFA' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF065F46' } };
    cell.alignment = { vertical: 'middle' };
    cell.border = {
      bottom: { style: 'thin', color: { argb: 'FF059669' } },
    };
  });

  // Zebra striping + numeric alignment
  const total = content.rows.length + 1;
  for (let r = 2; r <= total; r++) {
    const row = ws.getRow(r);
    if (r % 2 === 1) {
      row.eachCell({ includeEmpty: true }, cell => {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF6FDF9' } };
      });
    }
    row.eachCell(cell => {
      if (typeof cell.value === 'number') cell.alignment = { horizontal: 'right' };
    });
  }

  // Freeze header
  ws.views = [{ state: 'frozen', ySplit: 1 }];

  const out = await wb.xlsx.writeBuffer();
  return Buffer.from(out as ArrayBuffer);
}
