import {
  BudgetCeiling,
  BudgetRecord,
  DEFAULT_UNITS,
  DepartmentUnit,
  FiscalYear,
  resolveTrackingDetails,
} from '../types/budget';
import {
  parseCsvMatrix,
  parseOperationalPlanMatrix,
  parseProjectApprovalStatusMatrix,
  toArabicDigits,
} from '../utils/csvImporter';

export const ATTACHED_DB_FILE_PATH = '/assets/aistudio/S1_c298de46';
export const ATTACHED_DB_API_PATH = '/api/db/s1';
export const ATTACHED_DB_STREAM_PATH = '/api/db/s1/stream';
export const ATTACHED_DB_DISPLAY_NAME = 'ฐานข้อมูลหลัก S1 (เชื่อมต่อตลอดเวลา)';

export interface AttachedFileDbSnapshot {
  fiscalYear: FiscalYear;
  records: BudgetRecord[];
  ceilings: BudgetCeiling[];
  hash: string;
  fetchedAt: string;
  dataAsOf?: string;
}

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

export function computeContentHash(text: string): string {
  let fnv = 2166136261;
  let djb2 = 5381;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    fnv ^= code;
    fnv = Math.imul(fnv, 16777619);
    djb2 = ((djb2 << 5) + djb2) ^ code;
  }
  return `${(fnv >>> 0).toString(16)}-${(djb2 >>> 0).toString(16)}-${text.length}`;
}

function detectFiscalYearFromMatrix(matrix: string[][], fallback: FiscalYear): FiscalYear {
  const topLines = matrix
    .slice(0, 5)
    .map((row) => row.join(' '))
    .join(' ');
  const normalized = toArabicDigits(topLines);
  const match = normalized.match(/พ\.ศ\.?\s*(2568|2569|2570|2571)/);
  if (match && match[1]) {
    return match[1] as FiscalYear;
  }
  return fallback;
}

async function fetchDatabaseArrayBuffer(): Promise<ArrayBuffer> {
  const cacheBust = `_t=${Date.now()}&_r=${Math.random().toString(36).slice(2, 7)}`;
  const endpoints = [ATTACHED_DB_API_PATH, ATTACHED_DB_FILE_PATH];

  let lastStatus = 0;
  for (const base of endpoints) {
    const separator = base.includes('?') ? '&' : '?';
    const url = `${base}${separator}${cacheBust}`;
    try {
      const res = await fetch(url, {
        method: 'GET',
        cache: 'no-store',
        headers: {
          'Cache-Control': 'no-cache, no-store, must-revalidate',
          Pragma: 'no-cache',
          Expires: '0',
        },
      });
      if (res.ok) {
        return await res.arrayBuffer();
      }
      lastStatus = res.status;
    } catch {
      // Try next fallback endpoint
    }
  }

  throw new Error(
    `ไม่สามารถอ่านไฟล์ฐานข้อมูล ${ATTACHED_DB_FILE_PATH} ได้${lastStatus ? ` (${lastStatus})` : ''}`
  );
}

export async function readAttachedFileDatabase(
  fiscalYear: FiscalYear = '2570',
  units: DepartmentUnit[] = DEFAULT_UNITS
): Promise<AttachedFileDbSnapshot> {
  const buffer = await fetchDatabaseArrayBuffer();
  const { text } = decodeTextSmart(buffer);
  const hash = `s1v1:${computeContentHash(text)}`;
  const matrix = parseCsvMatrix(text);
  const detectedYear = detectFiscalYearFromMatrix(matrix, fiscalYear);

  let records = parseProjectApprovalStatusMatrix(matrix, detectedYear, units);
  if (records.length === 0) {
    let fallbackDataAsOf = '';
    for (let r = matrix.length - 1; r >= 0; r--) {
      const joined = matrix[r].map((c) => (c || '').trim()).filter(Boolean).join(' ');
      if (joined.includes('ข้อมูล ณ วันที่') || joined.startsWith('ณ วันที่')) {
        fallbackDataAsOf = joined;
        break;
      }
    }
    records = parseOperationalPlanMatrix(matrix, detectedYear, units).map((r) => {
      const resolved = resolveTrackingDetails(r);
      return {
        ...r,
        dataAsOf: r.dataAsOf || fallbackDataAsOf || undefined,
        trackingStage: r.trackingStage ?? resolved.stage,
        progressPct: r.progressPct ?? resolved.progressPct,
        riskLevel: r.riskLevel ?? resolved.riskLevel,
      };
    });
  }

  const now = new Date().toISOString();
  const ceilings: BudgetCeiling[] = [
    {
      id: `ceil-base-${detectedYear}`,
      fiscalYear: detectedYear,
      unitId: 'ALL',
      unitName: 'กรอบงบประมาณตั้งต้นรวม',
      category: 'กรอบงบประมาณตั้งต้น',
      allocatedAmount: 0,
      note: `เชื่อมต่อฐานข้อมูลจากไฟล์ ${ATTACHED_DB_FILE_PATH} (พ.ศ. ${detectedYear})`,
      updatedAt: now,
    },
  ];

  const dataAsOf = records.find((r) => r.dataAsOf)?.dataAsOf;

  return {
    fiscalYear: detectedYear,
    records,
    ceilings,
    hash,
    fetchedAt: now,
    dataAsOf,
  };
}
