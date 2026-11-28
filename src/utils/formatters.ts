import { BudgetCeiling, BudgetRecord, resolveTrackingDetails } from '../types/budget';

const THAI_MONTHS_SHORT = [
  'ม.ค.',
  'ก.พ.',
  'มี.ค.',
  'เม.ย.',
  'พ.ค.',
  'มิ.ย.',
  'ก.ค.',
  'ส.ค.',
  'ก.ย.',
  'ต.ค.',
  'พ.ย.',
  'ธ.ค.',
];

export function formatCurrencyTHB(amount: number, showDecimals = false): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return new Intl.NumberFormat('th-TH', {
    minimumFractionDigits: showDecimals ? 2 : 0,
    maximumFractionDigits: showDecimals ? 2 : 0,
  }).format(safe);
}

export function formatCompactTHB(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  if (Math.abs(safe) >= 1_000_000) {
    return `${(safe / 1_000_000).toFixed(2)} ลบ.`;
  }
  if (Math.abs(safe) >= 1_000) {
    return `${(safe / 1_000).toFixed(1)} พัน`;
  }
  return formatCurrencyTHB(safe);
}

export function formatPercent(ratio: number): string {
  if (!Number.isFinite(ratio)) return '0.0%';
  return `${ratio.toFixed(1)}%`;
}

export function formatThaiDate(isoDate: string): string {
  if (!isoDate) return '-';
  const parts = isoDate.split('-');
  if (parts.length !== 3) return isoDate;
  const year = parseInt(parts[0], 10);
  const monthIdx = parseInt(parts[1], 10) - 1;
  const day = parseInt(parts[2], 10);
  if (Number.isNaN(year) || Number.isNaN(monthIdx) || Number.isNaN(day) || monthIdx < 0 || monthIdx > 11) {
    return isoDate;
  }
  const buddhistYear = year < 2400 ? year + 543 : year;
  return `${day} ${THAI_MONTHS_SHORT[monthIdx]} ${buddhistYear}`;
}

export function formatThaiDateTime(isoString: string | null): string {
  if (!isoString) return 'ยังไม่เคยซิงค์';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return isoString;
  const day = date.getDate();
  const month = THAI_MONTHS_SHORT[date.getMonth()];
  const beYear = date.getFullYear() + 543;
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  return `${day} ${month} ${beYear} เวลา ${hh}:${mm} น.`;
}

/**
 * Determine Thai Fiscal Quarter (Q1: Oct-Dec, Q2: Jan-Mar, Q3: Apr-Jun, Q4: Jul-Sep)
 */
export function getThaiFiscalQuarter(isoDate: string): 'Q1' | 'Q2' | 'Q3' | 'Q4' {
  const parts = isoDate.split('-');
  const month = parts.length >= 2 ? parseInt(parts[1], 10) : 10;
  if (month >= 10 && month <= 12) return 'Q1';
  if (month >= 1 && month <= 3) return 'Q2';
  if (month >= 4 && month <= 6) return 'Q3';
  return 'Q4';
}

export function matchesQuarterFilter(
  record: Pick<BudgetRecord, 'targetQuarter' | 'actionDate'>,
  filter: 'ALL' | 'Q1' | 'Q2' | 'Q3' | 'Q4'
): boolean {
  if (filter === 'ALL') return true;
  const qNum = filter.replace('Q', '');
  const tq = (record.targetQuarter || '').trim();
  if (tq) {
    if (tq === qNum) return true;
    const rangeMatch = tq.match(/^([1-4])\s*-\s*([1-4])$/);
    if (rangeMatch) {
      const start = parseInt(rangeMatch[1], 10);
      const end = parseInt(rangeMatch[2], 10);
      const target = parseInt(qNum, 10);
      return target >= start && target <= end;
    }
    return tq.includes(qNum);
  }
  return getThaiFiscalQuarter(record.actionDate) === filter;
}

export function getPrimaryFiscalQuarter(
  record: Pick<BudgetRecord, 'targetQuarter' | 'actionDate'>
): 'Q1' | 'Q2' | 'Q3' | 'Q4' {
  const tq = (record.targetQuarter || '').trim();
  const m = tq.match(/^([1-4])/);
  if (m) {
    return `Q${m[1]}` as 'Q1' | 'Q2' | 'Q3' | 'Q4';
  }
  return getThaiFiscalQuarter(record.actionDate);
}

export function generateId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

