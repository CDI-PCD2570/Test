import {
  BudgetCeiling,
  BudgetRecord,
  DEFAULT_UNITS,
  DepartmentUnit,
  EXPENSE_CATEGORIES,
  ExpenseCategory,
  FiscalYear,
  RecordStatus,
  RecordType,
  SheetConnectionInfo,
} from '../types/budget';

const SHEETS_BASE_URL = 'https://sheets.googleapis.com/v4/spreadsheets';

export const TAB_CEILINGS = 'กรอบงบประมาณ';
export const TAB_RECORDS = 'แผนงานและเบิกจ่าย';
export const TAB_UNITS = 'หน่วยงาน';

const CEILING_HEADERS = [
  'ID',
  'ปีงบประมาณ',
  'รหัสหน่วยงาน',
  'ชื่อหน่วยงาน',
  'หมวดรายจ่าย',
  'วงเงินกรอบงบประมาณ',
  'หมายเหตุ',
  'อัปเดตล่าสุด',
];

const RECORD_HEADERS = [
  'ID',
  'ปีงบประมาณ',
  'รหัสหน่วยงาน',
  'ชื่อหน่วยงาน',
  'รหัสแผนงาน',
  'รายละเอียดแผนงาน/รายการ',
  'หมวดหมู่/แผนงาน',
  'ประเภทรายการ',
  'งบจัดสรร/แผนงบ',
  'เบิกจ่ายจริง',
  'สถานะ',
  'วันที่ดำเนินการ',
  'เอกสารหลักฐาน (URL)',
  'หมายเหตุ',
  'อัปเดตล่าสุด',
  'หมวดงบ',
  'ผลผลิต',
  'ข้อที่',
  'โครงการหลัก',
  'สถานที่',
  'ดำเนินการเรียบร้อย',
  'สถานะขออนุมัติโครงการ',
  'ออกจากกง.ปสผ.',
  'ดำเนินการไตรมาส',
  'กำหนดดำเนินการ วัน/เดือน/ปี',
  'กลุ่มเป้าหมาย',
  'ผลการดำเนินงาน',
];

const UNIT_HEADERS = ['ID', 'รหัสหน่วยงาน', 'ชื่อหน่วยงาน', 'สังกัด/กลุ่มงาน'];

export class SheetsApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

async function sheetsFetch<T>(
  url: string,
  accessToken: string,
  init?: RequestInit
): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
  });

  if (!res.ok) {
    let errMessage = `Google Sheets API error (${res.status})`;
    try {
      const errBody = await res.json();
      if (errBody?.error?.message) {
        errMessage = errBody.error.message;
      }
    } catch {
      // ignore json parse failure
    }
    throw new SheetsApiError(errMessage, res.status);
  }

  return res.json() as Promise<T>;
}

export function extractSpreadsheetId(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  const urlMatch = trimmed.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
  if (urlMatch && urlMatch[1]) {
    return urlMatch[1];
  }
  if (/^[a-zA-Z0-9-_]{20,}$/.test(trimmed)) {
    return trimmed;
  }
  return null;
}

interface SpreadsheetMetadataResponse {
  spreadsheetId: string;
  spreadsheetUrl: string;
  properties: {
    title: string;
  };
  sheets: Array<{
    properties: {
      sheetId: number;
      title: string;
    };
  }>;
}

export async function inspectSpreadsheet(
  accessToken: string,
  spreadsheetId: string
): Promise<SheetConnectionInfo> {
  const data = await sheetsFetch<SpreadsheetMetadataResponse>(
    `${SHEETS_BASE_URL}/${encodeURIComponent(
      spreadsheetId
    )}?fields=spreadsheetId,spreadsheetUrl,properties.title,sheets.properties(sheetId,title)`,
    accessToken
  );

  return {
    spreadsheetId: data.spreadsheetId,
    spreadsheetTitle: data.properties?.title || 'สเปรดชีตงบประมาณ',
    spreadsheetUrl:
      data.spreadsheetUrl ||
      `https://docs.google.com/spreadsheets/d/${data.spreadsheetId}/edit`,
    sheetNames: (data.sheets || []).map((s) => s.properties.title),
    lastSyncedAt: null,
  };
}

