import * as XLSX from 'xlsx';
import * as mammoth from 'mammoth';
import * as pdfjsLib from 'pdfjs-dist';
import {
  BudgetCeiling,
  BudgetRecord,
  DEFAULT_UNITS,
  DepartmentUnit,
  ExpenseCategory,
  FiscalYear,
  mapLegacyStage,
  PROJECT_RISK_LEVELS,
  ProjectRiskLevel,
  RECORD_STATUS_OPTIONS,
  RecordStatus,
  resolveTrackingDetails,
  resolveUnitByLabel,
} from '../types/budget';
import {
  inferCategory,
  isDisbursedHeader,
  isPercentHeader,
  isRemainingHeader,
  isSummaryTotalRow,
  isTitleLikeHeader,
  normalizeQuarterLabel,
  normalizeSentDate,
  parseAmount,
  parseOperationalPlanMatrix,
  parseProjectApprovalStatusMatrix,
  parseThaiShortDateToIso,
  quarterToIsoDate,
  reconcileBudgetAmounts,
  roundCurrency,
  toArabicDigits,
} from './csvImporter';

pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
  'pdfjs-dist/build/pdf.worker.min.mjs',
  import.meta.url
).toString();

export type ImportColumnField =
  | 'itemNo'
  | 'unitName'
  | 'budgetSection'
  | 'outputName'
  | 'parentTitle'
  | 'title'
  | 'plannedAmount'
  | 'disbursedAmount'
  | 'remainingAmount'
  | 'venue'
  | 'isCompleted'
  | 'approvalStatus'
  | 'receivedDate'
  | 'sentFromPlanDate'
  | 'targetQuarter'
  | 'scheduleText'
  | 'targetGroup'
  | 'outcomeSummary'
  | 'keyIssue'
  | 'nextStep'
  | 'status'
  | 'documentRef'
  | 'actionDate';

export type ColumnMapping = Partial<Record<ImportColumnField, number>>;

export interface ExtractedSource {
  id: string;
  label: string;
  matrix: string[][];
  directRecords?: BudgetRecord[];
  directCeilings?: BudgetCeiling[];
}

export interface ExtractedImportData {
  fileName: string;
  detectedFormat: string;
  sources: ExtractedSource[];
}

export const IMPORT_FIELD_LABELS: Array<{ key: ImportColumnField; label: string; required?: boolean }> = [
  { key: 'title', label: 'ชื่อโครงการ / กิจกรรม', required: true },
  { key: 'unitName', label: 'กลุ่มงาน / หน่วยงาน' },
  { key: 'plannedAmount', label: 'งบประมาณตามแผน (บาท)' },
  { key: 'disbursedAmount', label: 'เบิกจ่ายจริง (บาท)' },
  { key: 'remainingAmount', label: 'งบประมาณคงเหลือ (บาท)' },
  { key: 'itemNo', label: 'ที่ / ลำดับข้อ' },
  { key: 'approvalStatus', label: 'สถานะปัจจุบัน / สถานะขออนุมัติ' },
  { key: 'receivedDate', label: 'วันที่รับเรื่อง' },
  { key: 'keyIssue', label: 'ประเด็นสำคัญ' },
  { key: 'nextStep', label: 'ขั้นตอนต่อไป' },
  { key: 'budgetSection', label: 'หมวดงบ (ดำเนินงาน/ฝึกอบรม)' },
  { key: 'outputName', label: 'ผลผลิต / แผนงาน' },
  { key: 'parentTitle', label: 'โครงการหลัก' },
  { key: 'venue', label: 'สถานที่' },
  { key: 'isCompleted', label: 'ดำเนินการเรียบร้อย (TRUE/FALSE)' },
  { key: 'sentFromPlanDate', label: 'ออกจาก กง.ปสผ.' },
  { key: 'targetQuarter', label: 'ดำเนินการไตรมาส' },
  { key: 'scheduleText', label: 'กำหนดดำเนินการ วัน/เดือน/ปี' },
  { key: 'targetGroup', label: 'กลุ่มเป้าหมาย' },
  { key: 'outcomeSummary', label: 'ผลการดำเนินงาน / หมายเหตุ' },
  { key: 'status', label: 'สถานะการดำเนินงาน' },
  { key: 'actionDate', label: 'วันที่อ้างอิง' },
  { key: 'documentRef', label: 'เอกสารหลักฐาน / URL' },
];

export function decodeTextSmart(buffer: ArrayBuffer): { text: string; encoding: string } {
  const bytes = new Uint8Array(buffer);
  if (bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
    return { text: new TextDecoder('utf-8').decode(bytes.subarray(3)), encoding: 'UTF-8 BOM' };
  }
  if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe) {
    return { text: new TextDecoder('utf-16le').decode(bytes.subarray(2)), encoding: 'UTF-16LE' };
  }
  if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
    return { text: new TextDecoder('utf-16be').decode(bytes.subarray(2)), encoding: 'UTF-16BE' };
  }

  try {
    const utf8 = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    return { text: utf8, encoding: 'UTF-8' };
  } catch {
    try {
      const tis = new TextDecoder('windows-874').decode(bytes);
      return { text: tis, encoding: 'TIS-620 / Windows-874' };
    } catch {
      return { text: new TextDecoder('utf-8').decode(bytes), encoding: 'UTF-8' };
    }
  }
}

function parseDelimitedLineAware(rawText: string, delimiter: string): string[][] {
  const text = rawText.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const next = text[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(cell);
      cell = '';
    } else if (ch === '\r' && next === '\n') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
      i++;
    } else if (ch === '\n' || ch === '\r') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }

  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }

  return rows.filter((r) => r.some((c) => c.trim().length > 0));
}

function parseMarkdownTableLines(lines: string[]): string[][] {
  const tableRows: string[][] = [];
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed.includes('|')) continue;
    // Skip divider lines like | --- | :---: |
    if (/^\|?[\s:|-]+\|?$/.test(trimmed) && trimmed.includes('-')) continue;
    const stripped = trimmed.replace(/^\|/, '').replace(/\|$/, '');
    const cells = stripped.split('|').map((c) => c.trim());
    if (cells.length >= 2) {
      tableRows.push(cells);
    }
  }
  return tableRows;
}

function parseLooseTextLinesToMatrix(lines: string[]): string[][] {
  const cleaned = lines.map((l) => l.trim()).filter((l) => l.length > 0);
  if (cleaned.length === 0) return [];

  // Check if tabs or multi-spaces form columns across lines
  const multiSpaceCount = cleaned.filter((l) => /\s{2,}/.test(l)).length;
  if (multiSpaceCount >= Math.max(2, Math.floor(cleaned.length * 0.3))) {
    return cleaned.map((l) => l.split(/\t+|\s{2,}/).map((c) => c.trim()));
  }

  // Fallback: extract itemNo, project title, and trailing currency amount per line
  const rows: string[][] = [['ที่', 'โครงการ / กิจกรรม', 'งบประมาณ']];
  cleaned.forEach((line, idx) => {
    let working = line.replace(/^[-•*]\s*/, '').trim();
    let itemNo = '';
    const numMatch = working.match(/^(\d+(?:\.\d+)*)[.)]?\s+(.+)$/);
    if (numMatch) {
      itemNo = numMatch[1];
      working = numMatch[2].trim();
    }

    let amount = '';
    const amtMatch = working.match(
      /^(.*?)\s+([\d,๐-๙]+(?:\.\d{1,2})?(?:\.-)?)\s*(?:ล้านบาท|ล้าน|ลบ\.?|พันบาท|พัน|บาท|฿)?$/
    );
    if (amtMatch && amtMatch[1].trim().length > 2) {
      working = amtMatch[1].trim();
      amount = amtMatch[2];
    }

    if (working.length > 1) {
      rows.push([itemNo || String(idx + 1), working, amount]);
    }
  });

  return rows.length > 1 ? rows : [];
}

