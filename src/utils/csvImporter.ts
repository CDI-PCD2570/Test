import {
  BudgetRecord,
  DEFAULT_UNITS,
  DepartmentUnit,
  ExpenseCategory,
  FiscalYear,
  RecordStatus,
  resolveTrackingDetails,
  resolveUnitByLabel,
} from '../types/budget';

/**
 * RFC-4180 CSV parser supporting quoted newlines and escaped double quotes.
 */
export function parseCsvMatrix(rawText: string): string[][] {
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
    } else if (ch === ',') {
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

  return rows;
}

const THAI_DIGIT_MAP: Record<string, string> = {
  '๐': '0',
  '๑': '1',
  '๒': '2',
  '๓': '3',
  '๔': '4',
  '๕': '5',
  '๖': '6',
  '๗': '7',
  '๘': '8',
  '๙': '9',
};

export function toArabicDigits(raw: string): string {
  return (raw || '').replace(/[๐-๙]/g, (ch) => THAI_DIGIT_MAP[ch] ?? ch);
}

const THAI_MONTH_INDEX_MAP: Array<[string, string]> = [
  ['มกราคม', '01'],
  ['ม.ค.', '01'],
  ['มค', '01'],
  ['กุมภาพันธ์', '02'],
  ['ก.พ.', '02'],
  ['กพ', '02'],
  ['มีนาคม', '03'],
  ['มี.ค.', '03'],
  ['มีค', '03'],
  ['เมษายน', '04'],
  ['เม.ย.', '04'],
  ['เมย', '04'],
  ['พฤษภาคม', '05'],
  ['พ.ค.', '05'],
  ['พค', '05'],
  ['มิถุนายน', '06'],
  ['มิ.ย.', '06'],
  ['มิย', '06'],
  ['กรกฎาคม', '07'],
  ['ก.ค.', '07'],
  ['กค', '07'],
  ['สิงหาคม', '08'],
  ['ส.ค.', '08'],
  ['สค', '08'],
  ['กันยายน', '09'],
  ['ก.ย.', '09'],
  ['กย', '09'],
  ['ตุลาคม', '10'],
  ['ต.ค.', '10'],
  ['ตค', '10'],
  ['พฤศจิกายน', '11'],
  ['พ.ย.', '11'],
  ['พย', '11'],
  ['ธันวาคม', '12'],
  ['ธ.ค.', '12'],
  ['ธค', '12'],
];

export function roundCurrency(n: number): number {
  if (!Number.isFinite(n)) return 0;
  const rounded = Math.round(n * 100) / 100;
  return Object.is(rounded, -0) ? 0 : rounded;
}

export function isPercentHeader(header: string): boolean {
  const h = (header || '').toLowerCase();
  return (
    h.includes('%') ||
    h.includes('ร้อยละ') ||
    h.includes('อัตรา') ||
    h.includes('สัดส่วน') ||
    h.includes('ความก้าวหน้า') ||
    h.includes('percent') ||
    h.includes('pct') ||
    h.includes('ratio')
  );
}

export function isDisbursedHeader(header: string): boolean {
  const h = (header || '').toLowerCase();
  return (
    h.includes('เบิกจ่าย') ||
    h.includes('ใช้จ่าย') ||
    h.includes('จ่ายจริง') ||
    h.includes('disbursed') ||
    h.includes('spent')
  );
}

export function isRemainingHeader(header: string): boolean {
  const h = (header || '').toLowerCase();
  return (
    h.includes('คงเหลือ') ||
    h.includes('เหลือจ่าย') ||
    h.includes('remaining') ||
    h.includes('balance')
  );
}

export function isTitleLikeHeader(header: string): boolean {
  const h = (header || '').toLowerCase();
  return (
    h.includes('แผนงานงบประมาณ') ||
    h.includes('โครงการ') ||
    h.includes('กิจกรรม')
  );
}

export function isSummaryTotalRow(...cells: string[]): boolean {
  for (const raw of cells) {
    const t = toArabicDigits(String(raw ?? '')).replace(/\s+/g, ' ').trim();
    if (!t) continue;
    if (
      /^(?:รวม|รวมทั้งสิ้น|รวมทั้งหมด|รวมงบประมาณ|รวมงบ|รวมยอด|ยอดรวม|รวมเป็นเงิน|สรุปรวม|สรุปยอด|รวมทั้งโครงการ|total|grand total|subtotal)$/i.test(
        t
      ) ||
      /^(?:รวมทั้งสิ้น|รวมทั้งหมด|รวมงบประมาณ|รวมงบดำเนินงาน|รวมงบฝึกอบรม|รวมยอด|ยอดรวม|รวมเป็นเงิน|รวมหมวด|รวมแผนงาน|รวมผลผลิต|สรุปกรอบงบประมาณ|grand total|subtotal)(?:[\s:：]|$)/i.test(
        t
      )
    ) {
      return true;
    }
  }
  return false;
}

function parseAmount(raw: string): number {
  let text = toArabicDigits(String(raw ?? '')).trim();
  if (!text) return 0;
  if (
    /^[-–—]+(?:\s*(?:บาท|thb|baht))?$/i.test(text) ||
    /^(n\/a|none|null|ไม่มี)$/i.test(text) ||
    /^#[A-Z0-9/!?]+$/i.test(text)
  ) {
    return 0;
  }

  // Standalone percentage values (e.g. "45%", "100.0 %") must never become Baht amounts
  if (/^[-+]?[\d,.]+\s*%$/.test(text)) {
    return 0;
  }

  let isNegative = false;
  if (text.startsWith('(') && text.endsWith(')')) {
    isNegative = true;
    text = text.slice(1, -1).trim();
  }

  let multiplier = 1;
  if (/\d\s*(?:ล้านบาท|ล้าน|ลบ\.?)/.test(text)) {
    multiplier = 1_000_000;
  } else if (/\d\s*(?:พันบาท|พัน)/.test(text)) {
    multiplier = 1_000;
  }

  const cleaned = text
    .replace(/(?:ล้านบาท|ล้าน|ลบ\.?|พันบาท|พัน|บาท|thb|baht)/gi, '')
    .replace(/\.-/g, '')
    .replace(/[,฿$\s]/g, '');

  const match = cleaned.match(/[-+]?\d+(?:\.\d+)?/);
  if (!match) return 0;
  const n = parseFloat(match[0]);
  if (!Number.isFinite(n)) return 0;
  const value = roundCurrency(n * multiplier);
  if (value === 0) return 0;
  return isNegative ? -Math.abs(value) : value;
}

