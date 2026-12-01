// Spreadsheet skill — XLSX generation guidance, import/analysis and editing.

import ExcelJS from 'exceljs';
import { migrateSheetContent, SheetContent, WorksheetContent } from '../types';
import { SkillDef } from './registry';
import { validateSheet } from '../validate';

export const XLSX_SKILL = {
  meta: {
    id: 'xlsx',
    docType: 'sheet',
    name: 'Spreadsheet Skill',
    description:
      'Generates XLSX workbooks from prompts and structured data with formulas, multiple worksheets, charts and formatting. Imports and analyzes existing spreadsheets.',
    capabilities: [
      'Prompt-driven workbooks with realistic tabular data',
      'Formula cells (SUM, AVERAGE, IF, ranges, cross-sheet references) evaluated live and exported as real Excel formulas',
      'Multiple worksheets with add / rename / duplicate / delete management',
      'Charts built from sheet data, sorting, filtering, header styling, zebra rows and frozen headers in exports',
      'Imports existing XLSX files with values, formulas and worksheet structure preserved',
    ],
    operations: [
      'generate workbook from prompt + outline',
      'import / analyze xlsx (values, formulas, multiple sheets)',
      'add / delete / sort / filter rows and columns',
      'enter and fix formulas',
      'add charts from data',
      'AI contextual edits (fix formula errors, add derived columns, create charts)',
      'convert to/from other formats via the harness',
    ],
    dependencies: ['exceljs', 'src/lib/formula.ts (evaluator)', 'z-ai-web-dev-sdk'],
    integration: [
      'src/lib/prompts.ts — sheet prompt builders',
      'src/lib/harness — generation, edit and conversion routing',
      'src/components/editors/sheet-editor.tsx — grid, tabs, formula bar',
      'src/app/api/export — xlsx build',
      'src/app/api/import — xlsx parsing',
    ],
    imports: ['.xlsx', '.xlsm'],
    exportFormat: 'xlsx',
    exportMime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  } as SkillDef,

  editGuidance: `You are editing an existing spreadsheet. Keep the JSON schema EXACTLY: {"sheets":[{"name":"Tab","headers":["..."],"rows":[["cell",123]]}]}.
Cells are raw values; formula cells are strings starting with "=" using A1 references, ranges (A1:B5), cross-sheet refs ('Tab2'!A1) and functions SUM/AVERAGE/MIN/MAX/COUNT/COUNTA/IF/ROUND/ABS/AND/OR/NOT/CONCAT/LEN.
Every row must have exactly as many cells as headers. Preserve unchanged sheets byte-identical.`,

  validate: validateSheet,

  // ------------------------------------------------------------------
  // Import: parse an uploaded XLSX into the multi-sheet content model
  // ------------------------------------------------------------------
  importXlsx,
};

const MAX_ROWS = 200;
const MAX_COLS = 30;

async function importXlsx(buffer: Buffer | ArrayBuffer): Promise<{ content: SheetContent; issues: string[] }> {
  const data = buffer instanceof Buffer ? buffer : Buffer.from(new Uint8Array(buffer as ArrayBuffer));
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(data as unknown as ArrayBuffer);

  const issues: string[] = [];
  const sheets: WorksheetContent[] = [];

  for (const ws of wb.worksheets) {
    const rowCount = Math.min(ws.rowCount || 0, MAX_ROWS + 1);
    const colCount = Math.min(ws.columnCount || 0, MAX_COLS);
    if (rowCount === 0 || colCount === 0) continue;

    // First row becomes the header row; remaining rows become data
    const headerRow = ws.getRow(1);
    const headers: string[] = [];
    for (let c = 1; c <= colCount; c++) {
      headers.push(String(headerRow.getCell(c).value ?? `Column ${c}`));
    }

    const rows: (string | number)[][] = [];
    for (let r = 2; r <= rowCount; r++) {
      const row = ws.getRow(r);
      const cells: (string | number)[] = [];
      for (let c = 1; c <= colCount; c++) {
        const cell = row.getCell(c);
        const v = cell.value;
        if (v === null || v === undefined) { cells.push(''); continue; }
        if (typeof v === 'object' && 'formula' in (v as object)) {
          const f = (v as { formula?: string }).formula;
          cells.push(f ? `=${f}` : '');
        } else if (v instanceof Date) {
          cells.push(v.toISOString().slice(0, 10));
        } else if (typeof v === 'object' && 'result' in (v as object) && 'richText' in (v as object)) {
          cells.push(String((v as { result?: unknown }).result ?? ''));
        } else if (typeof v === 'object' && 'richText' in (v as object)) {
          cells.push((v as { richText: { text: string }[] }).richText.map(t => t.text).join(''));
        } else if (typeof v === 'object') {
          cells.push(String((v as { text?: string }).text ?? ''));
        } else {
          cells.push(v as string | number);
        }
      }
      if (cells.some(c => c !== '')) rows.push(cells);
    }

    if (sheets.some(s => s.name === ws.name)) continue;
    sheets.push({ name: (ws.name || `Sheet${sheets.length + 1}`).slice(0, 28), headers, rows });
  }

  if (sheets.length === 0) {
    throw new Error('No readable worksheets found — is this a .xlsx file?');
  }

  issues.push(`Imported ${sheets.length} worksheet${sheets.length > 1 ? 's' : ''} with values, formulas and structure preserved.`);
  return { content: migrateSheetContent({ sheets }), issues };
}