function parseSmartTextToMatrix(text: string): { matrix: string[][]; note: string } {
  const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length === 0) return { matrix: [], note: 'Empty text' };

  // Markdown pipe table check
  const pipeLines = lines.filter((l) => (l.match(/\|/g) || []).length >= 2);
  if (pipeLines.length >= 2) {
    const mdRows = parseMarkdownTableLines(lines);
    if (mdRows.length >= 2) {
      return { matrix: mdRows, note: 'Markdown Table' };
    }
  }

  // Score candidate delimiters
  const candidates = [',', '\t', ';', '|'];
  let bestDelim = ',';
  let bestScore = 0;

  for (const delim of candidates) {
    const sample = parseDelimitedLineAware(lines.slice(0, 15).join('\n'), delim);
    if (sample.length === 0) continue;
    const widths = sample.map((r) => r.length).filter((w) => w > 1);
    if (widths.length === 0) continue;
    const avgWidth = widths.reduce((a, b) => a + b, 0) / widths.length;
    const score = widths.length * avgWidth;
    if (score > bestScore) {
      bestScore = score;
      bestDelim = delim;
    }
  }

  if (bestScore > 0) {
    const matrix = parseDelimitedLineAware(text, bestDelim);
    if (matrix.length > 0 && Math.max(...matrix.map((r) => r.length)) > 1) {
      const labelMap: Record<string, string> = {
        ',': 'CSV',
        '\t': 'TSV (Tab)',
        ';': 'CSV (Semicolon)',
        '|': 'Pipe Delimited',
      };
      return { matrix, note: labelMap[bestDelim] || 'Delimited Text' };
    }
  }

  return { matrix: parseLooseTextLinesToMatrix(lines), note: 'Text Lines' };
}