export interface ReconcileBudgetInput {
  hasPlannedCol: boolean;
  hasDisbursedCol: boolean;
  hasRemainingCol: boolean;
  plannedRaw: string;
  disbursedRaw: string;
  remainingRaw: string;
  explicitCompleted: boolean;
  statusText?: string;
}

export function reconcileBudgetAmounts(input: ReconcileBudgetInput): {
  plannedAmount: number;
  disbursedAmount: number;
  isCompleted: boolean;
} {
  const isCellFilled = (raw: string): boolean => {
    const t = toArabicDigits(String(raw ?? '')).trim();
    if (!t || /^(n\/a|none|null|ไม่มี|#n\/a|#value!|#ref!|#div\/0!|#name\?|#num!)$/i.test(t)) {
      return false;
    }
    return true;
  };

  const hasPlannedVal = input.hasPlannedCol && isCellFilled(input.plannedRaw);
  const hasDisbursedVal = input.hasDisbursedCol && isCellFilled(input.disbursedRaw);
  const hasRemainingVal = input.hasRemainingCol && isCellFilled(input.remainingRaw);

  const rawPlanned = hasPlannedVal ? Math.max(0, parseAmount(input.plannedRaw)) : 0;
  const rawDisbursed = hasDisbursedVal ? Math.max(0, parseAmount(input.disbursedRaw)) : 0;
  const rawRemaining = hasRemainingVal ? Math.max(0, parseAmount(input.remainingRaw)) : 0;

  let plannedAmount = rawPlanned;
  let disbursedAmount = rawDisbursed;

  if (plannedAmount > 0) {
    if (hasDisbursedVal && rawDisbursed > 0) {
      disbursedAmount = rawDisbursed;
    } else if (hasDisbursedVal && !hasRemainingVal) {
      disbursedAmount = 0;
    } else if (hasDisbursedVal && hasRemainingVal) {
      const trimmedDisb = toArabicDigits(input.disbursedRaw).trim();
      if (!trimmedDisb && rawRemaining <= plannedAmount) {
        disbursedAmount = roundCurrency(Math.max(0, plannedAmount - rawRemaining));
      } else {
        disbursedAmount = 0;
      }
    } else if (!hasDisbursedVal && hasRemainingVal) {
      if (rawRemaining <= plannedAmount) {
        disbursedAmount = roundCurrency(Math.max(0, plannedAmount - rawRemaining));
      } else {
        disbursedAmount = 0;
      }
    } else {
      disbursedAmount = input.explicitCompleted ? plannedAmount : 0;
    }
  } else if (hasDisbursedVal && hasRemainingVal) {
    plannedAmount = roundCurrency(rawDisbursed + rawRemaining);
    disbursedAmount = rawDisbursed;
  } else if (hasRemainingVal) {
    plannedAmount = rawRemaining;
    disbursedAmount = 0;
  } else if (hasDisbursedVal) {
    plannedAmount = rawDisbursed;
    disbursedAmount = rawDisbursed;
  } else {
    plannedAmount = 0;
    disbursedAmount = 0;
  }

  plannedAmount = roundCurrency(plannedAmount);
  disbursedAmount = roundCurrency(disbursedAmount);

  const st = (input.statusText || '').trim();
  const statusIndicatesDone =
    st.includes('เรียบร้อย') ||
    st.includes('เบิกจ่ายแล้ว') ||
    st.includes('เสร็จสิ้น') ||
    st.includes('เสร็จสมบูรณ์');
  const statusIndicatesNotDone =
    st.includes('ชะลอ') ||
    st.includes('ยกเลิก') ||
    st.includes('อยู่ระหว่าง') ||
    st.includes('วางแผน') ||
    st.includes('รอดำเนินการ') ||
    st.includes('รับคืน') ||
    st.includes('แก้ไข') ||
    st.includes('ตรวจสอบ') ||
    st.includes('เสนอ');

  const isCompleted =
    input.explicitCompleted ||
    statusIndicatesDone ||
    (!statusIndicatesNotDone && plannedAmount > 0 && disbursedAmount >= plannedAmount);

  return { plannedAmount, disbursedAmount, isCompleted };
}

function inferCategory(budgetSection: string, title: string): ExpenseCategory {
  const t = `${budgetSection} ${title}`;
  if (
    budgetSection.includes('ฝึกอบรม') ||
    t.includes('อบรม') ||
    t.includes('สัมมนา') ||
    t.includes('ประชุม') ||
    t.includes('หลักสูตร') ||
    t.includes('เวทีแลกเปลี่ยน') ||
    t.includes('มหกรรม')
  ) {
    return 'ค่าจัดอบรม / สัมมนา / ประชุมเชิงปฏิบัติการ';
  }
  if (t.includes('E-Library') || t.includes('จัดหาหนังสือ') || t.includes('วัสดุ')) {
    return 'ค่าวัสดุสำนักงาน / อุปกรณ์';
  }
  if (t.includes('ครุภัณฑ์') || t.includes('ลงทุน') || t.includes('ระบบ')) {
    return 'ค่าครุภัณฑ์ / งบลงทุน';
  }
  if (t.includes('จัดสรร') || t.includes('เครือข่าย') || t.includes('อุดหนุน')) {
    return 'งบเงินอุดหนุน / รายจ่ายอื่น';
  }
  return 'ค่าตอบแทน / ค่าเบี้ยประชุม / ค่าใช้สอย';
}

export function normalizeQuarterLabel(raw: string): string {
  const cleaned = toArabicDigits(raw || '').trim();
  if (!cleaned) return '';
  const rangeMatch = cleaned.match(/([1-4])\s*[-–/]\s*([1-4])/);
  if (rangeMatch) return `${rangeMatch[1]}-${rangeMatch[2]}`;
  const singleMatch = cleaned.match(/([1-4])/);
  return singleMatch ? singleMatch[1] : cleaned;
}

function quarterToIsoDate(targetQuarter: string, fiscalYear: FiscalYear): string {
  const beYear = parseInt(toArabicDigits(fiscalYear), 10) || 2570;
  const ceYear = beYear - 543;
  const q = normalizeQuarterLabel(targetQuarter);
  if (q.startsWith('1')) return `${ceYear - 1}-11-15`;
  if (q.startsWith('2')) return `${ceYear}-01-20`;
  if (q.startsWith('3')) return `${ceYear}-04-15`;
  if (q.startsWith('4')) return `${ceYear}-07-15`;
  return `${ceYear - 1}-10-15`;
}

function normalizeSentDate(raw: string): string {
  const v = toArabicDigits(raw || '').trim();
  if (!v) return '';
  // Handle typo like 24/10/1968 -> 24/10/2568 if year 19xx appears in Thai BE data
  const m = v.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (m) {
    const yr = parseInt(m[3], 10);
    if (yr >= 1960 && yr <= 1999) {
      return `${m[1]}/${m[2]}/${yr + 600}`;
    }
  }
  return v;
}

/**
 * Parses Thai short date like "19.10.69", "8/10/2569", or "19 ต.ค. 2569" into ISO YYYY-MM-DD.
 */
export function parseThaiShortDateToIso(raw: string, fallbackIso: string): string {
  const v = toArabicDigits(raw || '').trim();
  if (!v) return fallbackIso;
  if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return v;

  const isoPrefix = v.match(/^(\d{4})-(\d{2})-(\d{2})T/);
  if (isoPrefix) return `${isoPrefix[1]}-${isoPrefix[2]}-${isoPrefix[3]}`;

  const m = v.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{2,4})$/);
  if (m) {
    const day = m[1].padStart(2, '0');
    const month = m[2].padStart(2, '0');
    let year = parseInt(m[3], 10);
    if (year < 100) {
      year = 2500 + year - 543;
    } else if (year > 2400) {
      year -= 543;
    }
    return `${year}-${month}-${day}`;
  }

  for (const [monthName, monthNum] of THAI_MONTH_INDEX_MAP) {
    if (v.includes(monthName)) {
      const dm = v.match(/(\d{1,2})\s*[^\d]+\s*(\d{2,4})/);
      if (dm) {
        const day = dm[1].padStart(2, '0');
        let year = parseInt(dm[2], 10);
        if (year < 100) year = 2500 + year - 543;
        else if (year > 2400) year -= 543;
        return `${year}-${monthNum}-${day}`;
      }
    }
  }

  return fallbackIso;
}

