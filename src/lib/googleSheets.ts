import {
  BudgetCeiling,
  BudgetRecord,
  DEFAULT_UNITS,
  DepartmentUnit,
  EXPENSE_CATEGORIES,
  ExpenseCategory,
  FiscalYear,
  mapLegacyStage,
  PROJECT_RISK_LEVELS,
  PROJECT_TRACKING_STAGES,
  ProjectRiskLevel,
  ProjectTrackingStage,
  RecordStatus,
  RecordType,
  resolveTrackingDetails,
  SheetConnectionInfo,
} from '../types/budget';
import { parseAmount, parseCsvMatrix, toArabicDigits } from '../utils/csvImporter';
import { buildRecordsFromSource } from '../utils/universalImporter';

export const TAB_CEILINGS = 'กรอบงบประมาณ';
export const TAB_RECORDS = 'แผนงานและเบิกจ่าย';
export const TAB_UNITS = 'หน่วยงาน';

export const RECORD_HEADERS = [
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
  'ขั้นตอนติดตาม',
  'ความก้าวหน้า (%)',
  'ระดับความเร่งด่วน/ความเสี่ยง',
  'ข้อสั่งการผู้บริหาร',
  'วันที่รับเรื่อง',
  'ประเด็นสำคัญ',
  'ขั้นตอนต่อไป',
  'ข้อมูล ณ วันที่',
];

export const CEILING_HEADERS = [
  'ID',
  'ปีงบประมาณ',
  'รหัสหน่วยงาน',
  'ชื่อหน่วยงาน',
  'หมวดรายจ่าย',
  'วงเงินกรอบงบประมาณ',
  'หมายเหตุ',
  'อัปเดตล่าสุด',
];

export const UNIT_HEADERS = ['ID', 'รหัสหน่วยงาน', 'ชื่อหน่วยงาน', 'สังกัด/กลุ่มงาน'];

export class SheetsApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export function extractSpreadsheetId(input: string): string | null {
  const ref = extractSheetReference(input);
  return ref ? ref.spreadsheetId : null;
}