export async function createBudgetSpreadsheet(
  accessToken: string,
  title = 'ระบบติดตามแผนการปฏิบัติงานและงบประมาณ พ.ศ. 2570'
): Promise<SheetConnectionInfo> {
  const created = await sheetsFetch<SpreadsheetMetadataResponse>(
    SHEETS_BASE_URL,
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({
        properties: {
          title,
          locale: 'th_TH',
        },
        sheets: [
          {
            properties: {
              title: TAB_RECORDS,
              gridProperties: { frozenRowCount: 1 },
            },
          },
          {
            properties: {
              title: TAB_CEILINGS,
              gridProperties: { frozenRowCount: 1 },
            },
          },
          {
            properties: {
              title: TAB_UNITS,
              gridProperties: { frozenRowCount: 1 },
            },
          },
        ],
      }),
    }
  );

  const info: SheetConnectionInfo = {
    spreadsheetId: created.spreadsheetId,
    spreadsheetTitle: created.properties?.title || title,
    spreadsheetUrl:
      created.spreadsheetUrl ||
      `https://docs.google.com/spreadsheets/d/${created.spreadsheetId}/edit`,
    sheetNames: [TAB_RECORDS, TAB_CEILINGS, TAB_UNITS],
    lastSyncedAt: new Date().toISOString(),
  };

  await sheetsFetch(
    `${SHEETS_BASE_URL}/${encodeURIComponent(info.spreadsheetId)}/values:batchUpdate`,
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({
        valueInputOption: 'USER_ENTERED',
        data: [
          {
            range: `'${TAB_RECORDS}'!A1:AA1`,
            values: [RECORD_HEADERS],
          },
          {
            range: `'${TAB_CEILINGS}'!A1:H1`,
            values: [CEILING_HEADERS],
          },
          {
            range: `'${TAB_UNITS}'!A1:D${DEFAULT_UNITS.length + 1}`,
            values: [
              UNIT_HEADERS,
              ...DEFAULT_UNITS.map((u) => [u.id, u.code, u.name, u.division]),
            ],
          },
        ],
      }),
    }
  );

  const headerBg = { red: 0.145, green: 0.388, blue: 0.922 }; // #2563EB
  const headerText = { red: 1, green: 1, blue: 1 };
  const formatRequests = (created.sheets || []).map((s) => ({
    repeatCell: {
      range: {
        sheetId: s.properties.sheetId,
        startRowIndex: 0,
        endRowIndex: 1,
      },
      cell: {
        userEnteredFormat: {
          backgroundColor: headerBg,
          textFormat: {
            foregroundColor: headerText,
            bold: true,
          },
        },
      },
      fields: 'userEnteredFormat(backgroundColor,textFormat)',
    },
  }));

  if (formatRequests.length > 0) {
    await sheetsFetch(
      `${SHEETS_BASE_URL}/${encodeURIComponent(info.spreadsheetId)}:batchUpdate`,
      accessToken,
      {
        method: 'POST',
        body: JSON.stringify({ requests: formatRequests }),
      }
    );
  }

  return info;
}