interface RawParsedCsvRow {
  rowIndex: number;
  itemNo: string;
  unitRaw: string;
  projectText: string;
  budget: number;
  budgetRaw: string;
  disbursedRaw: string;
  remainingRaw: string;
  venue: string;
  completedRaw: string;
  approvalStatus: string;
  sentFromPlanDate: string;
  targetQuarter: string;
  scheduleText: string;
  targetGroup: string;
  outcomeSummary: string;
}

/**
 * Parses the attached Thai operational plan CSV schema:
 * ที่, กลุ่มงาน, โครงการ, งบประมาณ, สถานที่, ดำเนินการเรียบร้อย, สถานะขออนุมัติโครงการ,
 * ออกจากกง.ปสผ., ดำเนินการไตรมาส, กำหนดดำเนินการ วัน/เดือน/ปี, กลุ่มเป้าหมาย, ผลการดำเนินงาน
 */
export function parseOperationalPlanMatrix(
  matrix: string[][],
  fiscalYear: FiscalYear,
  units: DepartmentUnit[] = DEFAULT_UNITS
): BudgetRecord[] {
  if (matrix.length < 2) return [];

  // Scan first 15 rows to locate the true header row (handles title banners above headers)
  let headerIdx = -1;
  for (let r = 0; r < Math.min(matrix.length, 15); r++) {
    const cells = matrix[r].map((c) => (c || '').trim());
    const hasUnit = cells.some((h) => h.includes('กลุ่มงาน') || h.includes('หน่วยงาน'));
    const hasProj = cells.some((h) => h.includes('โครงการ') || h.includes('กิจกรรม'));
    if (hasUnit && hasProj) {
      headerIdx = r;
      break;
    }
  }

  if (headerIdx === -1) {
    return [];
  }

  const headerRow = matrix[headerIdx].map((c) => (c || '').replace(/\s+/g, ' ').trim());

  // Check if this is our own app's exported CSV/Excel format (has "งบประมาณตามแผน" & "เบิกจ่ายจริง")
  const isAppExportFormat =
    headerRow.some((h) => h.includes('งบประมาณตามแผน')) &&
    headerRow.some((h) => h.includes('เบิกจ่ายจริง'));
  if (isAppExportFormat) {
    return [];
  }

  const findCol = (predicates: Array<(h: string, idx: number) => boolean>, fallback: number): number => {
    for (const pred of predicates) {
      const idx = headerRow.findIndex((h, i) => pred(h, i));
      if (idx !== -1) return idx;
    }
    return fallback >= 0 && fallback < headerRow.length ? fallback : -1;
  };

  const projectTextCol = findCol(
    [(h) => h === 'โครงการ', (h) => h.includes('โครงการ') && !h.includes('ขออนุมัติ') && !h.includes('หลัก'), (h) => h.includes('กิจกรรม')],
    2
  );

  const colIdx = {
    itemNo: findCol([(h) => h === 'ที่', (h) => h.startsWith('ที่/'), (h) => h.includes('ลำดับ')], 0),
    unitRaw: findCol([(h) => h.includes('กลุ่มงาน') && !h.includes('รับคืน'), (h) => h.includes('หน่วยงาน')], 1),
    projectText: projectTextCol,
    budget: findCol(
      [
        (h, i) => i !== projectTextCol && !isPercentHeader(h) && !isDisbursedHeader(h) && !isRemainingHeader(h) && !isTitleLikeHeader(h) && (h.includes('งบประมาณ') || h.includes('วงเงิน') || h.includes('จัดสรร') || h.includes('จำนวนเงิน')),
      ],
      3
    ),
    disbursed: findCol(
      [
        (h, i) => i !== projectTextCol && !isPercentHeader(h) && !isRemainingHeader(h) && isDisbursedHeader(h),
      ],
      -1
    ),
    remaining: findCol(
      [
        (h, i) => i !== projectTextCol && !isPercentHeader(h) && isRemainingHeader(h),
      ],
      -1
    ),
    venue: findCol([(h) => h.includes('สถานที่'), (h) => h.includes('พื้นที่')], 4),
    completedRaw: findCol([(h) => h.includes('ดำเนินการเรียบร้อย'), (h) => h.includes('แล้วเสร็จ')], 5),
    approvalStatus: findCol([(h) => h.includes('ขออนุมัติ'), (h) => h.includes('สถานะขอ')], 6),
    sentFromPlanDate: findCol([(h) => h.includes('ปสผ'), (h) => h.includes('ออกจาก')], 7),
    targetQuarter: findCol([(h) => h.includes('ไตรมาส')], 8),
    scheduleText: findCol([(h) => h.includes('กำหนดดำเนินการ'), (h) => h.includes('วัน/เดือน/ปี')], 9),
    targetGroup: findCol([(h) => h.includes('กลุ่มเป้าหมาย'), (h) => h.includes('เป้าหมาย')], 10),
    outcomeSummary: findCol([(h) => h.includes('ผลการดำเนินงาน'), (h) => h.includes('สรุปผล')], 11),
  };

  let currentSection = 'งบดำเนินงาน';
  let currentOutput = 'ผลผลิตที่ 1 การจัดการฐานข้อมูลเพื่อการพัฒนาชุมชน';
  let currentParentUnit: DepartmentUnit = units[0];
  let currentParentApproval = '';
  let currentParentSentDate = '';
  let currentParentNo = '';

  const parsedRows: Array<
    RawParsedCsvRow & {
      section: string;
      output: string;
      resolvedUnit: DepartmentUnit;
      isSectionOrOutputHeader: boolean;
      subItemNo: string;
    }
  > = [];

  const getCell = (cols: string[], idx: number): string =>
    idx >= 0 && idx < cols.length ? (cols[idx] || '').trim() : '';

  for (let i = headerIdx + 1; i < matrix.length; i++) {
    const cols = matrix[i];
    if (!cols || cols.every((c) => !c || !c.trim())) continue;

    const itemNo = toArabicDigits(getCell(cols, colIdx.itemNo));
    const unitRaw = getCell(cols, colIdx.unitRaw);
    const projectText = getCell(cols, colIdx.projectText);
    const budgetRaw = getCell(cols, colIdx.budget);
    const disbursedRaw = getCell(cols, colIdx.disbursed);
    const remainingRaw = getCell(cols, colIdx.remaining);
    const budget = parseAmount(budgetRaw);
    const venue = getCell(cols, colIdx.venue);
    const completedRaw = getCell(cols, colIdx.completedRaw).toUpperCase();
    const approvalStatus = getCell(cols, colIdx.approvalStatus);
    const sentFromPlanDate = normalizeSentDate(getCell(cols, colIdx.sentFromPlanDate));
    const targetQuarter = normalizeQuarterLabel(getCell(cols, colIdx.targetQuarter));
    const scheduleText = getCell(cols, colIdx.scheduleText);
    const targetGroup = getCell(cols, colIdx.targetGroup);
    const outcomeSummary = getCell(cols, colIdx.outcomeSummary);

    if (!projectText && budget === 0 && !disbursedRaw && !remainingRaw) continue;
    // Stop if reaching exported summary footer
    if (projectText.startsWith('สรุปกรอบงบประมาณ') || itemNo.startsWith('สรุปกรอบงบประมาณ')) {
      break;
    }
    // Skip subtotal / total summary rows so budgets are never double-counted
    if (isSummaryTotalRow(itemNo, unitRaw, projectText)) {
      continue;
    }

    // Detect Section header rows ("งบดำเนินงาน", "งบฝึกอบรม", etc.)
    if (!itemNo && !unitRaw && budget === 0 && (projectText.startsWith('งบ') || projectText.includes('งบฝึกอบรม'))) {
      currentSection = projectText;
      if (projectText.includes('ฝึกอบรม')) {
        currentOutput = 'โครงการฝึกอบรมบุคลากรกรมการพัฒนาชุมชน';
      }
      continue;
    }

    // Detect Output header rows ("ผลผลิตที่ 1 ...", "ผลผลิตที่ 2 ...")
    if (!itemNo && !unitRaw && budget === 0 && projectText.includes('ผลผลิตที่')) {
      currentOutput = projectText;
      continue;
    }

    // Main numbered project row (has itemNo and unitRaw)
    if (itemNo && unitRaw) {
      currentParentUnit = resolveUnitByLabel(unitRaw, units);
      currentParentNo = itemNo;
      currentParentApproval = approvalStatus;
      currentParentSentDate = sentFromPlanDate;
    }

    const subMatch = projectText.match(/^(\d+(?:\.\d+)+)\s+(.+)$/);
    const subItemNo = subMatch ? subMatch[1] : itemNo || currentParentNo;

    parsedRows.push({
      rowIndex: i,
      itemNo,
      unitRaw,
      projectText: subMatch ? subMatch[2].trim() : projectText,
      budget,
      budgetRaw,
      disbursedRaw,
      remainingRaw,
      venue,
      completedRaw,
      approvalStatus: approvalStatus || currentParentApproval,
      sentFromPlanDate: sentFromPlanDate || currentParentSentDate,
      targetQuarter,
      scheduleText,
      targetGroup,
      outcomeSummary,
      section: currentSection,
      output: currentOutput,
      resolvedUnit: unitRaw ? resolveUnitByLabel(unitRaw, units) : currentParentUnit,
      isSectionOrOutputHeader: false,
      subItemNo,
    });
  }

  // Filter out parent summary rows that immediately precede sub-activities (avoid double counting budget)
  const executableRows = parsedRows.filter((row, idx) => {
    const nextRow = parsedRows[idx + 1];
    const hasChildren =
      Boolean(row.itemNo) &&
      Boolean(row.unitRaw) &&
      nextRow &&
      !nextRow.itemNo &&
      !nextRow.unitRaw;
    if (hasChildren) return false;

    // Also handle mid-level group header like "3.2 กิจกรรมยกย่องเชิดชูเกียรติ" followed by "3.2.1 ..."
    const isMidParent =
      !row.completedRaw &&
      nextRow &&
      nextRow.subItemNo.startsWith(`${row.subItemNo}.`);
    if (isMidParent) return false;

    return true;
  });

  const now = new Date().toISOString();

  // Map back parent project titles for sub-activities
  const parentTitlesByPrefix = new Map<string, { title: string; unit: DepartmentUnit; approval: string; sentDate: string }>();
  for (const r of parsedRows) {
    if (r.itemNo && r.unitRaw) {
      parentTitlesByPrefix.set(`${r.section}::${r.output}::${r.itemNo}`, {
        title: r.projectText,
        unit: r.resolvedUnit,
        approval: r.approvalStatus,
        sentDate: r.sentFromPlanDate,
      });
    }
  }

  return executableRows.map((row, idx) => {
    const topPrefix = row.subItemNo.split('.')[0];
    const parentInfo = parentTitlesByPrefix.get(`${row.section}::${row.output}::${topPrefix}`);
    const isSubActivity = !row.itemNo && !row.unitRaw;
    const explicitCompleted =
      row.completedRaw === 'TRUE' ||
      row.completedRaw === 'YES' ||
      row.completedRaw === '1' ||
      row.completedRaw === 'ใช่' ||
      row.completedRaw.includes('เรียบร้อย') ||
      row.completedRaw.includes('เสร็จ') ||
      row.completedRaw === '✓';

    const reconciled = reconcileBudgetAmounts({
      hasPlannedCol: colIdx.budget !== -1,
      hasDisbursedCol: colIdx.disbursed !== -1,
      hasRemainingCol: colIdx.remaining !== -1,
      plannedRaw: row.budgetRaw,
      disbursedRaw: row.disbursedRaw,
      remainingRaw: row.remainingRaw,
      explicitCompleted,
      statusText: row.approvalStatus,
    });

    const isCompleted = reconciled.isCompleted;
    const status: RecordStatus = isCompleted
      ? 'ดำเนินการเรียบร้อยแล้ว'
      : row.approvalStatus.includes('รับคืน') || row.sentFromPlanDate
        ? 'อยู่ระหว่างดำเนินการ'
        : 'วางแผน / รอดำเนินการ';

    const resolvedUnit = isSubActivity && parentInfo ? parentInfo.unit : row.resolvedUnit;
    const resolvedApproval = row.approvalStatus || parentInfo?.approval || '';
    const resolvedSentDate = row.sentFromPlanDate || parentInfo?.sentDate || '';
    const resolvedParentTitle = isSubActivity && parentInfo ? parentInfo.title : '';

    return {
      id: `imp-${fiscalYear}-${idx + 1}-${Math.random().toString(36).slice(2, 5)}`,
      fiscalYear,
      unitId: resolvedUnit.id,
      unitName: resolvedUnit.name,
      planCode: `${row.section === 'งบฝึกอบรม' ? 'TRN' : 'OPR'}-${fiscalYear}-${row.subItemNo || String(idx + 1)}`,
      title: row.projectText,
      category: inferCategory(row.section, row.projectText),
      recordType: isCompleted ? 'เบิกจ่ายจริง' : 'งบจัดสรร / แผนงบ',
      plannedAmount: reconciled.plannedAmount,
      disbursedAmount: reconciled.disbursedAmount,
      status,
      actionDate: quarterToIsoDate(row.targetQuarter, fiscalYear),
      documentRef: '',
      note: row.outcomeSummary || '',
      updatedAt: now,
      budgetSection: row.section,
      outputName: row.output,
      itemNo: row.subItemNo,
      parentTitle: resolvedParentTitle,
      venue: row.venue,
      isCompleted,
      approvalStatus: resolvedApproval,
      sentFromPlanDate: resolvedSentDate,
      targetQuarter: row.targetQuarter,
      scheduleText: row.scheduleText,
      targetGroup: row.targetGroup,
      outcomeSummary: row.outcomeSummary,
    };
  });
}