function cleanThaiExtractedText(text: string): string {
  return (text || '')
    .replace(/\u200B/g, '')
    .replace(/\s+([\u0E31\u0E34-\u0E3A\u0E47-\u0E4E])/g, '$1')
    .replace(/\s*\n+\s*/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

function extractHtmlTables(html: string): ExtractedSource[] {
  const parser = new DOMParser();
  const doc = parser.parseFromString(html, 'text/html');
  const tables = Array.from(doc.querySelectorAll('table'));
  const sources: ExtractedSource[] = [];

  tables.forEach((table, idx) => {
    const grid: string[][] = [];
    const occupied: boolean[][] = [];
    const rows = Array.from(table.querySelectorAll('tr'));

    rows.forEach((tr, rIdx) => {
      if (!grid[rIdx]) grid[rIdx] = [];
      if (!occupied[rIdx]) occupied[rIdx] = [];

      const cells = Array.from(tr.querySelectorAll('th, td'));
      let cIdx = 0;

      for (const cell of cells) {
        while (occupied[rIdx][cIdx]) cIdx++;
        const text = cleanThaiExtractedText(cell.textContent || '');
        const colspan = Math.max(1, parseInt(cell.getAttribute('colspan') || '1', 10) || 1);
        const rowspan = Math.max(1, parseInt(cell.getAttribute('rowspan') || '1', 10) || 1);
        const isNumericText = /^[-+]?[\d,.๐-๙]+(?:\s*(?:บาท|%|ลบ\.?))?$/.test(text);

        for (let rs = 0; rs < rowspan; rs++) {
          const targetRow = rIdx + rs;
          if (!grid[targetRow]) grid[targetRow] = [];
          if (!occupied[targetRow]) occupied[targetRow] = [];
          for (let cs = 0; cs < colspan; cs++) {
            const targetCol = cIdx + cs;
            occupied[targetRow][targetCol] = true;
            // Propagate merged header/category text downward/across without duplicating numeric amounts
            if (rs === 0 && cs === 0) {
              grid[targetRow][targetCol] = text;
            } else if (!isNumericText && (rIdx <= 3 || rs > 0)) {
              grid[targetRow][targetCol] = rs > 0 && cs === 0 ? text : grid[targetRow][targetCol] || '';
            } else {
              grid[targetRow][targetCol] = grid[targetRow][targetCol] || '';
            }
          }
        }
        cIdx += colspan;
      }
    });

    const maxCols = grid.reduce((m, r) => Math.max(m, r.length), 0);
    const matrix = grid
      .map((r) => {
        const padded = Array.from({ length: maxCols }, (_, i) => (r[i] ?? '').trim());
        return padded;
      })
      .filter((row) => row.some((v) => v.length > 0));

    if (matrix.length >= 2) {
      sources.push({
        id: `html-table-${idx + 1}`,
        label: `ตารางที่ ${idx + 1} (${matrix.length} แถว)`,
        matrix,
      });
    }
  });

  if (sources.length === 0) {
    const plainText = (doc.body?.textContent || '').trim();
    if (plainText) {
      const parsed = parseSmartTextToMatrix(plainText);
      if (parsed.matrix.length > 0) {
        sources.push({
          id: 'html-text',
          label: `เนื้อหาเอกสาร (${parsed.matrix.length} แถว)`,
          matrix: parsed.matrix,
        });
      }
    }
  }

  return sources;
}

function formatExcelCellValue(val: unknown): string {
  if (val === null || val === undefined) return '';
  if (val instanceof Date && !Number.isNaN(val.getTime())) {
    const d = String(val.getDate()).padStart(2, '0');
    const m = String(val.getMonth() + 1).padStart(2, '0');
    const be = val.getFullYear() + 543;
    return `${d}/${m}/${be}`;
  }
  if (typeof val === 'number') {
    return Number.isFinite(val) ? String(val) : '';
  }
  if (typeof val === 'boolean') {
    return val ? 'TRUE' : 'FALSE';
  }
  return toArabicDigits(String(val)).replace(/\r\n/g, '\n').trim();
}

function extractSpreadsheetSources(buffer: ArrayBuffer, ext: string): ExtractedSource[] {
  const wb = XLSX.read(buffer, { type: 'array', cellDates: true });
  const sources: ExtractedSource[] = [];

  for (const sheetName of wb.SheetNames) {
    const sheet = wb.Sheets[sheetName];
    if (!sheet || !sheet['!ref']) continue;

    const range = XLSX.utils.decode_range(sheet['!ref']);
    const rowCount = range.e.r - range.s.r + 1;
    const colCount = range.e.c - range.s.c + 1;
    if (rowCount <= 0 || colCount <= 0) continue;

    const grid: string[][] = Array.from({ length: rowCount }, () =>
      Array.from({ length: colCount }, () => '')
    );

    for (let r = range.s.r; r <= range.e.r; r++) {
      for (let c = range.s.c; c <= range.e.c; c++) {
        const addr = XLSX.utils.encode_cell({ r, c });
        const cell = sheet[addr] as XLSX.CellObject | undefined;
        if (!cell) continue;

        let formatted = '';
        if (cell.v instanceof Date) {
          formatted = formatExcelCellValue(cell.v);
        } else if (cell.t === 'n' && typeof cell.v === 'number') {
          // Preserve date/percentage formatted strings so they are not misread as Baht decimals
          if (cell.w && (/\d+[./-]\d+[./-]\d+/.test(cell.w) || cell.w.includes('%'))) {
            formatted = toArabicDigits(cell.w).trim();
          } else {
            formatted = Number.isFinite(cell.v) ? String(cell.v) : '';
          }
        } else if (cell.w !== undefined && cell.w !== '') {
          formatted = toArabicDigits(String(cell.w)).replace(/\r\n/g, '\n').trim();
        } else if (cell.v !== undefined) {
          formatted = formatExcelCellValue(cell.v);
        }

        grid[r - range.s.r][c - range.s.c] = formatted;
      }
    }

    // Propagate merged header / text-label cells cleanly without duplicating numeric budgets
    const merges = sheet['!merges'] || [];
    for (const merge of merges) {
      const topR = merge.s.r - range.s.r;
      const topC = merge.s.c - range.s.c;
      if (topR < 0 || topC < 0 || topR >= rowCount || topC >= colCount) continue;
      const anchorVal = (grid[topR][topC] || '').trim();
      if (!anchorVal) continue;
      const isNumericAnchor = /^[-+]?[\d,.]+(?:\s*(?:บาท|%|ลบ\.?))?$/.test(anchorVal);

      for (let r = merge.s.r; r <= merge.e.r; r++) {
        for (let c = merge.s.c; c <= merge.e.c; c++) {
          const rr = r - range.s.r;
          const cc = c - range.s.c;
          if (rr < 0 || cc < 0 || rr >= rowCount || cc >= colCount) continue;
          if (rr === topR && cc === topC) continue;
          if (grid[rr][cc]) continue;
          // Fill header rows or vertical text group merges (e.g., merged unit/project columns)
          if (!isNumericAnchor && (rr <= 10 || cc === topC)) {
            grid[rr][cc] = anchorVal;
          }
        }
      }
    }

    const matrix = grid.filter((row) => row.some((cell) => cell.length > 0));
    if (matrix.length >= 1) {
      sources.push({
        id: `sheet-${sheetName}`,
        label: `${sheetName} (${matrix.length} แถว)`,
        matrix,
      });
    }
  }

  // Handle .xls/.xml files that are actually HTML exports
  if (sources.length === 0 && (ext === 'xls' || ext === 'xml')) {
    const { text } = decodeTextSmart(buffer);
    if (/<table|<html/i.test(text)) {
      return extractHtmlTables(text);
    }
  }

  return sources;
}

async function extractDocxSources(buffer: ArrayBuffer): Promise<ExtractedSource[]> {
  const result = await mammoth.convertToHtml({ arrayBuffer: buffer });
  const sources = extractHtmlTables(result.value);
  if (sources.length > 0) return sources;

  const textRes = await mammoth.extractRawText({ arrayBuffer: buffer });
  const lines = textRes.value.split(/\r?\n/).filter((l) => l.trim().length > 0);
  const matrix = parseLooseTextLinesToMatrix(lines);
  return matrix.length > 0
    ? [{ id: 'docx-text', label: `เนื้อหา Word (${matrix.length} แถว)`, matrix }]
    : [];
}

async function extractPdfSources(buffer: ArrayBuffer): Promise<ExtractedSource[]> {
  const loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(buffer) });
  const pdf = await loadingTask.promise;

  interface PdfSpanCell {
    text: string;
    x: number;
    endX: number;
  }

  const rawLineSpans: PdfSpanCell[][] = [];
  const allPlainLines: string[] = [];

  for (let p = 1; p <= pdf.numPages; p++) {
    const page = await pdf.getPage(p);
    const content = await page.getTextContent();

    interface PdfItem {
      str: string;
      x: number;
      y: number;
      width: number;
    }

    const items: PdfItem[] = [];
    for (const raw of content.items) {
      if ('str' in raw && raw.str.trim()) {
        items.push({
          str: raw.str,
          x: raw.transform[4] ?? 0,
          y: raw.transform[5] ?? 0,
          width: raw.width ?? 0,
        });
      }
    }

    // Sort top-to-bottom (higher Y first in PDF space), then left-to-right
    items.sort((a, b) => b.y - a.y || a.x - b.x);

    const lineBuckets: PdfItem[][] = [];
    for (const item of items) {
      const bucket = lineBuckets.find((b) => Math.abs(b[0].y - item.y) <= 4.5);
      if (bucket) {
        bucket.push(item);
      } else {
        lineBuckets.push([item]);
      }
    }

    for (const bucket of lineBuckets) {
      bucket.sort((a, b) => a.x - b.x);
      const spans: PdfSpanCell[] = [];
      let currentText = '';
      let currentStartX = 0;
      let lastEnd = -1;

      for (const token of bucket) {
        if (lastEnd === -1) {
          currentText = token.str;
          currentStartX = token.x;
        } else {
          const gap = token.x - lastEnd;
          if (gap > 12) {
            const cleaned = cleanThaiExtractedText(currentText);
            if (cleaned) {
              spans.push({ text: cleaned, x: currentStartX, endX: lastEnd });
            }
            currentText = token.str;
            currentStartX = token.x;
          } else if (gap > 2.2) {
            currentText += ` ${token.str}`;
          } else {
            currentText += token.str;
          }
        }
        lastEnd = token.x + token.width;
      }

      const tailCleaned = cleanThaiExtractedText(currentText);
      if (tailCleaned) {
        spans.push({ text: tailCleaned, x: currentStartX, endX: lastEnd });
      }

      if (spans.length > 0) {
        rawLineSpans.push(spans);
        allPlainLines.push(spans.map((s) => s.text).join(' '));
      }
    }
  }

  // Cluster column X anchors from multi-cell lines so sparse PDF rows align into the right column
  const multiCellRows = rawLineSpans.filter((r) => r.length >= 3);
  if (multiCellRows.length >= 2) {
    const anchors: number[] = [];
    const allX = multiCellRows.flatMap((r) => r.map((s) => s.x)).sort((a, b) => a - b);
    for (const x of allX) {
      const existing = anchors.find((ax) => Math.abs(ax - x) <= 22);
      if (!existing) {
        anchors.push(x);
      }
    }
    anchors.sort((a, b) => a - b);

    if (anchors.length >= 2 && anchors.length <= 20) {
      const alignedMatrix = rawLineSpans.map((spans) => {
        const row = Array.from({ length: anchors.length }, () => '');
        for (const span of spans) {
          let bestIdx = 0;
          let bestDist = Infinity;
          for (let i = 0; i < anchors.length; i++) {
            const dist = Math.abs(span.x - anchors[i]);
            if (dist < bestDist) {
              bestDist = dist;
              bestIdx = i;
            }
          }
          row[bestIdx] = row[bestIdx] ? `${row[bestIdx]} ${span.text}` : span.text;
        }
        return row;
      });

      return [
        {
          id: 'pdf-table',
          label: `ข้อมูลจาก PDF (${pdf.numPages} หน้า · ${alignedMatrix.length} แถว)`,
          matrix: alignedMatrix,
        },
      ];
    }
  }

  const maxCols = rawLineSpans.reduce((m, r) => Math.max(m, r.length), 0);
  if (maxCols >= 2 && rawLineSpans.length >= 2) {
    const normalized = rawLineSpans.map((spans) => {
      const copy = spans.map((s) => s.text);
      while (copy.length < maxCols) copy.push('');
      return copy;
    });
    return [
      {
        id: 'pdf-table',
        label: `ข้อมูลจาก PDF (${pdf.numPages} หน้า · ${normalized.length} แถว)`,
        matrix: normalized,
      },
    ];
  }

  const fallbackMatrix = parseLooseTextLinesToMatrix(allPlainLines);
  return fallbackMatrix.length > 0
    ? [
        {
          id: 'pdf-lines',
          label: `ข้อความจาก PDF (${pdf.numPages} หน้า · ${fallbackMatrix.length} แถว)`,
          matrix: fallbackMatrix,
        },
      ]
    : [];
}

