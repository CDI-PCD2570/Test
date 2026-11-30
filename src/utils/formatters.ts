import { BudgetRecord } from '../types/budget';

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
  const ss = String(date.getSeconds()).padStart(2, '0');
  return `${day} ${month} ${beYear} เวลา ${hh}:${mm}:${ss} น.`;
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