export function extractSheetReference(
  input: string
): { spreadsheetId: string; gid?: string } | null {
  const trimmed = (input || '').trim();
  if (!trimmed) return null;

  const urlMatch = trimmed.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
  const gidMatch = trimmed.match(/[?&#]gid=(\d+)/);
  if (urlMatch && urlMatch[1]) {
    return {
      spreadsheetId: urlMatch[1],
      gid: gidMatch?.[1],
    };
  }

  if (/^[a-zA-Z0-9-_]{20,}$/.test(trimmed)) {
    return { spreadsheetId: trimmed };
  }

  return null;
}

export function computeContentHash(text: string): string {
  let hash = 2166136261;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16);
}

function parseNumber(raw: unknown): number {
  if (typeof raw === 'number') return Number.isFinite(raw) ? Math.round(raw * 100) / 100 : 0;
  if (typeof raw !== 'string') return 0;
  return parseAmount(raw);
}

function parsePercentValue(raw: unknown): number | undefined {
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : undefined;
  if (typeof raw !== 'string') return undefined;
  const cleaned = toArabicDigits(raw).replace(/[%,\s]/g, '');
  if (!cleaned) return undefined;
  const n = parseFloat(cleaned);
  return Number.isFinite(n) ? n : undefined;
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

function normalizeFiscalYear(raw: string, fallback: FiscalYear): FiscalYear {
  const v = (raw || '').trim();
  if (v === '2568' || v === '2569' || v === '2570' || v === '2571') return v;
  return fallback;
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

function normalizeTrackingStage(raw: string): ProjectTrackingStage | undefined {
  const v = (raw || '').trim();
  const found = PROJECT_TRACKING_STAGES.find((s) => s.stage === v || s.shortLabel === v);
  if (found) return found.stage;
  return mapLegacyStage(v);
}

function normalizeRiskLevel(raw: string): ProjectRiskLevel | undefined {
  const v = (raw || '').trim();
  if (PROJECT_RISK_LEVELS.includes(v as ProjectRiskLevel)) {
    return v as ProjectRiskLevel;
  }
  if (v.includes('เร่ง') || v.includes('ล่าช้า') || v.includes('สูง')) return 'เร่งด่วน/ล่าช้า';
  if (v.includes('เฝ้าระวัง') || v.includes('กลาง')) return 'เฝ้าระวัง';
  if (v.includes('ปกติ')) return 'ปกติ';
  return undefined;
}

async function fetchCsvOnce(params: {
  spreadsheetId: string;
  gid?: string;
  tabName?: string;
}): Promise<{ csvText: string; matrix: string[][] }> {
  const query = new URLSearchParams();
  query.set('tqx', 'out:csv');
  if (params.tabName && params.tabName.trim()) {
    query.set('sheet', params.tabName.trim());
  } else if (params.gid && params.gid.trim()) {
    query.set('gid', params.gid.trim());
  }
  query.set('_t', String(Date.now()));

  const url = `https://docs.google.com/spreadsheets/d/${encodeURIComponent(
    params.spreadsheetId
  )}/gviz/tq?${query.toString()}`;

  const res = await fetch(url, {
    method: 'GET',
    mode: 'cors',
    cache: 'no-store',
  });

  if (!res.ok) {
    throw new SheetsApiError(
      'ไม่สามารถเชื่อมต่อ Google Sheet ID นี้ได้ กรุณาตรวจสอบว่าเปิดแชร์เป็น "ทุกคนที่มีลิงก์สามารถดูได้"',
      res.status
    );
  }

  const csvText = await res.text();
  const trimmed = csvText.trimStart();
  if (
    trimmed.startsWith('<!DOCTYPE') ||
    trimmed.startsWith('<html') ||
    csvText.includes('accounts.google.com')
  ) {
    throw new SheetsApiError(
      'Google Sheet นี้ยังไม่ได้เปิดสิทธิ์การเข้าถึงแบบสาธารณะ กรุณาตั้งค่าแชร์ไฟล์เป็น "ทุกคนที่มีลิงก์สามารถดูได้ (Anyone with the link - Viewer)"',
      403
    );
  }

  const matrix = parseCsvMatrix(csvText).filter((row) =>
    row.some((cell) => String(cell ?? '').trim() !== '')
  );

  return { csvText, matrix };
}

async function fetchPublicCsvTab(params: {
  spreadsheetId: string;
  gid?: string;
  tabName?: string;
}): Promise<{ csvText: string; matrix: string[][] }> {
  const requestedTab = (params.tabName || '').trim();
  if (!requestedTab) {
    return fetchCsvOnce(params);
  }

  try {
    const first = await fetchCsvOnce(params);
    if (first.matrix.length > 0) return first;
  } catch (err) {
    if (err instanceof SheetsApiError && err.status === 403) {
      throw err;
    }
  }

  // Handle common Sheet1 / Sheet 1 / sheet 1 naming differences automatically
  if (/^sheet\s*1$/i.test(requestedTab)) {
    const candidates = ['Sheet1', 'Sheet 1', 'sheet 1', 'sheet1'].filter(
      (name) => name !== requestedTab
    );
    for (const candidate of candidates) {
      try {
        const res = await fetchCsvOnce({
          spreadsheetId: params.spreadsheetId,
          tabName: candidate,
        });
        if (res.matrix.length > 0) return res;
      } catch {
        // continue trying variants
      }
    }
    return fetchCsvOnce({
      spreadsheetId: params.spreadsheetId,
      gid: params.gid || '0',
    });
  }

  return fetchCsvOnce(params);
}

function isAppRecordsMatrix(matrix: string[][]): boolean {
  if (matrix.length === 0) return false;
  const header = matrix[0].map((c) => (c || '').trim());
  return (
    header[0] === 'ID' &&
    header.includes('รายละเอียดแผนงาน/รายการ') &&
    header.includes('งบจัดสรร/แผนงบ')
  );
}

function isAppCeilingsMatrix(matrix: string[][]): boolean {
  if (matrix.length === 0) return false;
  const header = matrix[0].map((c) => (c || '').trim());
  return header.includes('วงเงินกรอบงบประมาณ') && header.includes('ปีงบประมาณ');
}

function isAppUnitsMatrix(matrix: string[][]): boolean {
  if (matrix.length === 0) return false;
  const header = matrix[0].map((c) => (c || '').trim());
  return header.includes('รหัสหน่วยงาน') && header.includes('ชื่อหน่วยงาน');
}

function parseAppRecordsRows(matrix: string[][], fallbackYear: FiscalYear): BudgetRecord[] {
  return matrix.slice(1).map((row, idx) => {
    const completedVal = String(row[20] ?? '').trim().toUpperCase();
    const parsedStatus = normalizeStatus(String(row[10] ?? ''));
    const isCompleted =
      completedVal === 'TRUE' ||
      parsedStatus === 'ดำเนินการเรียบร้อยแล้ว' ||
      parsedStatus === 'เบิกจ่ายแล้ว';

    const rawProgress = String(row[28] ?? '').trim();
    const parsedPct = parsePercentValue(rawProgress);

    const base: BudgetRecord = {
      id: String(row[0] || `rec-sheet-${idx + 1}`),
      fiscalYear: normalizeFiscalYear(String(row[1] ?? ''), fallbackYear),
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
      trackingStage: normalizeTrackingStage(String(row[27] ?? '')),
      progressPct: typeof parsedPct === 'number' && Number.isFinite(parsedPct) ? parsedPct : undefined,
      riskLevel: normalizeRiskLevel(String(row[29] ?? '')),
      executiveNote: String(row[30] ?? ''),
      receivedDate: String(row[31] ?? ''),
      keyIssue: String(row[32] ?? ''),
      nextStep: String(row[33] ?? ''),
      dataAsOf: String(row[34] ?? '') || undefined,
    };

    const resolved = resolveTrackingDetails(base);
    return {
      ...base,
      trackingStage: base.trackingStage ?? resolved.stage,
      progressPct: base.progressPct ?? resolved.progressPct,
      riskLevel: base.riskLevel ?? resolved.riskLevel,
    };
  });
}

function parseAppCeilingsRows(matrix: string[][], fallbackYear: FiscalYear): BudgetCeiling[] {
  return matrix.slice(1).map((row, idx) => ({
    id: String(row[0] || `ceil-sheet-${idx + 1}`),
    fiscalYear: normalizeFiscalYear(String(row[1] ?? ''), fallbackYear),
    unitId: String(row[2] || 'ALL'),
    unitName: String(row[3] || 'งบประมาณรวม'),
    category: String(row[4] || 'กรอบงบประมาณตั้งต้น'),
    allocatedAmount: parseNumber(row[5]),
    note: String(row[6] ?? ''),
    updatedAt: String(row[7] ?? new Date().toISOString()),
  }));
}

function parseAppUnitsRows(matrix: string[][]): DepartmentUnit[] {
  return matrix.slice(1).map((row, idx) => ({
    id: String(row[0] || `unit-sheet-${idx + 1}`),
    code: String(row[1] || String(idx + 1).padStart(2, '0')),
    name: String(row[2] || 'หน่วยงาน'),
    division: String(row[3] || ''),
  }));
}

export async function readPublicSheetById(params: {
  spreadsheetId: string;
  gid?: string;
  tabName?: string;
  fiscalYear: FiscalYear;
  units: DepartmentUnit[];
  existingConnection?: SheetConnectionInfo | null;
}): Promise<{
  records: BudgetRecord[];
  ceilings: BudgetCeiling[];
  units: DepartmentUnit[];
  info: SheetConnectionInfo;
  remoteHash: string;
}> {
  const { spreadsheetId, gid, tabName, fiscalYear, units, existingConnection } = params;

  const primary = await fetchPublicCsvTab({ spreadsheetId, gid, tabName });
  let records: BudgetRecord[] = [];
  let ceilings: BudgetCeiling[] = [];
  let parsedUnits: DepartmentUnit[] = units.length > 0 ? units : DEFAULT_UNITS;
  let hashBasis = primary.csvText;
  const detectedTabs: string[] = [];

  if (isAppRecordsMatrix(primary.matrix)) {
    records = parseAppRecordsRows(primary.matrix, fiscalYear);
    detectedTabs.push(tabName || TAB_RECORDS);

    // Probe companion tabs (กรอบงบประมาณ, หน่วยงาน) only when reading app-schema sheets
    try {
      const ceilTab = await fetchPublicCsvTab({ spreadsheetId, tabName: TAB_CEILINGS });
      if (isAppCeilingsMatrix(ceilTab.matrix)) {
        ceilings = parseAppCeilingsRows(ceilTab.matrix, fiscalYear);
        hashBasis += `\n--CEIL--\n${ceilTab.csvText}`;
        detectedTabs.push(TAB_CEILINGS);
      }
    } catch {
      // Optional tab
    }

    try {
      const unitTab = await fetchPublicCsvTab({ spreadsheetId, tabName: TAB_UNITS });
      if (isAppUnitsMatrix(unitTab.matrix)) {
        const uRows = parseAppUnitsRows(unitTab.matrix);
        if (uRows.length > 0) parsedUnits = uRows;
        hashBasis += `\n--UNIT--\n${unitTab.csvText}`;
        detectedTabs.push(TAB_UNITS);
      }
    } catch {
      // Optional tab
    }
  } else if (isAppCeilingsMatrix(primary.matrix)) {
    ceilings = parseAppCeilingsRows(primary.matrix, fiscalYear);
    detectedTabs.push(tabName || TAB_CEILINGS);
  } else {
    // Any external or CDD operational Google Sheet (e.g., สถานะโครงการ 69, custom operational table)
    const built = buildRecordsFromSource(
      {
        id: 'gsheet-public',
        label: tabName || 'Google Sheet',
        matrix: primary.matrix,
      },
      {
        fiscalYear,
        units: parsedUnits,
        mode: 'auto',
      }
    );
    records = built.records.map((r) => {
      const resolved = resolveTrackingDetails(r);
      return {
        ...r,
        trackingStage: r.trackingStage ?? resolved.stage,
        progressPct: r.progressPct ?? resolved.progressPct,
        riskLevel: r.riskLevel ?? resolved.riskLevel,
      };
    });
    ceilings = built.ceilings;
    if (tabName) detectedTabs.push(tabName);
  }

  const remoteHash = computeContentHash(hashBasis);
  const shortId = `${spreadsheetId.slice(0, 8)}...${spreadsheetId.slice(-4)}`;
  const sheetUrl = `https://docs.google.com/spreadsheets/d/${spreadsheetId}/edit${
    gid ? `#gid=${gid}` : ''
  }`;

  const info: SheetConnectionInfo = {
    spreadsheetId,
    gid: gid || existingConnection?.gid,
    tabName: tabName || existingConnection?.tabName,
    spreadsheetTitle:
      existingConnection?.spreadsheetId === spreadsheetId &&
      existingConnection?.spreadsheetTitle &&
      !existingConnection.spreadsheetTitle.startsWith('Google Sheet (')
        ? existingConnection.spreadsheetTitle
        : `Google Sheet (${shortId})`,
    spreadsheetUrl: sheetUrl,
    sheetNames: detectedTabs.length > 0 ? detectedTabs : [tabName || 'Sheet1'],
    appsScriptUrl: existingConnection?.appsScriptUrl,
    autoSyncEnabled: existingConnection?.autoSyncEnabled ?? true,
    pollIntervalSec: existingConnection?.pollIntervalSec ?? 15,
    lastSyncedAt: new Date().toISOString(),
    lastRemoteHash: remoteHash,
  };

  return {
    records,
    ceilings,
    units: parsedUnits,
    info,
    remoteHash,
  };
}

export async function pushViaAppsScript(
  appsScriptUrl: string,
  payload: {
    spreadsheetId: string;
    targetTabName?: string;
    targetGid?: string;
    editedRecord?: BudgetRecord;
    originalRecord?: { title?: string; itemNo?: string };
    ceilings: BudgetCeiling[];
    records: BudgetRecord[];
    units: DepartmentUnit[];
  }
): Promise<{ title?: string; updatedAt: string; updatedTab?: string }> {
  const url = (appsScriptUrl || '').trim();
  if (!url.startsWith('https://script.google.com/')) {
    throw new SheetsApiError(
      'URL ของ Google Apps Script ต้องขึ้นต้นด้วย https://script.google.com/',
      400
    );
  }

  const mapRecordRow = (r: BudgetRecord) => {
    const resolved = resolveTrackingDetails(r);
    return [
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
      resolved.stage,
      resolved.progressPct,
      resolved.riskLevel,
      r.executiveNote || '',
      r.receivedDate || '',
      r.keyIssue || '',
      r.nextStep || '',
      r.dataAsOf || '',
    ];
  };

  const recordRows = [RECORD_HEADERS, ...payload.records.map(mapRecordRow)];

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

  const toCompactRecordPayload = (
    r: BudgetRecord,
    original?: { title?: string; itemNo?: string }
  ) => ({
    id: r.id,
    originalTitle: original?.title || r.title,
    originalItemNo: original?.itemNo ?? r.itemNo ?? '',
    itemNo: r.itemNo || '',
    title: r.title,
    unitName: r.unitName,
    budgetSection: r.budgetSection || '',
    plannedAmount: r.plannedAmount,
    disbursedAmount: r.disbursedAmount,
    remainingAmount: Math.max(
      0,
      Math.round((r.plannedAmount - r.disbursedAmount) * 100) / 100
    ),
    status: r.status,
    approvalStatus: r.approvalStatus || '',
    trackingStage: resolveTrackingDetails(r).stage,
    riskLevel: resolveTrackingDetails(r).riskLevel,
    targetQuarter: r.targetQuarter || '',
    receivedDate: r.receivedDate || '',
    scheduleText: r.scheduleText || '',
    venue: r.venue || '',
    keyIssue: r.keyIssue || '',
    nextStep: r.nextStep || '',
    executiveNote: r.executiveNote || '',
    documentRef: r.documentRef || '',
    isCompleted: Boolean(r.isCompleted),
    rowValues: mapRecordRow(r),
  });

  const editedPayload = payload.editedRecord
    ? toCompactRecordPayload(payload.editedRecord, payload.originalRecord)
    : undefined;
  const recordsSummary = !payload.editedRecord
    ? payload.records.map((r) => toCompactRecordPayload(r))
    : undefined;

  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'text/plain;charset=utf-8',
    },
    body: JSON.stringify({
      action: 'syncAll',
      spreadsheetId: payload.spreadsheetId,
      targetTabName: payload.targetTabName || 'Sheet1',
      targetGid: payload.targetGid || '',
      editedRecord: editedPayload,
      recordsSummary,
      tabs: {
        [TAB_RECORDS]: recordRows,
        [TAB_CEILINGS]: ceilingRows,
        [TAB_UNITS]: unitRows,
      },
    }),
  });

  if (!res.ok) {
    throw new SheetsApiError(`ไม่สามารถส่งข้อมูลผ่าน Apps Script ได้ (${res.status})`, res.status);
  }

  try {
    const data = (await res.json()) as {
      ok?: boolean;
      error?: string;
      title?: string;
      updatedAt?: string;
      updatedTab?: string;
    };
    if (data && data.ok === false) {
      throw new SheetsApiError(data.error || 'Apps Script แจ้งข้อผิดพลาดขณะบันทึก', 500);
    }
    return {
      title: data?.title,
      updatedAt: data?.updatedAt || new Date().toISOString(),
      updatedTab: data?.updatedTab,
    };
  } catch (err) {
    if (err instanceof SheetsApiError) throw err;
    return { updatedAt: new Date().toISOString() };
  }
}

export const COPYABLE_APPS_SCRIPT_CODE = `// วางโค้ดนี้ใน Google Sheets > ส่วนขยาย (Extensions) > Apps Script แล้ว Deploy > Web App (ผู้มีสิทธิ์: ทุกคน / Anyone)
function doPost(e) {
  try {
    var payload = JSON.parse(e.postData.contents);
    var ss = payload.spreadsheetId ? SpreadsheetApp.openById(payload.spreadsheetId) : SpreadsheetApp.getActiveSpreadsheet();
    var updatedTab = '';

    // 1. ค้นหาแท็บเป้าหมาย (รองรับชื่อ Sheet1 / sheet 1 / Sheet 1 และ GID หรือแท็บแรกอัตโนมัติ)
    var targetSheet = null;
    if (payload.targetGid) {
      var sheets = ss.getSheets();
      for (var i = 0; i < sheets.length; i++) {
        if (String(sheets[i].getSheetId()) === String(payload.targetGid)) {
          targetSheet = sheets[i];
          break;
        }
      }
    }
    if (!targetSheet && payload.targetTabName) {
      targetSheet = findSheetByNameFlexible_(ss, payload.targetTabName);
    }
    if (!targetSheet && ss.getSheets().length > 0) {
      targetSheet = ss.getSheets()[0];
    }

    var recordsTabName = 'แผนงานและเบิกจ่าย';
    var tabs = payload.tabs || {};
    var isTargetEmpty = targetSheet && targetSheet.getLastRow() === 0;
    var isTargetStandard = targetSheet && (targetSheet.getName() === recordsTabName || isAppRecordHeader_(targetSheet));

    // 2. อัปเดตแท็บที่เชื่อมต่อโดยตรง (เช่น Sheet1 / sheet 1 รูปแบบ S01 หรือชีตมาตรฐาน)
    if (targetSheet && (isTargetEmpty || isTargetStandard) && tabs[recordsTabName]) {
      writeTabRows_(targetSheet, tabs[recordsTabName]);
      updatedTab = targetSheet.getName();
    } else if (targetSheet && !isTargetStandard) {
      if (payload.editedRecord) {
        updateCustomSheetRow_(targetSheet, payload.editedRecord);
        updatedTab = targetSheet.getName();
      } else if (payload.recordsSummary && payload.recordsSummary.length) {
        for (var j = 0; j < payload.recordsSummary.length; j++) {
          updateCustomSheetRow_(targetSheet, payload.recordsSummary[j]);
        }
        updatedTab = targetSheet.getName();
      }
    }

    // 3. อัปเดตแท็บมาตรฐานที่มีอยู่แล้วในไฟล์ (ไม่สร้างแท็บเสริมทับหากใช้ Sheet1 อย่างเดียว)
    Object.keys(tabs).forEach(function(tabName) {
      var rows = tabs[tabName];
      if (!rows || !rows.length) return;
      var existing = ss.getSheetByName(tabName);
      if (existing || isTargetStandard) {
        var sheet = existing || ss.insertSheet(tabName);
        writeTabRows_(sheet, rows);
        if (!updatedTab) updatedTab = tabName;
      }
    });

    SpreadsheetApp.flush();
    return ContentService
      .createTextOutput(JSON.stringify({ ok: true, title: ss.getName(), updatedTab: updatedTab, updatedAt: new Date().toISOString() }))
      .setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService
      .createTextOutput(JSON.stringify({ ok: false, error: String(err) }))
      .setMimeType(ContentService.MimeType.JSON);
  }
}

function findSheetByNameFlexible_(ss, name) {
  if (!name) return null;
  var exact = ss.getSheetByName(name);
  if (exact) return exact;
  var normName = String(name).toLowerCase().replace(/\\s+/g, '');
  var sheets = ss.getSheets();
  for (var i = 0; i < sheets.length; i++) {
    var candidate = sheets[i].getName().toLowerCase().replace(/\\s+/g, '');
    if (candidate === normName) return sheets[i];
  }
  return null;
}

function isAppRecordHeader_(sheet) {
  if (!sheet || sheet.getLastRow() < 1) return false;
  var firstRow = sheet.getRange(1, 1, 1, Math.min(10, sheet.getLastColumn() || 1)).getValues()[0];
  return String(firstRow[0] || '').trim() === 'ID' && firstRow.join(' ').indexOf('รายละเอียดแผนงาน/รายการ') !== -1;
}

function writeTabRows_(sheet, rows) {
  sheet.clearContents();
  sheet.getRange(1, 1, rows.length, rows[0].length).setValues(rows);
  sheet.setFrozenRows(1);
}

function toShortUnitLabel_(fullName) {
  var u = String(fullName || '').trim();
  if (u.indexOf('ประสานแผน') !== -1) return 'ปสผ.';
  if (u.indexOf('ส่งเสริมมาตรฐาน') !== -1 || u.indexOf('ทรัพยากรบุคคล') !== -1) return 'มฐ.';
  if (u.indexOf('วิจัย') !== -1) return 'วิจัย';
  if (u.indexOf('จัดการความรู้') !== -1) return 'KM';
  if (u.indexOf('วิทยบริการ') !== -1) return 'ศวบ.';
  if (u.indexOf('วิทยาลัย') !== -1) return 'วพช.';
  if (u.indexOf('อำนวยการ') !== -1) return 'ฝอ.';
  return u;
}

function updateCustomSheetRow_(sheet, rec) {
  var lastRow = sheet.getLastRow();
  var lastCol = sheet.getLastColumn();
  if (lastRow < 2 || lastCol < 2) return;
  var values = sheet.getRange(1, 1, lastRow, lastCol).getValues();
  var formulas = sheet.getRange(1, 1, lastRow, lastCol).getFormulas();

  var headerRowIdx = -1;
  var cols = {};
  for (var r = 0; r < Math.min(8, values.length); r++) {
    var rowStr = values[r].map(function(c) { return String(c || '').replace(/\\s+/g, ' ').trim(); });
    var joined = rowStr.join(' ');
    if ((joined.indexOf('แผนงาน') !== -1 || joined.indexOf('โครงการ') !== -1 || joined.indexOf('รายการ') !== -1) &&
        (joined.indexOf('งบ') !== -1 || joined.indexOf('สถานะ') !== -1 || joined.indexOf('กลุ่มงาน') !== -1)) {
      headerRowIdx = r;
      for (var c = 0; c < rowStr.length; c++) {
        var h = rowStr[c];
        if (!h) continue;
        if (cols.itemNo === undefined && (h === 'ที่' || h.indexOf('ลำดับ') !== -1)) cols.itemNo = c;
        else if (cols.title === undefined && h.indexOf('ขออนุมัติ') === -1 && (h.indexOf('แผนงานงบประมาณ') !== -1 || h.indexOf('ชื่อโครงการ') !== -1 || h.indexOf('โครงการ') !== -1 || h.indexOf('รายการ') !== -1 || h.indexOf('กิจกรรม') !== -1)) cols.title = c;
        else if (cols.planned === undefined && h.indexOf('%') === -1 && h.indexOf('เบิกจ่าย') === -1 && h.indexOf('คงเหลือ') === -1 && (h.indexOf('งบประมาณ') !== -1 || h.indexOf('งบจัดสรร') !== -1 || h.indexOf('งบตามแผน') !== -1 || h.indexOf('วงเงิน') !== -1)) cols.planned = c;
        else if (cols.disbursed === undefined && h.indexOf('%') === -1 && h.indexOf('คงเหลือ') === -1 && (h.indexOf('เบิกจ่าย') !== -1 || h.indexOf('ผลเบิก') !== -1)) cols.disbursed = c;
        else if (cols.remaining === undefined && h.indexOf('%') === -1 && h.indexOf('คงเหลือ') !== -1) cols.remaining = c;
        else if (cols.unit === undefined && h.indexOf('รับคืน') === -1 && (h.indexOf('กลุ่มงาน') !== -1 || h.indexOf('หน่วยงาน') !== -1)) cols.unit = c;
        else if (cols.receivedDate === undefined && h.indexOf('วันที่รับเรื่อง') !== -1) cols.receivedDate = c;
        else if (cols.approval === undefined && (h.indexOf('สถานะปัจจุบัน') !== -1 || h.indexOf('สถานะขออนุมัติ') !== -1)) cols.approval = c;
        else if (cols.issue === undefined && (h.indexOf('ประเด็นสำคัญ') !== -1 || h.indexOf('ปัญหา') !== -1)) cols.issue = c;
        else if (cols.nextStep === undefined && h.indexOf('ขั้นตอนต่อไป') !== -1) cols.nextStep = c;
        else if (cols.stage === undefined && h.indexOf('ขั้นตอนติดตาม') !== -1) cols.stage = c;
        else if (cols.note === undefined && (h.indexOf('ข้อสั่งการ') !== -1 || h.indexOf('หมายเหตุ') !== -1)) cols.note = c;
      }
      break;
    }
  }
  if (headerRowIdx === -1 || cols.title === undefined) return;

  var norm = function(s) { return String(s || '').replace(/\\s+/g, ' ').trim(); };
  var targetTitle = norm(rec.originalTitle || rec.title);
  var targetItemNo = norm(rec.originalItemNo || rec.itemNo);
  var matchedRow = -1;

  for (var r2 = headerRowIdx + 1; r2 < values.length; r2++) {
    var rowTitle = norm(values[r2][cols.title]);
    var rowNo = cols.itemNo !== undefined ? norm(values[r2][cols.itemNo]) : '';
    if (rowTitle && rowTitle === targetTitle && (!targetItemNo || !rowNo || rowNo === targetItemNo)) {
      matchedRow = r2;
      break;
    }
  }
  if (matchedRow === -1 && targetItemNo) {
    for (var r3 = headerRowIdx + 1; r3 < values.length; r3++) {
      if (cols.itemNo !== undefined && norm(values[r3][cols.itemNo]) === targetItemNo && norm(values[r3][cols.title])) {
        matchedRow = r3;
        break;
      }
    }
  }
  if (matchedRow === -1) return;

  var setIfEditable = function(colIdx, val) {
    if (colIdx === undefined || val === undefined) return;
    if (formulas[matchedRow][colIdx]) return; // Preserve sheet formulas
    sheet.getRange(matchedRow + 1, colIdx + 1).setValue(val);
  };

  setIfEditable(cols.title, rec.title);
  if (cols.unit !== undefined) {
    var existingUnitText = String(values[matchedRow][cols.unit] || '').trim();
    var useShortUnit = existingUnitText.length > 0 && existingUnitText.length <= 12;
    setIfEditable(cols.unit, useShortUnit ? toShortUnitLabel_(rec.unitName) : rec.unitName);
  }
  setIfEditable(cols.planned, rec.plannedAmount);
  setIfEditable(cols.disbursed, rec.disbursedAmount);
  setIfEditable(cols.remaining, rec.remainingAmount);
  setIfEditable(cols.approval, rec.approvalStatus || rec.status);
  setIfEditable(cols.receivedDate, rec.receivedDate);
  setIfEditable(cols.issue, rec.keyIssue);
  setIfEditable(cols.nextStep, rec.nextStep);
  setIfEditable(cols.stage, rec.trackingStage);
  setIfEditable(cols.note, rec.executiveNote);
}`;
