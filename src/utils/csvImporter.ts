import {
  BudgetRecord,
  DEFAULT_UNITS,
  DepartmentUnit,
  ExpenseCategory,
  FiscalYear,
  RecordStatus,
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

function parseAmount(raw: string): number {
  const cleaned = (raw || '').replace(/[,฿\s]/g, '');
  const n = parseFloat(cleaned);
  return Number.isFinite(n) ? n : 0;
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

function quarterToIsoDate(targetQuarter: string, fiscalYear: FiscalYear): string {
  const beYear = parseInt(fiscalYear, 10) || 2570;
  const ceYear = beYear - 543;
  const q = (targetQuarter || '').trim();
  if (q.startsWith('1')) return `${ceYear - 1}-11-15`;
  if (q.startsWith('2')) return `${ceYear}-01-20`;
  if (q.startsWith('3')) return `${ceYear}-04-15`;
  if (q.startsWith('4')) return `${ceYear}-07-15`;
  return `${ceYear - 1}-10-15`;
}

function normalizeSentDate(raw: string): string {
  const v = (raw || '').trim();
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

interface RawParsedCsvRow {
  rowIndex: number;
  itemNo: string;
  unitRaw: string;
  projectText: string;
  budget: number;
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

  const findCol = (predicates: Array<(h: string) => boolean>, fallback: number): number => {
    for (const pred of predicates) {
      const idx = headerRow.findIndex((h) => pred(h));
      if (idx !== -1) return idx;
    }
    return fallback < headerRow.length ? fallback : -1;
  };

  const colIdx = {
    itemNo: findCol([(h) => h === 'ที่', (h) => h.startsWith('ที่/'), (h) => h.includes('ลำดับ')], 0),
    unitRaw: findCol([(h) => h.includes('กลุ่มงาน') && !h.includes('รับคืน'), (h) => h.includes('หน่วยงาน')], 1),
    projectText: findCol([(h) => h === 'โครงการ', (h) => h.includes('โครงการ') && !h.includes('ขออนุมัติ') && !h.includes('หลัก'), (h) => h.includes('กิจกรรม')], 2),
    budget: findCol([(h) => h.includes('งบประมาณ'), (h) => h.includes('วงเงิน'), (h) => h.includes('จำนวนเงิน')], 3),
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

    const itemNo = getCell(cols, colIdx.itemNo);
    const unitRaw = getCell(cols, colIdx.unitRaw);
    const projectText = getCell(cols, colIdx.projectText);
    const budget = parseAmount(getCell(cols, colIdx.budget));
    const venue = getCell(cols, colIdx.venue);
    const completedRaw = getCell(cols, colIdx.completedRaw).toUpperCase();
    const approvalStatus = getCell(cols, colIdx.approvalStatus);
    const sentFromPlanDate = normalizeSentDate(getCell(cols, colIdx.sentFromPlanDate));
    const targetQuarter = getCell(cols, colIdx.targetQuarter);
    const scheduleText = getCell(cols, colIdx.scheduleText);
    const targetGroup = getCell(cols, colIdx.targetGroup);
    const outcomeSummary = getCell(cols, colIdx.outcomeSummary);

    if (!projectText && budget === 0) continue;
    // Stop if reaching exported summary footer
    if (projectText.startsWith('สรุปกรอบงบประมาณ') || itemNo.startsWith('สรุปกรอบงบประมาณ')) {
      break;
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
    const isCompleted =
      row.completedRaw === 'TRUE' ||
      row.completedRaw === 'YES' ||
      row.completedRaw === 'ใช่' ||
      row.completedRaw.includes('เรียบร้อย') ||
      row.completedRaw.includes('เสร็จ') ||
      row.completedRaw === '✓';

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
      plannedAmount: row.budget,
      disbursedAmount: isCompleted ? row.budget : 0,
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

export function parseOperationalPlanCSV(
  rawText: string,
  fiscalYear: FiscalYear,
  units: DepartmentUnit[] = DEFAULT_UNITS
): BudgetRecord[] {
  const matrix = parseCsvMatrix(rawText);
  return parseOperationalPlanMatrix(matrix, fiscalYear, units);
}

export { inferCategory, normalizeSentDate, parseAmount, quarterToIsoDate };