/**
 * Parses the S01 Project Approval Status sheet schema:
 * ที่, แผนงานงบประมาณ/ผลผลิต/โครงการ/กิจกรรม, งบประมาณ, กลุ่มงาน,
 * วันที่รับเรื่อง, สถานะปัจจุบัน, ประเด็นสำคัญ, ขั้นตอนต่อไป
 */
export function parseProjectApprovalStatusMatrix(
  matrix: string[][],
  fiscalYear: FiscalYear,
  units: DepartmentUnit[] = DEFAULT_UNITS
): BudgetRecord[] {
  if (matrix.length < 2) return [];

  let headerIdx = -1;
  for (let r = 0; r < Math.min(matrix.length, 20); r++) {
    const cells = matrix[r].map((c) => (c || '').replace(/\s+/g, ' ').trim());
    const hasProj = cells.some(
      (h) => h.includes('โครงการ') || h.includes('แผนงานงบประมาณ') || h.includes('กิจกรรม')
    );
    const hasApprovalCols =
      cells.some((h) => h.includes('สถานะปัจจุบัน') || h.includes('วันที่รับเรื่อง')) &&
      cells.some(
        (h) => h.includes('ประเด็นสำคัญ') || h.includes('ขั้นตอนต่อไป') || h.includes('หมายเหตุ')
      );
    if (hasProj && hasApprovalCols) {
      headerIdx = r;
      break;
    }
  }

  if (headerIdx === -1) return [];

  // Extract banner context (quarter & year) and footer timestamp ("ข้อมูล ณ วันที่ ...")
  const bannerText = matrix
    .slice(0, headerIdx)
    .flat()
    .join(' ')
    .replace(/\s+/g, ' ');
  let defaultQuarter = '1-2';
  const qRangeMatch = bannerText.match(/ไตรมาส(?:มาส)?\s*([1-4])\s*[-–]\s*([1-4])/);
  if (qRangeMatch) {
    defaultQuarter = `${qRangeMatch[1]}-${qRangeMatch[2]}`;
  } else {
    const qSingle = bannerText.match(/ไตรมาส(?:มาส)?\s*([1-4])/);
    if (qSingle) defaultQuarter = qSingle[1];
  }

  let dataAsOf = '';
  for (let r = matrix.length - 1; r > headerIdx; r--) {
    const joined = matrix[r].map((c) => (c || '').trim()).filter(Boolean).join(' ');
    if (joined.includes('ข้อมูล ณ วันที่') || joined.startsWith('ณ วันที่')) {
      dataAsOf = joined;
      break;
    }
  }

  const headerRow = matrix[headerIdx].map((c) => (c || '').replace(/\s+/g, ' ').trim());
  const findCol = (predicates: Array<(h: string, idx: number) => boolean>, fallback: number): number => {
    for (const pred of predicates) {
      const idx = headerRow.findIndex((h, i) => pred(h, i));
      if (idx !== -1) return idx;
    }
    return fallback >= 0 && fallback < headerRow.length ? fallback : -1;
  };

  const titleCol = findCol(
    [
      (h) => h.includes('แผนงานงบประมาณ'),
      (h) => h.includes('โครงการ') && !h.includes('ขออนุมัติ') && !h.includes('หลัก'),
      (h) => h.includes('กิจกรรม'),
    ],
    1
  );

  const colIdx = {
    itemNo: findCol([(h) => h === 'ที่', (h) => h.startsWith('ที่/'), (h) => h.includes('ลำดับ')], 0),
    title: titleCol,
    budget: findCol(
      [
        (h, i) =>
          i !== titleCol &&
          !isPercentHeader(h) &&
          !isDisbursedHeader(h) &&
          !isRemainingHeader(h) &&
          !isTitleLikeHeader(h) &&
          (h.includes('งบประมาณ') ||
            h.includes('วงเงิน') ||
            h.includes('จัดสรร') ||
            h.includes('จำนวนเงิน') ||
            h === 'งบ'),
      ],
      2
    ),
    disbursed: findCol(
      [
        (h, i) =>
          i !== titleCol &&
          !isPercentHeader(h) &&
          !isRemainingHeader(h) &&
          isDisbursedHeader(h),
      ],
      -1
    ),
    remaining: findCol(
      [
        (h, i) =>
          i !== titleCol &&
          !isPercentHeader(h) &&
          isRemainingHeader(h),
      ],
      -1
    ),
    unitRaw: findCol(
      [(h) => h.includes('กลุ่มงาน') && !h.includes('รับคืน'), (h) => h.includes('หน่วยงาน'), (h) => h.includes('สังกัด')],
      3
    ),
    receivedDate: findCol([(h) => h.includes('วันที่รับเรื่อง'), (h) => h.includes('รับเรื่อง')], 4),
    sentFromPlanDate: findCol([(h) => h.includes('ออกจาก') && h.includes('ปสผ')], -1),
    currentState: findCol(
      [(h) => h.includes('สถานะปัจจุบัน'), (h) => h.includes('สถานะขออนุมัติ'), (h) => h === 'สถานะ'],
      5
    ),
    keyIssue: findCol(
      [(h) => h.includes('ประเด็นสำคัญ'), (h) => h.includes('ประเด็น'), (h) => h.includes('หมายเหตุ')],
      6
    ),
    nextStep: findCol([(h) => h.includes('ขั้นตอนต่อไป'), (h) => h.includes('ดำเนินการต่อ')], 7),
    completedRaw: findCol([(h) => h.includes('ดำเนินการเรียบร้อย'), (h) => h.includes('แล้วเสร็จ')], -1),
    targetQuarter: findCol([(h) => h.includes('ไตรมาส')], -1),
    venue: findCol([(h) => h.includes('สถานที่'), (h) => h.includes('พื้นที่')], -1),
    targetGroup: findCol([(h) => h.includes('กลุ่มเป้าหมาย')], -1),
    budgetSection: findCol([(h) => h.includes('หมวดงบ')], -1),
    outputName: findCol([(h) => h.includes('ผลผลิต')], -1),
    executiveNote: findCol([(h) => h.includes('ข้อสั่งการ')], -1),
    documentRef: findCol([(h) => h.includes('เอกสาร'), (h) => h.includes('ลิงก์'), (h) => h.toLowerCase().includes('url')], -1),
  };

  const getCell = (cols: string[], idx: number): string =>
    idx >= 0 && idx < cols.length ? (cols[idx] || '').trim() : '';

  const now = new Date().toISOString();
  const records: BudgetRecord[] = [];
  const usedIds = new Set<string>();
  let lastResolvedUnit = units[0];
  let currentSectionHeader = '';
  let currentOutputHeader = '';

  for (let i = headerIdx + 1; i < matrix.length; i++) {
    const cols = matrix[i];
    if (!cols || cols.every((c) => !c || !c.trim())) continue;

    const joinedRow = cols.map((c) => (c || '').trim()).filter(Boolean).join(' ');
    if (
      joinedRow.startsWith('ข้อมูล ณ วันที่') ||
      joinedRow.startsWith('ณ วันที่') ||
      joinedRow.startsWith('หมายเหตุ') ||
      joinedRow.startsWith('สรุปกรอบงบประมาณ') ||
      joinedRow.startsWith('รวมทั้งสิ้น')
    ) {
      continue;
    }

    const rawTitle = getCell(cols, colIdx.title)
      .replace(/\s*\n+\s*/g, ' ')
      .replace(/\s{2,}/g, ' ')
      .trim();
    const itemNo = toArabicDigits(getCell(cols, colIdx.itemNo));
    const budgetRaw = getCell(cols, colIdx.budget);
    const disbursedRaw = getCell(cols, colIdx.disbursed);
    const remainingRaw = getCell(cols, colIdx.remaining);
    const unitRaw = getCell(cols, colIdx.unitRaw);

    if (isSummaryTotalRow(itemNo, unitRaw, rawTitle)) continue;

    const budget = parseAmount(budgetRaw);
    if (!rawTitle && budget === 0 && !disbursedRaw && !remainingRaw) continue;

    // Detect mid-table section/output headers (only when no itemNo, unit, or budget)
    if (!itemNo && !unitRaw && budget === 0 && !disbursedRaw && !remainingRaw) {
      if (rawTitle.startsWith('งบ') || rawTitle.includes('งบฝึกอบรม')) {
        currentSectionHeader = rawTitle;
        continue;
      }
      if (rawTitle.includes('ผลผลิตที่')) {
        currentOutputHeader = rawTitle;
        continue;
      }
    }

    if (!rawTitle && !itemNo) continue;

    const receivedDate = toArabicDigits(getCell(cols, colIdx.receivedDate));
    const sentFromPlanDate = normalizeSentDate(getCell(cols, colIdx.sentFromPlanDate));
    const currentState = getCell(cols, colIdx.currentState);
    const keyIssue = getCell(cols, colIdx.keyIssue)
      .replace(/\s*\n+\s*/g, ' · ')
      .replace(/\s{2,}/g, ' ')
      .trim();
    const nextStep = getCell(cols, colIdx.nextStep)
      .replace(/\s*\n+\s*/g, ' · ')
      .replace(/\s{2,}/g, ' ')
      .trim();
    const completedRaw = getCell(cols, colIdx.completedRaw).toUpperCase();
    const rowQuarter = normalizeQuarterLabel(getCell(cols, colIdx.targetQuarter)) || defaultQuarter;
    const venue = getCell(cols, colIdx.venue);
    const targetGroup = getCell(cols, colIdx.targetGroup);
    const explicitSection = getCell(cols, colIdx.budgetSection);
    const explicitOutput = getCell(cols, colIdx.outputName);
    const explicitExecutiveNote = getCell(cols, colIdx.executiveNote);
    const documentRef = getCell(cols, colIdx.documentRef);

    let resolvedUnit: DepartmentUnit;
    if (unitRaw) {
      resolvedUnit = resolveUnitByLabel(unitRaw, units);
      lastResolvedUnit = resolvedUnit;
    } else if (!itemNo && lastResolvedUnit) {
      resolvedUnit = lastResolvedUnit;
    } else {
      resolvedUnit = units[0];
    }

    const isTrainingBudget =
      rawTitle.includes('งบอบรม') ||
      rawTitle.includes('ฝึกอบรม') ||
      rawTitle.includes('หลักสูตร') ||
      rawTitle.includes('ประชุมเชิงปฏิบัติการ') ||
      currentSectionHeader.includes('ฝึกอบรม');
    const budgetSection =
      explicitSection ||
      (rawTitle.includes('งบอบรม') || currentSectionHeader.includes('ฝึกอบรม')
        ? 'งบฝึกอบรม'
        : currentSectionHeader || 'งบดำเนินงาน');
    const outputName =
      explicitOutput ||
      currentOutputHeader ||
      (isTrainingBudget
        ? 'โครงการฝึกอบรมบุคลากรกรมการพัฒนาชุมชน'
        : 'ผลผลิตที่ 1 การจัดการฐานข้อมูลเพื่อการพัฒนาชุมชน');

    const fallbackDate = quarterToIsoDate(rowQuarter, fiscalYear);
    const actionDate = parseThaiShortDateToIso(receivedDate, fallbackDate);

    const explicitCompleted =
      completedRaw === 'TRUE' ||
      completedRaw === 'YES' ||
      completedRaw === '1' ||
      completedRaw === 'ใช่' ||
      completedRaw.includes('เรียบร้อย') ||
      completedRaw.includes('เสร็จ') ||
      completedRaw === '✓' ||
      currentState.includes('เสร็จสิ้น') ||
      currentState.includes('เสร็จสมบูรณ์') ||
      currentState.includes('เบิกจ่ายแล้ว') ||
      currentState.includes('เรียบร้อย');
    const isCancelled = currentState.includes('ชะลอ') || currentState.includes('ยกเลิก');

    const reconciled = reconcileBudgetAmounts({
      hasPlannedCol: colIdx.budget !== -1,
      hasDisbursedCol: colIdx.disbursed !== -1,
      hasRemainingCol: colIdx.remaining !== -1,
      plannedRaw: budgetRaw,
      disbursedRaw,
      remainingRaw,
      explicitCompleted,
      statusText: currentState,
    });

    const isCompleted = isCancelled ? false : reconciled.isCompleted;
    const status: RecordStatus = isCancelled
      ? 'ชะลอ/ยกเลิก'
      : isCompleted
        ? 'ดำเนินการเรียบร้อยแล้ว'
        : 'อยู่ระหว่างดำเนินการ';

    const baseId = `s01-${fiscalYear}-${itemNo || records.length + 1}`;
    let recordId = baseId;
    let suffix = 2;
    while (usedIds.has(recordId)) {
      recordId = `${baseId}-${suffix}`;
      suffix++;
    }
    usedIds.add(recordId);

    const baseRecord: BudgetRecord = {
      id: recordId,
      fiscalYear,
      unitId: resolvedUnit.id,
      unitName: resolvedUnit.name,
      planCode: `${budgetSection === 'งบฝึกอบรม' ? 'TRN' : 'OPR'}-${fiscalYear}-${itemNo || String(records.length + 1)}`,
      title: rawTitle,
      category: inferCategory(budgetSection, rawTitle),
      recordType: isCompleted ? 'เบิกจ่ายจริง' : 'งบจัดสรร / แผนงบ',
      plannedAmount: reconciled.plannedAmount,
      disbursedAmount: reconciled.disbursedAmount,
      status,
      actionDate,
      documentRef,
      note: keyIssue,
      updatedAt: now,
      budgetSection,
      outputName,
      itemNo,
      parentTitle: '',
      venue,
      isCompleted,
      approvalStatus: currentState || 'ตรวจสอบภายใน',
      sentFromPlanDate,
      targetQuarter: rowQuarter,
      scheduleText: receivedDate ? `รับเรื่อง ${receivedDate}` : '',
      targetGroup,
      outcomeSummary: nextStep ? `ขั้นตอนต่อไป: ${nextStep}` : '',
      receivedDate,
      keyIssue,
      nextStep,
      dataAsOf: dataAsOf || undefined,
      executiveNote:
        explicitExecutiveNote ||
        (keyIssue && nextStep
          ? `${keyIssue} → ${nextStep}`
          : keyIssue || nextStep || ''),
    };

    const resolved = resolveTrackingDetails(baseRecord);
    records.push({
      ...baseRecord,
      trackingStage: resolved.stage,
      progressPct: resolved.progressPct,
      riskLevel: resolved.riskLevel,
    });
  }

  return records;
}