function extractJsonSources(text: string): ExtractedSource[] {
  const parsed = JSON.parse(text) as unknown;

  // Case 1: App backup object { records: [...], ceilings?: [...] }
  if (
    parsed &&
    typeof parsed === 'object' &&
    !Array.isArray(parsed) &&
    'records' in parsed &&
    Array.isArray((parsed as { records: unknown }).records)
  ) {
    const obj = parsed as { records: Record<string, unknown>[]; ceilings?: BudgetCeiling[] };
    const normalized = normalizeJsonObjectsToRecords(obj.records);
    if (normalized.records.length > 0) {
      return [
        {
          id: 'json-backup',
          label: `ไฟล์สำรองระบบ JSON (${normalized.records.length} รายการ)`,
          matrix: normalized.matrix,
          directRecords: normalized.records,
          directCeilings: Array.isArray(obj.ceilings) ? obj.ceilings : undefined,
        },
      ];
    }
  }

  // Case 2: Wrapper object { data / items / rows / projects / plans / result: [...] } or single record
  let arrayData: unknown[] | null = Array.isArray(parsed) ? parsed : null;
  if (!arrayData && parsed && typeof parsed === 'object') {
    const rec = parsed as Record<string, unknown>;
    for (const key of ['data', 'items', 'rows', 'projects', 'plans', 'records', 'result']) {
      if (Array.isArray(rec[key])) {
        arrayData = rec[key] as unknown[];
        break;
      }
    }
    if (!arrayData && ('title' in rec || 'โครงการ' in rec || 'plannedAmount' in rec)) {
      arrayData = [rec];
    }
  }

  if (!arrayData || arrayData.length === 0) return [];

  // Case 2a: 2D string array
  if (Array.isArray(arrayData[0])) {
    const matrix = (arrayData as unknown[][]).map((row) =>
      row.map((cell) => (cell === null || cell === undefined ? '' : String(cell).trim()))
    );
    return [{ id: 'json-matrix', label: `ตาราง JSON (${matrix.length} แถว)`, matrix }];
  }

  // Case 2b: Array of objects
  const objects = arrayData.filter(
    (x): x is Record<string, unknown> => Boolean(x && typeof x === 'object' && !Array.isArray(x))
  );
  if (objects.length === 0) return [];

  const normalized = normalizeJsonObjectsToRecords(objects);
  if (normalized.records.length > 0) {
    return [
      {
        id: 'json-objects-direct',
        label: `ข้อมูล JSON (${normalized.records.length} รายการ)`,
        matrix: normalized.matrix,
        directRecords: normalized.records,
      },
    ];
  }

  return [{ id: 'json-objects', label: `ข้อมูล JSON (${objects.length} รายการ)`, matrix: normalized.matrix }];
}