export async function ensureRequiredTabs(
  accessToken: string,
  spreadsheetId: string
): Promise<SheetConnectionInfo> {
  const info = await inspectSpreadsheet(accessToken, spreadsheetId);
  const existing = new Set(info.sheetNames);
  const required = [TAB_RECORDS, TAB_CEILINGS, TAB_UNITS];
  const missing = required.filter((name) => !existing.has(name));

  if (missing.length > 0) {
    await sheetsFetch(
      `${SHEETS_BASE_URL}/${encodeURIComponent(spreadsheetId)}:batchUpdate`,
      accessToken,
      {
        method: 'POST',
        body: JSON.stringify({
          requests: missing.map((title) => ({
            addSheet: {
              properties: {
                title,
                gridProperties: { frozenRowCount: 1 },
              },
            },
          })),
        }),
      }
    );

    const headerUpdates: { range: string; values: string[][] }[] = [];
    if (missing.includes(TAB_RECORDS)) {
      headerUpdates.push({ range: `'${TAB_RECORDS}'!A1:AA1`, values: [RECORD_HEADERS] });
    }
    if (missing.includes(TAB_CEILINGS)) {
      headerUpdates.push({ range: `'${TAB_CEILINGS}'!A1:H1`, values: [CEILING_HEADERS] });
    }
    if (missing.includes(TAB_UNITS)) {
      headerUpdates.push({
        range: `'${TAB_UNITS}'!A1:D${DEFAULT_UNITS.length + 1}`,
        values: [
          UNIT_HEADERS,
          ...DEFAULT_UNITS.map((u) => [u.id, u.code, u.name, u.division]),
        ],
      });
    }

    if (headerUpdates.length > 0) {
      await sheetsFetch(
        `${SHEETS_BASE_URL}/${encodeURIComponent(spreadsheetId)}/values:batchUpdate`,
        accessToken,
        {
          method: 'POST',
          body: JSON.stringify({
            valueInputOption: 'USER_ENTERED',
            data: headerUpdates,
          }),
        }
      );
    }
  }

  return inspectSpreadsheet(accessToken, spreadsheetId);
}

function parseNumber(raw: unknown): number {
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : 0;
  if (typeof raw !== 'string') return 0;
  const cleaned = raw.replace(/[,฿\s]/g, '');
  const n = parseFloat(cleaned);
  return Number.isFinite(n) ? n : 0;
}

function normalizeCategory(raw: string): ExpenseCategory {
  const val = (raw || '').trim();
  const found = EXPENSE_CATEGORIES.find((c) => c.name === val);
  if (found) return found.name;
  if (val.includes('อบรม') || val.includes('สัมมนา')) {
    return 'ค่าจัดอบรม / สัมมนา / ประชุมเชิงปฏิบัติการ';
  }
  if (val.includes('วัสดุ')) {
    return 'ค่าวัสดุสำนักงาน / อุปกรณ์';
  }
  if (val.includes('ครุภัณฑ์') || val.includes('ลงทุน')) {
    return 'ค่าครุภัณฑ์ / งบลงทุน';
  }
  if (val.includes('อุดหนุน') || val.includes('อื่น')) {
    return 'งบเงินอุดหนุน / รายจ่ายอื่น';
  }
  return EXPENSE_CATEGORIES[0].name;
}

function normalizeFiscalYear(raw: string): FiscalYear {
  const v = (raw || '').trim();
  if (v === '2568' || v === '2569' || v === '2570' || v === '2571') return v;
  return '2570';
}

function normalizeRecordType(raw: string): RecordType {
  const v = (raw || '').trim();
  if (v === 'งบจัดสรร / แผนงบ' || v === 'แผนปฏิบัติงาน') return 'งบจัดสรร / แผนงบ';
  return 'เบิกจ่ายจริง';
}

function normalizeStatus(raw: string): RecordStatus {
  const v = (raw || '').trim();
  if (
    v === 'วางแผน / รอดำเนินการ' ||
    v === 'อยู่ระหว่างดำเนินการ' ||
    v === 'ดำเนินการเรียบร้อยแล้ว' ||
    v === 'เบิกจ่ายแล้ว' ||
    v === 'ชะลอ/ยกเลิก'
  ) {
    return v;
  }
  if (v === 'เรียบร้อยแล้ว' || v === 'เสร็จสิ้น' || v === 'ดำเนินการเสร็จสิ้น') {
    return 'ดำเนินการเรียบร้อยแล้ว';
  }
  if (v === 'กำลังดำเนินการ') return 'อยู่ระหว่างดำเนินการ';
  if (v === 'วางแผน') return 'วางแผน / รอดำเนินการ';
  return 'อยู่ระหว่างดำเนินการ';
}