/**
 * Generic fallback parser for custom Google Sheets or CSV tables that have at least
 * a title/project/item column and a budget/amount column.
 */
export function parseGenericBudgetMatrix(
  matrix: string[][],
  fiscalYear: FiscalYear,
  units: DepartmentUnit[] = DEFAULT_UNITS
): BudgetRecord[] {
  if (matrix.length < 2) return [];

  let headerIdx = -1;
  for (let r = 0; r < Math.min(matrix.length, 20); r++) {
    const cells = matrix[r].map((c) => (c || '').replace(/\s+/g, ' ').trim().toLowerCase());
    const hasTitle = cells.some(
      (h) =>
        h.includes('โครงการ') ||
        h.includes('กิจกรรม') ||
        h.includes('รายการ') ||
        h.includes('แผนงาน') ||
        h.includes('ชื่อ') ||
        h.includes('title') ||
        h.includes('project')
    );
    const hasAmount = cells.some(
      (h) =>
        h.includes('งบ') ||
        h.includes('วงเงิน') ||
        h.includes('จำนวนเงิน') ||
        h.includes('เบิกจ่าย') ||
        h.includes('amount') ||
        h.includes('budget')
    );
    if (hasTitle && hasAmount) {
      headerIdx = r;
      break;
    }
  }

  if (headerIdx === -1) return [];

  const headerRow = matrix[headerIdx].map((c) => (c || '').replace(/\s+/g, ' ').trim());
  const findCol = (predicates: Array<(h: string, idx: number) => boolean>, fallback: number): number => {
    for (const pred of predicates) {
      const idx = headerRow.findIndex((h, i) => pred(h, i));
      if (idx !== -1) return idx;
    }
    return fallback >= 0 && fallback < headerRow.length ? fallback : -1;
  };

  const titleCol = findCol(
    [
      (h) => h.includes('แผนงานงบประมาณ'),
      (h) => h.includes('โครงการ') && !h.includes('ขออนุมัติ'),
      (h) => h.includes('กิจกรรม'),
      (h) => h.includes('รายการ'),
      (h) => h.toLowerCase().includes('title') || h.toLowerCase().includes('project'),
    ],
    1
  );

  const colIdx = {
    itemNo: findCol([(h) => h === 'ที่', (h) => h.includes('ลำดับ'), (h) => h === '#'], 0),
    title: titleCol,
    budget: findCol(
      [
        (h, i) =>
          i !== titleCol &&
          !isPercentHeader(h) &&
          !isDisbursedHeader(h) &&
          !isRemainingHeader(h) &&
          (h.includes('งบ') || h.includes('วงเงิน') || h.includes('จำนวนเงิน') || h.toLowerCase().includes('budget') || h.toLowerCase().includes('amount')),
      ],
      2
    ),
    disbursed: findCol(
      [(h, i) => i !== titleCol && !isPercentHeader(h) && !isRemainingHeader(h) && isDisbursedHeader(h)],
      -1
    ),
    remaining: findCol(
      [(h, i) => i !== titleCol && !isPercentHeader(h) && isRemainingHeader(h)],
      -1
    ),
    unitRaw: findCol([(h) => h.includes('กลุ่มงาน'), (h) => h.includes('หน่วยงาน'), (h) => h.includes('สังกัด')], -1),
    status: findCol([(h) => h.includes('สถานะ'), (h) => h.toLowerCase().includes('status')], -1),
    date: findCol([(h) => h.includes('วันที่'), (h) => h.includes('กำหนด')], -1),
    quarter: findCol([(h) => h.includes('ไตรมาส')], -1),
    note: findCol([(h) => h.includes('หมายเหตุ'), (h) => h.includes('ประเด็น'), (h) => h.includes('ข้อสั่งการ')], -1),
  };

  const getCell = (cols: string[], idx: number): string =>
    idx >= 0 && idx < cols.length ? (cols[idx] || '').trim() : '';

  let dataAsOf = '';
  for (let r = matrix.length - 1; r > headerIdx; r--) {
    const joined = matrix[r].map((c) => (c || '').trim()).filter(Boolean).join(' ');
    if (joined.includes('ข้อมูล ณ วันที่') || joined.startsWith('ณ วันที่')) {
      dataAsOf = joined;
      break;
    }
  }

  const now = new Date().toISOString();
  const records: BudgetRecord[] = [];
  const usedIds = new Set<string>();

  for (let i = headerIdx + 1; i < matrix.length; i++) {
    const cols = matrix[i];
    if (!cols || cols.every((c) => !c || !c.trim())) continue;

    const joined = cols.map((c) => (c || '').trim()).filter(Boolean).join(' ');
    if (joined.startsWith('ข้อมูล ณ วันที่') || joined.startsWith('ณ วันที่') || joined.startsWith('หมายเหตุ')) {
      continue;
    }

    const itemNo = toArabicDigits(getCell(cols, colIdx.itemNo));
    const title = getCell(cols, colIdx.title).replace(/\s*\n+\s*/g, ' ').trim();
    const unitRaw = getCell(cols, colIdx.unitRaw);
    if (!title || isSummaryTotalRow(itemNo, unitRaw, title)) continue;

    const budgetRaw = getCell(cols, colIdx.budget);
    const disbursedRaw = getCell(cols, colIdx.disbursed);
    const remainingRaw = getCell(cols, colIdx.remaining);
    const statusText = getCell(cols, colIdx.status);
    const dateRaw = getCell(cols, colIdx.date);
    const quarterRaw = normalizeQuarterLabel(getCell(cols, colIdx.quarter));
    const note = getCell(cols, colIdx.note);

    const reconciled = reconcileBudgetAmounts({
      hasPlannedCol: colIdx.budget !== -1,
      hasDisbursedCol: colIdx.disbursed !== -1,
      hasRemainingCol: colIdx.remaining !== -1,
      plannedRaw: budgetRaw,
      disbursedRaw,
      remainingRaw,
      explicitCompleted: false,
      statusText,
    });

    if (reconciled.plannedAmount === 0 && reconciled.disbursedAmount === 0 && !itemNo) {
      continue;
    }

    const resolvedUnit = unitRaw ? resolveUnitByLabel(unitRaw, units) : units[0];
    const isCancelled = statusText.includes('ชะลอ') || statusText.includes('ยกเลิก');
    const isCompleted = isCancelled ? false : reconciled.isCompleted;
    const status: RecordStatus = isCancelled
      ? 'ชะลอ/ยกเลิก'
      : isCompleted
        ? 'ดำเนินการเรียบร้อยแล้ว'
        : 'อยู่ระหว่างดำเนินการ';

    const baseId = `gs-${fiscalYear}-${itemNo || records.length + 1}`;
    let recordId = baseId;
    let suffix = 2;
    while (usedIds.has(recordId)) {
      recordId = `${baseId}-${suffix}`;
      suffix++;
    }
    usedIds.add(recordId);

    const fallbackDate = quarterToIsoDate(quarterRaw, fiscalYear);
    const baseRecord: BudgetRecord = {
      id: recordId,
      fiscalYear,
      unitId: resolvedUnit.id,
      unitName: resolvedUnit.name,
      planCode: `GS-${fiscalYear}-${itemNo || String(records.length + 1)}`,
      title,
      category: inferCategory('', title),
      recordType: isCompleted ? 'เบิกจ่ายจริง' : 'งบจัดสรร / แผนงบ',
      plannedAmount: reconciled.plannedAmount,
      disbursedAmount: reconciled.disbursedAmount,
      status,
      actionDate: parseThaiShortDateToIso(dateRaw, fallbackDate),
      documentRef: '',
      note,
      updatedAt: now,
      budgetSection: title.includes('อบรม') ? 'งบฝึกอบรม' : 'งบดำเนินงาน',
      outputName: 'ผลผลิตที่ 1 การจัดการฐานข้อมูลเพื่อการพัฒนาชุมชน',
      itemNo,
      isCompleted,
      approvalStatus: statusText || 'ตรวจสอบภายใน',
      targetQuarter: quarterRaw,
      receivedDate: dateRaw,
      keyIssue: note,
      dataAsOf: dataAsOf || undefined,
      executiveNote: note,
    };

    const resolved = resolveTrackingDetails(baseRecord);
    records.push({
      ...baseRecord,
      trackingStage: resolved.stage,
      progressPct: resolved.progressPct,
      riskLevel: resolved.riskLevel,
    });
  }

  return records;
}

export function parseOperationalPlanCSV(
  rawText: string,
  fiscalYear: FiscalYear,
  units: DepartmentUnit[] = DEFAULT_UNITS
): BudgetRecord[] {
  const matrix = parseCsvMatrix(rawText);
  const approvalRecords = parseProjectApprovalStatusMatrix(matrix, fiscalYear, units);
  if (approvalRecords.length > 0) return approvalRecords;
  const opRecords = parseOperationalPlanMatrix(matrix, fiscalYear, units);
  if (opRecords.length > 0) return opRecords;
  return parseGenericBudgetMatrix(matrix, fiscalYear, units);
}

export { inferCategory, normalizeSentDate, parseAmount, quarterToIsoDate };