function normalizeJsonObjectsToRecords(objects: Record<string, unknown>[]): {
  records: BudgetRecord[];
  matrix: string[][];
} {
  const keys = Array.from(new Set(objects.flatMap((o) => Object.keys(o))));
  const matrix: string[][] = [
    keys,
    ...objects.map((o) =>
      keys.map((k) => {
        const v = o[k];
        if (v === null || v === undefined) return '';
        if (typeof v === 'boolean') return v ? 'TRUE' : 'FALSE';
        if (typeof v === 'object') return JSON.stringify(v);
        return String(v).trim();
      })
    ),
  ];

  const isFullSchema =
    objects.length > 0 &&
    objects.every(
      (o) => typeof o.title === 'string' && ('plannedAmount' in o || 'disbursedAmount' in o)
    );

  if (!isFullSchema) {
    return { records: [], matrix };
  }

  const now = new Date().toISOString();
  const records: BudgetRecord[] = objects.map((o, idx) => {
    const rawUnitName = typeof o.unitName === 'string' ? o.unitName : '';
    const resolvedUnit = rawUnitName
      ? resolveUnitByLabel(rawUnitName, DEFAULT_UNITS)
      : DEFAULT_UNITS.find((u) => u.id === o.unitId) || DEFAULT_UNITS[0];

    const rawPlanned =
      typeof o.plannedAmount === 'number'
        ? roundCurrency(o.plannedAmount)
        : parseAmount(String(o.plannedAmount ?? '0'));
    const rawDisbursed =
      typeof o.disbursedAmount === 'number'
        ? roundCurrency(o.disbursedAmount)
        : parseAmount(String(o.disbursedAmount ?? '0'));
    const hasRemainingJson = 'remainingAmount' in o && o.remainingAmount !== undefined && o.remainingAmount !== null && String(o.remainingAmount).trim() !== '';
    const rawRemaining =
      typeof o.remainingAmount === 'number'
        ? roundCurrency(o.remainingAmount)
        : parseAmount(String(o.remainingAmount ?? '0'));

    const plannedAmt =
      rawPlanned > 0
        ? rawPlanned
        : hasRemainingJson
          ? roundCurrency(Math.max(0, rawDisbursed) + Math.max(0, rawRemaining))
          : Math.max(0, rawDisbursed);
    const disbursedAmt =
      rawDisbursed > 0
        ? rawDisbursed
        : hasRemainingJson && rawPlanned > 0 && rawRemaining <= rawPlanned && String(o.disbursedAmount ?? '').trim() === ''
          ? roundCurrency(rawPlanned - rawRemaining)
          : Math.max(0, rawDisbursed);

    const rawTrackingStage =
      typeof o.trackingStage === 'string' ? mapLegacyStage(o.trackingStage) : undefined;
    const rawRisk =
      typeof o.riskLevel === 'string' &&
      PROJECT_RISK_LEVELS.includes(o.riskLevel as ProjectRiskLevel)
        ? (o.riskLevel as ProjectRiskLevel)
        : undefined;

    const baseRec: BudgetRecord = {
      id: typeof o.id === 'string' && o.id ? o.id : `imp-json-${idx + 1}`,
      fiscalYear: (typeof o.fiscalYear === 'string'
        ? toArabicDigits(o.fiscalYear)
        : '2570') as FiscalYear,
      unitId: resolvedUnit.id,
      unitName: resolvedUnit.name,
      planCode: typeof o.planCode === 'string' ? o.planCode : `IMP-${idx + 1}`,
      title: String(o.title || ''),
      category: (typeof o.category === 'string'
        ? o.category
        : 'ค่าตอบแทน / ค่าเบี้ยประชุม / ค่าใช้สอย') as ExpenseCategory,
      recordType:
        o.recordType === 'เบิกจ่ายจริง' ? 'เบิกจ่ายจริง' : 'งบจัดสรร / แผนงบ',
      plannedAmount: Number.isFinite(plannedAmt) ? plannedAmt : 0,
      disbursedAmount: Number.isFinite(disbursedAmt) ? disbursedAmt : 0,
      status: RECORD_STATUS_OPTIONS.includes(o.status as RecordStatus)
        ? (o.status as RecordStatus)
        : 'วางแผน / รอดำเนินการ',
      actionDate:
        typeof o.actionDate === 'string'
          ? parseThaiShortDateToIso(o.actionDate, now.slice(0, 10))
          : now.slice(0, 10),
      documentRef: typeof o.documentRef === 'string' ? o.documentRef : '',
      note: typeof o.note === 'string' ? o.note : '',
      updatedAt: typeof o.updatedAt === 'string' ? o.updatedAt : now,
      budgetSection: typeof o.budgetSection === 'string' ? o.budgetSection : undefined,
      outputName: typeof o.outputName === 'string' ? o.outputName : undefined,
      itemNo: typeof o.itemNo === 'string' ? toArabicDigits(o.itemNo) : undefined,
      parentTitle: typeof o.parentTitle === 'string' ? o.parentTitle : undefined,
      venue: typeof o.venue === 'string' ? o.venue : undefined,
      isCompleted: typeof o.isCompleted === 'boolean' ? o.isCompleted : undefined,
      approvalStatus: typeof o.approvalStatus === 'string' ? o.approvalStatus : undefined,
      sentFromPlanDate:
        typeof o.sentFromPlanDate === 'string' ? o.sentFromPlanDate : undefined,
      targetQuarter:
        typeof o.targetQuarter === 'string'
          ? normalizeQuarterLabel(o.targetQuarter)
          : undefined,
      scheduleText: typeof o.scheduleText === 'string' ? o.scheduleText : undefined,
      targetGroup: typeof o.targetGroup === 'string' ? o.targetGroup : undefined,
      outcomeSummary: typeof o.outcomeSummary === 'string' ? o.outcomeSummary : undefined,
      receivedDate: typeof o.receivedDate === 'string' ? o.receivedDate : undefined,
      keyIssue: typeof o.keyIssue === 'string' ? o.keyIssue : undefined,
      nextStep: typeof o.nextStep === 'string' ? o.nextStep : undefined,
      dataAsOf: typeof o.dataAsOf === 'string' ? o.dataAsOf : undefined,
      trackingStage: rawTrackingStage,
      progressPct: typeof o.progressPct === 'number' ? o.progressPct : undefined,
      riskLevel: rawRisk,
      executiveNote: typeof o.executiveNote === 'string' ? o.executiveNote : undefined,
    };

    const resolved = resolveTrackingDetails(baseRec);
    return {
      ...baseRec,
      trackingStage: baseRec.trackingStage ?? resolved.stage,
      progressPct: baseRec.progressPct ?? resolved.progressPct,
      riskLevel: baseRec.riskLevel ?? resolved.riskLevel,
    };
  });

  return { records, matrix };
}

function stripRtfControlWords(rtf: string): string {
  return rtf
    .replace(/\{\\([^{}]*)\}/g, '')
    .replace(/\\par[d]?/g, '\n')
    .replace(/\\tab/g, '\t')
    .replace(/\\[a-z]+-?\d*\s?/gi, '')
    .replace(/[{}]/g, '')
    .trim();
}

export async function extractFileSources(file: File): Promise<ExtractedImportData> {
  const name = file.name || 'uploaded-file';
  const ext = name.includes('.') ? name.split('.').pop()!.toLowerCase() : '';
  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);

  const isPdfMagic =
    bytes.length >= 4 &&
    bytes[0] === 0x25 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x44 &&
    bytes[3] === 0x46; // %PDF
  const isZipMagic = bytes.length >= 2 && bytes[0] === 0x50 && bytes[1] === 0x4b; // PK
  const isOleMagic =
    bytes.length >= 4 &&
    bytes[0] === 0xd0 &&
    bytes[1] === 0xcf &&
    bytes[2] === 0x11 &&
    bytes[3] === 0xe0;

  if (ext === 'pdf' || isPdfMagic) {
    const sources = await extractPdfSources(buffer);
    return { fileName: name, detectedFormat: 'PDF Document (.pdf)', sources };
  }

  if (ext === 'docx') {
    const sources = await extractDocxSources(buffer);
    return { fileName: name, detectedFormat: 'Word Document (.docx)', sources };
  }

  if (
    ['xlsx', 'xls', 'xlsm', 'xlsb', 'ods', 'fods', 'numbers', 'slk', 'dif', 'dbf'].includes(ext) ||
    isOleMagic
  ) {
    const sources = extractSpreadsheetSources(buffer, ext);
    return {
      fileName: name,
      detectedFormat: ext === 'ods' ? 'OpenDocument Spreadsheet (.ods)' : `Excel (.${ext || 'xls'})`,
      sources,
    };
  }

  if (ext === 'json') {
    const { text } = decodeTextSmart(buffer);
    const sources = extractJsonSources(text);
    return { fileName: name, detectedFormat: 'JSON (.json)', sources };
  }

  if (['html', 'htm', 'xhtml', 'mht', 'mhtml'].includes(ext)) {
    const { text, encoding } = decodeTextSmart(buffer);
    const sources = extractHtmlTables(text);
    return { fileName: name, detectedFormat: `HTML Table (${encoding})`, sources };
  }

  // Unknown ZIP file (could be .xlsx or .docx renamed)
  if (isZipMagic) {
    try {
      const xlsxSources = extractSpreadsheetSources(buffer, 'xlsx');
      if (xlsxSources.length > 0) {
        return { fileName: name, detectedFormat: 'Spreadsheet (ZIP)', sources: xlsxSources };
      }
    } catch {
      // try docx next
    }
    try {
      const docxSources = await extractDocxSources(buffer);
      if (docxSources.length > 0) {
        return { fileName: name, detectedFormat: 'Word Document (ZIP)', sources: docxSources };
      }
    } catch {
      // fall through
    }
  }

  // Text-based formats (.csv, .tsv, .txt, .md, .rtf, .xml, or any other text file)
  const { text: rawDecoded, encoding } = decodeTextSmart(buffer);
  const trimmed = rawDecoded.trim();

  if (ext === 'json' || trimmed.startsWith('{') || trimmed.startsWith('[')) {
    try {
      const jsonSources = extractJsonSources(trimmed);
      if (jsonSources.length > 0) {
        return { fileName: name, detectedFormat: `JSON (${encoding})`, sources: jsonSources };
      }
    } catch {
      // not valid JSON, fall back to text parser
    }
  }

  if (trimmed.startsWith('<html') || trimmed.startsWith('<!doctype') || /<table[\s>]/i.test(trimmed)) {
    const htmlSources = extractHtmlTables(rawDecoded);
    if (htmlSources.length > 0) {
      return { fileName: name, detectedFormat: `HTML / XML Table (${encoding})`, sources: htmlSources };
    }
  }

  if (ext === 'xml' || trimmed.startsWith('<?xml')) {
    try {
      const xmlSources = extractSpreadsheetSources(buffer, 'xml');
      if (xmlSources.length > 0) {
        return { fileName: name, detectedFormat: 'XML Spreadsheet', sources: xmlSources };
      }
    } catch {
      // fallback to text
    }
  }

  const normalizedText =
    ext === 'rtf' || trimmed.startsWith('{\\rtf') ? stripRtfControlWords(rawDecoded) : rawDecoded;

  const { matrix, note } = parseSmartTextToMatrix(normalizedText);
  return {
    fileName: name,
    detectedFormat: `${note} (${encoding})`,
    sources:
      matrix.length > 0
        ? [{ id: 'text-source', label: `ตารางข้อมูล (${matrix.length} แถว)`, matrix }]
        : [],
  };
}