interface BatchGetResponse {
  valueRanges?: Array<{
    range: string;
    values?: string[][];
  }>;
}

export async function readAllBudgetData(
  accessToken: string,
  spreadsheetId: string
): Promise<{
  ceilings: BudgetCeiling[];
  records: BudgetRecord[];
  units: DepartmentUnit[];
  info: SheetConnectionInfo;
}> {
  const info = await inspectSpreadsheet(accessToken, spreadsheetId);
  const tabSet = new Set(info.sheetNames);

  const ranges: string[] = [];
  if (tabSet.has(TAB_CEILINGS)) ranges.push(`'${TAB_CEILINGS}'!A2:H`);
  if (tabSet.has(TAB_RECORDS)) ranges.push(`'${TAB_RECORDS}'!A2:AA`);
  if (tabSet.has(TAB_UNITS)) ranges.push(`'${TAB_UNITS}'!A2:D`);

  if (ranges.length === 0) {
    return {
      ceilings: [],
      records: [],
      units: DEFAULT_UNITS,
      info: { ...info, lastSyncedAt: new Date().toISOString() },
    };
  }

  const params = new URLSearchParams();
  for (const r of ranges) {
    params.append('ranges', r);
  }
  params.set('valueRenderOption', 'UNFORMATTED_VALUE');

  const res = await sheetsFetch<BatchGetResponse>(
    `${SHEETS_BASE_URL}/${encodeURIComponent(spreadsheetId)}/values:batchGet?${params.toString()}`,
    accessToken
  );

  let ceilings: BudgetCeiling[] = [];
  let records: BudgetRecord[] = [];
  let units: DepartmentUnit[] = [];

  for (const vr of res.valueRanges || []) {
    const rows = vr.values || [];
    if (vr.range.includes(TAB_CEILINGS)) {
      ceilings = rows
        .filter((row) => row && row.some((cell) => String(cell ?? '').trim() !== ''))
        .map((row, idx) => ({
          id: String(row[0] || `ceil-sheet-${idx + 1}`),
          fiscalYear: normalizeFiscalYear(String(row[1] ?? '2570')),
          unitId: String(row[2] || 'ALL'),
          unitName: String(row[3] || 'งบประมาณรวม'),
          category: String(row[4] || 'กรอบงบประมาณตั้งต้น'),
          allocatedAmount: parseNumber(row[5]),
          note: String(row[6] ?? ''),
          updatedAt: String(row[7] ?? new Date().toISOString()),
        }));
    } else if (vr.range.includes(TAB_RECORDS)) {
      records = rows
        .filter((row) => row && row.some((cell) => String(cell ?? '').trim() !== ''))
        .map((row, idx) => {
          const completedVal = String(row[20] ?? '').trim().toUpperCase();
          const parsedStatus = normalizeStatus(String(row[10] ?? ''));
          const isCompleted =
            completedVal === 'TRUE' ||
            parsedStatus === 'ดำเนินการเรียบร้อยแล้ว' ||
            parsedStatus === 'เบิกจ่ายแล้ว';
          return {
            id: String(row[0] || `rec-sheet-${idx + 1}`),
            fiscalYear: normalizeFiscalYear(String(row[1] ?? '2570')),
            unitId: String(row[2] || 'unit-01'),
            unitName: String(row[3] || 'ไม่ระบุหน่วยงาน'),
            planCode: String(row[4] || ''),
            title: String(row[5] || 'รายการไม่มีชื่อ'),
            category: normalizeCategory(String(row[6] ?? '')),
            recordType: normalizeRecordType(String(row[7] ?? '')),
            plannedAmount: parseNumber(row[8]),
            disbursedAmount: parseNumber(row[9]),
            status: parsedStatus,
            actionDate: String(row[11] || new Date().toISOString().slice(0, 10)),
            documentRef: String(row[12] ?? ''),
            note: String(row[13] ?? ''),
            updatedAt: String(row[14] ?? new Date().toISOString()),
            budgetSection: String(row[15] ?? ''),
            outputName: String(row[16] ?? ''),
            itemNo: String(row[17] ?? ''),
            parentTitle: String(row[18] ?? ''),
            venue: String(row[19] ?? ''),
            isCompleted,
            approvalStatus: String(row[21] ?? ''),
            sentFromPlanDate: String(row[22] ?? ''),
            targetQuarter: String(row[23] ?? ''),
            scheduleText: String(row[24] ?? ''),
            targetGroup: String(row[25] ?? ''),
            outcomeSummary: String(row[26] ?? ''),
          };
        });
    } else if (vr.range.includes(TAB_UNITS)) {
      units = rows
        .filter((row) => row && row.some((cell) => String(cell ?? '').trim() !== ''))
        .map((row, idx) => ({
          id: String(row[0] || `unit-sheet-${idx + 1}`),
          code: String(row[1] || String(idx + 1).padStart(2, '0')),
          name: String(row[2] || 'หน่วยงาน'),
          division: String(row[3] || ''),
        }));
    }
  }

  return {
    ceilings,
    records,
    units: units.length > 0 ? units : DEFAULT_UNITS,
    info: { ...info, lastSyncedAt: new Date().toISOString() },
  };
}

