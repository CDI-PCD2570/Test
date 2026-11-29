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
} from '../utils/csvImporter';
import { decodeTextSmart } from '../utils/universalImporter';
import { computeContentHash } from './googleSheets';

export const ATTACHED_DB_FILE_PATH = '/assets/aistudio/S01_4f084111';
export const ATTACHED_DB_DISPLAY_NAME = 'ฐานข้อมูลหลัก S01 (ไฟล์แนบเชื่อมต่อตลอดเวลา)';

export interface AttachedFileDbSnapshot {
  records: BudgetRecord[];
  ceilings: BudgetCeiling[];
  hash: string;
  fetchedAt: string;
  dataAsOf?: string;
}

export async function readAttachedFileDatabase(
  fiscalYear: FiscalYear = '2570',
  units: DepartmentUnit[] = DEFAULT_UNITS
): Promise<AttachedFileDbSnapshot> {
  const separator = ATTACHED_DB_FILE_PATH.includes('?') ? '&' : '?';
  const url = `${ATTACHED_DB_FILE_PATH}${separator}_t=${Date.now()}`;

  const res = await fetch(url, {
    method: 'GET',
    cache: 'no-store',
    headers: {
      'Cache-Control': 'no-cache, no-store, must-revalidate',
      Pragma: 'no-cache',
    },
  });

  if (!res.ok) {
    throw new Error(`ไม่สามารถอ่านไฟล์ฐานข้อมูล ${ATTACHED_DB_FILE_PATH} ได้ (${res.status})`);
  }

  const buffer = await res.arrayBuffer();
  const { text } = decodeTextSmart(buffer);
  const hash = computeContentHash(text);
  const matrix = parseCsvMatrix(text);

  let records = parseProjectApprovalStatusMatrix(matrix, fiscalYear, units);
  if (records.length === 0) {
    records = parseOperationalPlanMatrix(matrix, fiscalYear, units).map((r) => {
      const resolved = resolveTrackingDetails(r);
      return {
        ...r,
        trackingStage: r.trackingStage ?? resolved.stage,
        progressPct: r.progressPct ?? resolved.progressPct,
        riskLevel: r.riskLevel ?? resolved.riskLevel,
      };
    });
  }

  const now = new Date().toISOString();
  const ceilings: BudgetCeiling[] = [
    {
      id: `ceil-base-${fiscalYear}`,
      fiscalYear,
      unitId: 'ALL',
      unitName: 'กรอบงบประมาณตั้งต้นรวม',
      category: 'กรอบงบประมาณตั้งต้น',
      allocatedAmount: 0,
      note: `เชื่อมต่อฐานข้อมูลจากไฟล์ ${ATTACHED_DB_FILE_PATH} (พ.ศ. ${fiscalYear})`,
      updatedAt: now,
    },
  ];

  const dataAsOf = records.find((r) => r.dataAsOf)?.dataAsOf;

  return {
    records,
    ceilings,
    hash,
    fetchedAt: now,
    dataAsOf,
  };
}