export function detectHeaderRowIndex(matrix: string[][]): number {
  if (matrix.length === 0) return 0;
  const keywords = [
    'โครงการ',
    'กิจกรรม',
    'รายการ',
    'กลุ่มงาน',
    'หน่วยงาน',
    'งบประมาณ',
    'จัดสรร',
    'จำนวนเงิน',
    'เบิกจ่าย',
    'ใช้จ่าย',
    'คงเหลือ',
    'เหลือจ่าย',
    'สถานที่',
    'ไตรมาส',
    'สถานะ',
    'project',
    'budget',
    'disbursed',
    'remaining',
    'unit',
    'title',
    'amount',
  ];

  let bestRow = 0;
  let bestScore = -1;

  for (let r = 0; r < Math.min(matrix.length, 15); r++) {
    const cells = matrix[r].map((c) => (c || '').trim().toLowerCase());
    const nonEmpty = cells.filter((c) => c.length > 0).length;
    if (nonEmpty === 0) continue;
    let kwHits = 0;
    for (const c of cells) {
      if (keywords.some((kw) => c.includes(kw))) kwHits++;
    }
    const score = kwHits * 10 + nonEmpty;
    if (score > bestScore) {
      bestScore = score;
      bestRow = r;
    }
  }

  return bestRow;
}

export function suggestColumnMapping(headers: string[]): ColumnMapping {
  const norm = headers.map((h) => (h || '').replace(/\s+/g, ' ').trim().toLowerCase());
  const mapping: ColumnMapping = {};

  const pick = (field: ImportColumnField, matchers: Array<(h: string) => boolean>) => {
    for (const m of matchers) {
      const idx = norm.findIndex((h, i) => !Object.values(mapping).includes(i) && m(h));
      if (idx !== -1) {
        mapping[field] = idx;
        return;
      }
    }
  };

  pick('parentTitle', [(h) => h.includes('โครงการหลัก'), (h) => h.includes('parent')]);
  pick('title', [
    (h) => h === 'โครงการ',
    (h) => h.includes('แผนงานงบประมาณ') || h.includes('โครงการ / กิจกรรม') || h.includes('ชื่อโครงการ') || h.includes('ชื่อกิจกรรม'),
    (h) => h.includes('โครงการ') && !h.includes('ขออนุมัติ'),
    (h) => h.includes('กิจกรรม') || h.includes('รายการ') || h.includes('project') || h.includes('title') || h.includes('activity') || h.includes('name'),
  ]);
  pick('unitName', [
    (h) => h.includes('กลุ่มงาน') && !h.includes('รับคืน'),
    (h) => h.includes('หน่วยงาน') || h.includes('สังกัด') || h.includes('ผู้รับผิดชอบ') || h.includes('unit') || h.includes('department') || h.includes('division'),
  ]);
  pick('disbursedAmount', [
    (h) =>
      !isPercentHeader(h) &&
      !isRemainingHeader(h) &&
      !isTitleLikeHeader(h) &&
      (h.includes('เบิกจ่ายจริง') ||
        h.includes('ยอดเบิกจ่าย') ||
        h === 'เบิกจ่าย' ||
        h === 'ใช้จ่าย' ||
        h === 'งบเบิกจ่าย' ||
        h === 'งบประมาณเบิกจ่าย'),
    (h) =>
      !isPercentHeader(h) &&
      !isRemainingHeader(h) &&
      !isTitleLikeHeader(h) &&
      (isDisbursedHeader(h) || h === 'actual'),
  ]);
  pick('remainingAmount', [
    (h) =>
      !isPercentHeader(h) &&
      !isTitleLikeHeader(h) &&
      (h.includes('งบประมาณคงเหลือ') ||
        h.includes('งบคงเหลือ') ||
        h.includes('ยอดคงเหลือ') ||
        h === 'คงเหลือ'),
    (h) => !isPercentHeader(h) && !isTitleLikeHeader(h) && isRemainingHeader(h),
  ]);
  pick('plannedAmount', [
    (h) =>
      !isPercentHeader(h) &&
      !isDisbursedHeader(h) &&
      !isRemainingHeader(h) &&
      !isTitleLikeHeader(h) &&
      (h.includes('งบประมาณตามแผน') ||
        h.includes('งบจัดสรร/แผนงบ') ||
        h === 'งบประมาณ' ||
        h === 'งบประมาณ (บาท)'),
    (h) =>
      !isPercentHeader(h) &&
      !isDisbursedHeader(h) &&
      !isRemainingHeader(h) &&
      !isTitleLikeHeader(h) &&
      (h.includes('งบประมาณ') ||
        h.includes('แผนงบ') ||
        h.includes('วงเงิน') ||
        h.includes('จัดสรร') ||
        h.includes('ตั้งต้น') ||
        h.includes('จำนวนเงิน') ||
        h.includes('budget') ||
        h.includes('planned') ||
        h.includes('amount')),
  ]);
  pick('itemNo', [
    (h) => h === 'ที่' || h.startsWith('ที่/') || h.includes('ลำดับ') || h === 'ข้อ' || h === 'no' || h === 'item',
  ]);
  pick('approvalStatus', [
    (h) => h.includes('สถานะปัจจุบัน') || h.includes('ขออนุมัติ') || h.includes('approval'),
  ]);
  pick('receivedDate', [(h) => h.includes('วันที่รับเรื่อง') || h.includes('รับเรื่อง')]);
  pick('keyIssue', [(h) => h.includes('ประเด็นสำคัญ') || h.includes('ประเด็น') || h.includes('issue')]);
  pick('nextStep', [(h) => h.includes('ขั้นตอนต่อไป') || h.includes('next step')]);
  pick('budgetSection', [(h) => h.includes('หมวดงบ') || h.includes('ประเภทงบ') || h === 'section']);
  pick('outputName', [(h) => h.includes('ผลผลิต') || h.includes('ยุทธศาสตร์') || h.includes('output')]);
  pick('venue', [(h) => h.includes('สถานที่') || h.includes('พื้นที่') || h.includes('venue') || h.includes('location')]);
  pick('isCompleted', [(h) => h.includes('ดำเนินการเรียบร้อย') || h.includes('แล้วเสร็จ') || h.includes('completed') || h.includes('done')]);
  pick('sentFromPlanDate', [(h) => h.includes('ปสผ') || h.includes('ออกจาก')]);
  pick('targetQuarter', [(h) => h.includes('ไตรมาส') || h.includes('quarter')]);
  pick('scheduleText', [(h) => h.includes('กำหนดดำเนินการ') || h.includes('วัน/เดือน/ปี') || h.includes('ระยะเวลา') || h.includes('schedule')]);
  pick('targetGroup', [(h) => h.includes('กลุ่มเป้าหมาย') || h.includes('เป้าหมาย') || h.includes('target')]);
  pick('outcomeSummary', [(h) => h.includes('ผลการดำเนินงาน') || h.includes('สรุปผล') || h.includes('หมายเหตุ') || h.includes('outcome') || h.includes('note')]);
  pick('status', [(h) => h.includes('สถานะการดำเนินงาน') || h === 'สถานะ' || h === 'status']);
  pick('actionDate', [(h) => h.includes('วันที่') || h === 'date']);
  pick('documentRef', [(h) => h.includes('เอกสาร') || h.includes('หลักฐาน') || h.includes('ลิงก์') || h.includes('url') || h.includes('ref')]);

  return mapping;
}