export async function writeAllBudgetData(
  accessToken: string,
  spreadsheetId: string,
  payload: {
    ceilings: BudgetCeiling[];
    records: BudgetRecord[];
    units: DepartmentUnit[];
  }
): Promise<SheetConnectionInfo> {
  const info = await ensureRequiredTabs(accessToken, spreadsheetId);

  await sheetsFetch(
    `${SHEETS_BASE_URL}/${encodeURIComponent(spreadsheetId)}/values:batchClear`,
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({
        ranges: [
          `'${TAB_RECORDS}'!A1:AA`,
          `'${TAB_CEILINGS}'!A1:H`,
          `'${TAB_UNITS}'!A1:D`,
        ],
      }),
    }
  );

  const recordRows = [
    RECORD_HEADERS,
    ...payload.records.map((r) => [
      r.id,
      r.fiscalYear,
      r.unitId,
      r.unitName,
      r.planCode,
      r.title,
      r.category,
      r.recordType,
      r.plannedAmount,
      r.disbursedAmount,
      r.status,
      r.actionDate,
      r.documentRef,
      r.note,
      r.updatedAt,
      r.budgetSection || '',
      r.outputName || '',
      r.itemNo || '',
      r.parentTitle || '',
      r.venue || '',
      r.isCompleted ? 'TRUE' : 'FALSE',
      r.approvalStatus || '',
      r.sentFromPlanDate || '',
      r.targetQuarter || '',
      r.scheduleText || '',
      r.targetGroup || '',
      r.outcomeSummary || '',
    ]),
  ];

  const ceilingRows = [
    CEILING_HEADERS,
    ...payload.ceilings.map((c) => [
      c.id,
      c.fiscalYear,
      c.unitId,
      c.unitName,
      c.category,
      c.allocatedAmount,
      c.note,
      c.updatedAt,
    ]),
  ];

  const unitRows = [
    UNIT_HEADERS,
    ...payload.units.map((u) => [u.id, u.code, u.name, u.division]),
  ];

  await sheetsFetch(
    `${SHEETS_BASE_URL}/${encodeURIComponent(spreadsheetId)}/values:batchUpdate`,
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({
        valueInputOption: 'USER_ENTERED',
        data: [
          {
            range: `'${TAB_RECORDS}'!A1:AA${recordRows.length}`,
            values: recordRows,
          },
          {
            range: `'${TAB_CEILINGS}'!A1:H${ceilingRows.length}`,
            values: ceilingRows,
          },
          {
            range: `'${TAB_UNITS}'!A1:D${unitRows.length}`,
            values: unitRows,
          },
        ],
      }),
    }
  );

  return {
    ...info,
    lastSyncedAt: new Date().toISOString(),
  };
}