function escapeCsvCell(value: string | number): string {
  const str = String(value ?? '');
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function exportRecordsToCSV(
  records: BudgetRecord[],
  ceilings: BudgetCeiling[],
  filenamePrefix: string
): void {
  const recordHeaders = [
    'ที่/ข้อ',
    'ปีงบประมาณ (พ.ศ.)',
    'หมวดงบ',
    'ผลผลิต',
    'กลุ่มงาน / หน่วยงาน',
    'โครงการหลัก',
    'โครงการ / กิจกรรม',
    'หมวดรายจ่าย',
    'ประเภทรายการ',
    'งบประมาณตามแผน (บาท)',
    'เบิกจ่ายจริง (บาท)',
    'สถานที่',
    'ดำเนินการเรียบร้อย',
    'สถานะขออนุมัติโครงการ',
    'วันที่รับเรื่อง',
    'ประเด็นสำคัญ',
    'ขั้นตอนต่อไป',
    'ออกจาก กง.ปสผ.',
    'ดำเนินการไตรมาส',
    'กำหนดดำเนินการ วัน/เดือน/ปี',
    'กลุ่มเป้าหมาย',
    'ผลการดำเนินงาน',
    'สถานะการดำเนินงาน',
    'ขั้นตอนติดตาม (7 ระยะ)',
    'ความก้าวหน้า (%)',
    'ระดับความเร่งด่วน/ความเสี่ยง',
    'ข้อสั่งการผู้บริหาร',
    'เอกสารหลักฐาน',
  ];

  const rows = records.map((r) => {
    const tracking = resolveTrackingDetails(r);
    return [
      r.itemNo || r.planCode,
      r.fiscalYear,
      r.budgetSection || 'งบดำเนินงาน',
      r.outputName || '',
      r.unitName,
      r.parentTitle || '',
      r.title,
      r.category,
      r.recordType,
      r.plannedAmount.toFixed(2),
      r.disbursedAmount.toFixed(2),
      r.venue || '',
      r.isCompleted ? 'TRUE' : 'FALSE',
      r.approvalStatus || '',
      r.receivedDate || '',
      r.keyIssue || '',
      r.nextStep || '',
      r.sentFromPlanDate || '',
      r.targetQuarter || '',
      r.scheduleText || formatThaiDate(r.actionDate),
      r.targetGroup || '',
      r.outcomeSummary || r.note || '',
      r.status,
      tracking.stage,
      `${tracking.progressPct}%`,
      tracking.riskLevel,
      r.executiveNote || '',
      r.documentRef,
    ];
  });

  const ceilingSection =
    ceilings.length > 0
      ? [
          [],
          ['สรุปกรอบงบประมาณรายจ่าย'],
          ['รหัสกรอบ', 'ปีงบประมาณ (พ.ศ.)', 'หน่วยงาน/สังกัด', 'หมวดรายจ่าย', 'วงเงินกรอบงบประมาณ (บาท)', 'หมายเหตุ'],
          ...ceilings.map((c) => [
            c.id,
            c.fiscalYear,
            c.unitName,
            c.category,
            c.allocatedAmount.toFixed(2),
            c.note,
          ]),
        ]
      : [];

  const allLines = [
    recordHeaders.map(escapeCsvCell).join(','),
    ...rows.map((row) => row.map(escapeCsvCell).join(',')),
    ...ceilingSection.map((row) => row.map(escapeCsvCell).join(',')),
  ];

  // UTF-8 BOM for proper Thai rendering in Microsoft Excel
  const csvContent = '\uFEFF' + allLines.join('\r\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);

  const link = document.createElement('a');
  link.href = url;
  const dateStamp = new Date().toISOString().slice(0, 10);
  link.setAttribute('download', `${filenamePrefix}_${dateStamp}.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export interface ExecutiveUnitExportRow {
  unitName: string;
  projectCount: number;
  completedCount: number;
  allocatedTotal: number;
  disbursedTotal: number;
  remainingTotal: number;
  disbursementPct: number;
  statusLabel: string;
}

export function exportExecutiveSummaryToCSV(
  rows: ExecutiveUnitExportRow[],
  fiscalYear: string,
  periodLabel: string
): void {
  const headers = [
    'ลำดับ',
    'หน่วยงาน / สังกัด',
    'จำนวนรายการ/โครงการ',
    'ดำเนินการเสร็จสิ้น/เบิกจ่ายแล้ว',
    'กรอบงบ / แผนจัดสรร (บาท)',
    'เบิกจ่ายจริงสะสม (บาท)',
    'งบประมาณคงเหลือ (บาท)',
    'อัตราการเบิกจ่าย (%)',
    'สถานะภาพรวม',
  ];

  const dataRows = rows.map((r, idx) => [
    idx + 1,
    r.unitName,
    r.projectCount,
    r.completedCount,
    r.allocatedTotal.toFixed(2),
    r.disbursedTotal.toFixed(2),
    r.remainingTotal.toFixed(2),
    r.disbursementPct.toFixed(1),
    r.statusLabel,
  ]);

  const totalAllocated = rows.reduce((s, r) => s + r.allocatedTotal, 0);
  const totalDisbursed = rows.reduce((s, r) => s + r.disbursedTotal, 0);
  const totalRemaining = totalAllocated - totalDisbursed;
  const totalPct = totalAllocated > 0 ? (totalDisbursed / totalAllocated) * 100 : 0;

  const summaryRow = [
    '',
    'รวมทั้งหมดทุกหน่วยงาน',
    rows.reduce((s, r) => s + r.projectCount, 0),
    rows.reduce((s, r) => s + r.completedCount, 0),
    totalAllocated.toFixed(2),
    totalDisbursed.toFixed(2),
    totalRemaining.toFixed(2),
    totalPct.toFixed(1),
    '',
  ];

  const allLines = [
    [escapeCsvCell(`รายงานสรุปผู้บริหาร ปีงบประมาณ พ.ศ. ${fiscalYear} (${periodLabel})`)].join(','),
    headers.map(escapeCsvCell).join(','),
    ...dataRows.map((row) => row.map(escapeCsvCell).join(',')),
    summaryRow.map(escapeCsvCell).join(','),
  ];

  const csvContent = '\uFEFF' + allLines.join('\r\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);

  const link = document.createElement('a');
  link.href = url;
  const dateStamp = new Date().toISOString().slice(0, 10);
  link.setAttribute('download', `รายงานผู้บริหาร_พศ_${fiscalYear}_${dateStamp}.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