function normalizeIsoOrThaiDate(raw: string, fallbackIso: string): string {
  return parseThaiShortDateToIso(toArabicDigits(raw || '').trim(), fallbackIso);
}

function parseExplicitCompleted(raw: string, statusText: string): boolean {
  const up = toArabicDigits(raw || '').trim().toUpperCase();
  if (
    up === 'TRUE' ||
    up === 'YES' ||
    up === '1' ||
    up === 'ใช่' ||
    up.includes('เรียบร้อย') ||
    up.includes('เสร็จ') ||
    up === '✓'
  ) {
    return true;
  }
  if (
    statusText.includes('เรียบร้อย') ||
    statusText.includes('เบิกจ่ายแล้ว') ||
    statusText.includes('เสร็จสิ้น') ||
    statusText.includes('เสร็จสมบูรณ์')
  ) {
    return true;
  }
  return false;
}

function normalizeRecordStatus(raw: string, isCompleted: boolean): RecordStatus {
  const v = (raw || '').trim();
  if (RECORD_STATUS_OPTIONS.includes(v as RecordStatus)) {
    return v as RecordStatus;
  }
  if (v.includes('ชะลอ') || v.includes('ยกเลิก')) return 'ชะลอ/ยกเลิก';
  if (v.includes('เบิกจ่ายแล้ว')) return 'เบิกจ่ายแล้ว';
  if (v.includes('เรียบร้อย') || v.includes('เสร็จสมบูรณ์') || v.includes('เสร็จสิ้น') || isCompleted) {
    return 'ดำเนินการเรียบร้อยแล้ว';
  }
  if (
    v.includes('ระหว่าง') ||
    v.includes('กำลัง') ||
    v.includes('เสนอ') ||
    v.includes('อพช') ||
    v.includes('ตรวจสอบ') ||
    v.includes('รับคืน') ||
    v.includes('แก้ไข') ||
    v.includes('อนุมัติ')
  ) {
    return 'อยู่ระหว่างดำเนินการ';
  }
  return 'วางแผน / รอดำเนินการ';
}

export interface BuildImportOptions {
  fiscalYear: FiscalYear;
  units?: DepartmentUnit[];
  mode: 'auto' | 'mapped';
  headerRowIndex?: number;
  mapping?: ColumnMapping;
}

export function isHierarchicalOperationalMatrix(matrix: string[][]): boolean {
  for (let r = 0; r < Math.min(matrix.length, 15); r++) {
    const cells = matrix[r].map((c) => (c || '').trim());
    const hasUnit = cells.some((h) => h.includes('กลุ่มงาน') || h.includes('หน่วยงาน'));
    const hasProj = cells.some((h) => h.includes('โครงการ') || h.includes('กิจกรรม'));
    const isAppExport =
      cells.some((h) => h.includes('งบประมาณตามแผน')) &&
      cells.some((h) => h.includes('เบิกจ่ายจริง'));
    if (hasUnit && hasProj && !isAppExport) {
      // Confirm there are hierarchical clues (section headers or sub-activities or ดำเนินการเรียบร้อย column)
      const hasCompletedCol = cells.some((h) => h.includes('ดำเนินการเรียบร้อย'));
      if (hasCompletedCol) return true;
    }
  }
  return false;
}

export function isApprovalStatusMatrix(matrix: string[][]): boolean {
  for (let r = 0; r < Math.min(matrix.length, 15); r++) {
    const cells = matrix[r].map((c) => (c || '').replace(/\s+/g, ' ').trim());
    const hasProj = cells.some(
      (h) => h.includes('โครงการ') || h.includes('แผนงานงบประมาณ') || h.includes('กิจกรรม')
    );
    const hasApprovalCols =
      cells.some((h) => h.includes('สถานะปัจจุบัน') || h.includes('วันที่รับเรื่อง')) &&
      cells.some((h) => h.includes('ประเด็นสำคัญ') || h.includes('ขั้นตอนต่อไป'));
    if (hasProj && hasApprovalCols) return true;
  }
  return false;
}

export function buildRecordsFromSource(
  source: ExtractedSource,
  options: BuildImportOptions
): {
  records: BudgetRecord[];
  ceilings: BudgetCeiling[];
  usedMode: 'json-backup' | 'cdd-approval-status' | 'cdd-hierarchical' | 'column-mapped';
} {
  const units = options.units || DEFAULT_UNITS;
  const { fiscalYear } = options;

  if (source.directRecords && source.directRecords.length > 0 && options.mode === 'auto') {
    return {
      records: source.directRecords.map((r) => ({ ...r, fiscalYear })),
      ceilings: source.directCeilings || [],
      usedMode: 'json-backup',
    };
  }

  const matrix = source.matrix;
  if (matrix.length < 2) {
    return { records: [], ceilings: [], usedMode: 'column-mapped' };
  }

  if (options.mode === 'auto' && isApprovalStatusMatrix(matrix)) {
    const approvalRecords = parseProjectApprovalStatusMatrix(matrix, fiscalYear, units);
    if (approvalRecords.length > 0) {
      return {
        records: approvalRecords,
        ceilings: [],
        usedMode: 'cdd-approval-status',
      };
    }
  }

  if (options.mode === 'auto' && isHierarchicalOperationalMatrix(matrix)) {
    const hierarchicalRecords = parseOperationalPlanMatrix(matrix, fiscalYear, units);
    if (hierarchicalRecords.length > 0) {
      return {
        records: hierarchicalRecords,
        ceilings: [],
        usedMode: 'cdd-hierarchical',
      };
    }
  }

  const headerIdx = options.headerRowIndex ?? detectHeaderRowIndex(matrix);
  const headers = matrix[headerIdx] || [];
  const mapping = options.mapping || suggestColumnMapping(headers);
  const now = new Date().toISOString();

  const getCell = (row: string[], field: ImportColumnField): string => {
    const idx = mapping[field];
    return idx !== undefined && idx >= 0 && idx < row.length ? (row[idx] || '').trim() : '';
  };

  const results: BudgetRecord[] = [];
  for (let i = headerIdx + 1; i < matrix.length; i++) {
    const row = matrix[i];
    if (!row || row.every((c) => !c || !c.trim())) continue;

    const joinedRow = row.map((c) => (c || '').trim()).filter(Boolean).join(' ');
    if (
      joinedRow.includes('ข้อมูล ณ วันที่') ||
      joinedRow.startsWith('หมายเหตุ') ||
      joinedRow.startsWith('สรุปกรอบงบประมาณ') ||
      joinedRow === 'รวมทั้งหมด'
    ) {
      continue;
    }

    const rawTitle = getCell(row, 'title').replace(/\s*\n+\s*/g, ' ').trim();
    const rawItem = toArabicDigits(getCell(row, 'itemNo'));
    const unitRaw = getCell(row, 'unitName');
    const plannedRawText = getCell(row, 'plannedAmount');
    const disbursedRawText = getCell(row, 'disbursedAmount');
    const remainingRawText = getCell(row, 'remainingAmount');
    const plannedAmt = parseAmount(plannedRawText);
    const disbursedRawAmt = parseAmount(disbursedRawText);
    const remainingRawAmt = parseAmount(remainingRawText);

    // Stop at exported footer summary block, skip any subtotal/total rows so numbers don't double-count
    if (rawTitle.startsWith('สรุปกรอบงบประมาณ') || rawItem.startsWith('สรุปกรอบงบประมาณ')) {
      break;
    }
    if (isSummaryTotalRow(rawItem, unitRaw, rawTitle)) {
      continue;
    }

    // Fallback: if no title column mapped, find longest non-numeric text cell in row
    const title =
      rawTitle ||
      row.find((c) => c.trim().length > 2 && !/^[\d,.\s๐-๙-]+$/.test(c.trim()))?.trim() ||
      '';
    if (!title || isSummaryTotalRow(title)) continue;

    // Skip pure section/output banner lines with 0 budget when mapping custom tables
    if (
      !rawItem &&
      !unitRaw &&
      plannedAmt === 0 &&
      disbursedRawAmt === 0 &&
      remainingRawAmt === 0
    ) {
      if (title.startsWith('งบ') || title.startsWith('ผลผลิตที่')) continue;
    }

    const resolvedUnit = unitRaw ? resolveUnitByLabel(unitRaw, units) : units[0];
    const budgetSection =
      getCell(row, 'budgetSection') || (title.includes('งบอบรม') ? 'งบฝึกอบรม' : 'งบดำเนินงาน');
    const outputName = getCell(row, 'outputName');
    const parentTitle = getCell(row, 'parentTitle');
    const venue = getCell(row, 'venue');
    const approvalStatus = getCell(row, 'approvalStatus');
    const receivedDate = toArabicDigits(getCell(row, 'receivedDate'));
    const keyIssue = getCell(row, 'keyIssue').replace(/\s*\n+\s*/g, ' · ').trim();
    const nextStep = getCell(row, 'nextStep').replace(/\s*\n+\s*/g, ' · ').trim();
    const sentFromPlanDate = normalizeSentDate(getCell(row, 'sentFromPlanDate')) || receivedDate;
    const targetQuarter = normalizeQuarterLabel(getCell(row, 'targetQuarter'));
    const scheduleText = toArabicDigits(getCell(row, 'scheduleText'));
    const targetGroup = getCell(row, 'targetGroup');
    const outcomeSummary =
      getCell(row, 'outcomeSummary') || (nextStep ? `ขั้นตอนต่อไป: ${nextStep}` : '');
    const documentRef = getCell(row, 'documentRef');
    const completedRaw = getCell(row, 'isCompleted');
    const rawStatus = getCell(row, 'status') || approvalStatus;

    const explicitCompleted = parseExplicitCompleted(completedRaw, rawStatus);
    const reconciled = reconcileBudgetAmounts({
      hasPlannedCol: mapping.plannedAmount !== undefined,
      hasDisbursedCol: mapping.disbursedAmount !== undefined,
      hasRemainingCol: mapping.remainingAmount !== undefined,
      plannedRaw: plannedRawText,
      disbursedRaw: disbursedRawText,
      remainingRaw: remainingRawText,
      explicitCompleted,
      statusText: rawStatus,
    });
    const isCompleted = reconciled.isCompleted;
    const status = normalizeRecordStatus(rawStatus, isCompleted);
    const finalDisbursed = reconciled.disbursedAmount;
    const finalPlanned = reconciled.plannedAmount;
    const fallbackDate = quarterToIsoDate(targetQuarter, fiscalYear);
    const actionDate = normalizeIsoOrThaiDate(
      getCell(row, 'actionDate'),
      parseThaiShortDateToIso(receivedDate, fallbackDate)
    );

    const baseRec: BudgetRecord = {
      id: `imp-${fiscalYear}-${results.length + 1}-${Math.random().toString(36).slice(2, 5)}`,
      fiscalYear,
      unitId: resolvedUnit.id,
      unitName: resolvedUnit.name,
      planCode: `${budgetSection.includes('ฝึกอบรม') ? 'TRN' : 'OPR'}-${fiscalYear}-${rawItem || String(results.length + 1)}`,
      title,
      category: inferCategory(budgetSection, title) as ExpenseCategory,
      recordType: finalDisbursed > 0 && isCompleted ? 'เบิกจ่ายจริง' : 'งบจัดสรร / แผนงบ',
      plannedAmount: finalPlanned,
      disbursedAmount: finalDisbursed,
      status,
      actionDate,
      documentRef,
      note: keyIssue || outcomeSummary,
      updatedAt: now,
      budgetSection,
      outputName,
      itemNo: rawItem,
      parentTitle,
      venue,
      isCompleted,
      approvalStatus,
      sentFromPlanDate,
      targetQuarter,
      scheduleText,
      targetGroup,
      outcomeSummary,
      receivedDate,
      keyIssue,
      nextStep,
      executiveNote:
        keyIssue && nextStep ? `${keyIssue} → ${nextStep}` : keyIssue || nextStep || '',
    };

    const resolved = resolveTrackingDetails(baseRec);
    results.push({
      ...baseRec,
      trackingStage: resolved.stage,
      progressPct: resolved.progressPct,
      riskLevel: resolved.riskLevel,
    });
  }

  return {
    records: results,
    ceilings: [],
    usedMode: 'column-mapped',
  };
}
