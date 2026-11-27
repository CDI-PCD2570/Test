export type FiscalYear = '2568' | '2569' | '2570' | '2571';

export type FiscalPeriodFilter = 'ALL' | 'Q1' | 'Q2' | 'Q3' | 'Q4';

export const FISCAL_YEARS: { value: FiscalYear; label: string; period: string }[] = [
  { value: '2568', label: 'พ.ศ. 2568', period: '1 ต.ค. 2567 – 30 ก.ย. 2568' },
  { value: '2569', label: 'พ.ศ. 2569', period: '1 ต.ค. 2568 – 30 ก.ย. 2569' },
  { value: '2570', label: 'พ.ศ. 2570', period: '1 ต.ค. 2569 – 30 ก.ย. 2570' },
  { value: '2571', label: 'พ.ศ. 2571', period: '1 ต.ค. 2570 – 30 ก.ย. 2571' },
];

export const FISCAL_PERIODS: { value: FiscalPeriodFilter; label: string }[] = [
  { value: 'ALL', label: 'ทั้งปีงบประมาณ (ต.ค. – ก.ย.)' },
  { value: 'Q1', label: 'ไตรมาส 1 (ต.ค. – ธ.ค.)' },
  { value: 'Q2', label: 'ไตรมาส 2 (ม.ค. – มี.ค.)' },
  { value: 'Q3', label: 'ไตรมาส 3 (เม.ย. – มิ.ย.)' },
  { value: 'Q4', label: 'ไตรมาส 4 (ก.ค. – ก.ย.)' },
];

export type ExpenseCategory =
  | 'ค่าตอบแทน / ค่าเบี้ยประชุม / ค่าใช้สอย'
  | 'ค่าจัดอบรม / สัมมนา / ประชุมเชิงปฏิบัติการ'
  | 'ค่าวัสดุสำนักงาน / อุปกรณ์'
  | 'ค่าครุภัณฑ์ / งบลงทุน'
  | 'งบเงินอุดหนุน / รายจ่ายอื่น';

export const EXPENSE_CATEGORIES: {
  name: ExpenseCategory;
  shortName: string;
  color: string;
}[] = [
  {
    name: 'ค่าตอบแทน / ค่าเบี้ยประชุม / ค่าใช้สอย',
    shortName: 'ค่าตอบแทน/ใช้สอย',
    color: '#3B82F6',
  },
  {
    name: 'ค่าจัดอบรม / สัมมนา / ประชุมเชิงปฏิบัติการ',
    shortName: 'อบรม/สัมมนา',
    color: '#EC4899',
  },
  {
    name: 'ค่าวัสดุสำนักงาน / อุปกรณ์',
    shortName: 'ค่าวัสดุ',
    color: '#10B981',
  },
  {
    name: 'ค่าครุภัณฑ์ / งบลงทุน',
    shortName: 'ครุภัณฑ์/ลงทุน',
    color: '#F59E0B',
  },
  {
    name: 'งบเงินอุดหนุน / รายจ่ายอื่น',
    shortName: 'อุดหนุน/อื่นๆ',
    color: '#8B5CF6',
  },
];

export const BUDGET_SECTIONS = [
  'งบดำเนินงาน',
  'งบฝึกอบรม',
  'งบลงทุน',
  'งบเงินอุดหนุน / รายจ่ายอื่น',
] as const;

export type BudgetSection = (typeof BUDGET_SECTIONS)[number];

export const OUTPUT_GROUPS = [
  'ผลผลิตที่ 1 การจัดการฐานข้อมูลเพื่อการพัฒนาชุมชน',
  'ผลผลิตที่ 2 เสริมสร้างขีดความสามารถในการบริหารจัดการชุมชน',
  'โครงการฝึกอบรมบุคลากรกรมการพัฒนาชุมชน',
  'งานบริหารทั่วไป / อื่นๆ',
] as const;

export const APPROVAL_STATUS_OPTIONS = [
  'กง.เขียนโครงการ',
  'ส่ง กง.ปสผ. ตรวจสอบ',
  'กลุ่มงานรับคืน',
  'อยู่ระหว่างเสนอขออนุมัติ',
  'อนุมัติโครงการแล้ว',
  'ศพช. / หน่วยดำเนินการขออนุมัติเอง',
] as const;

export const TARGET_QUARTER_OPTIONS = [
  { value: '1', label: 'ไตรมาส 1' },
  { value: '2', label: 'ไตรมาส 2' },
  { value: '3', label: 'ไตรมาส 3' },
  { value: '4', label: 'ไตรมาส 4' },
  { value: '1-2', label: 'ไตรมาส 1-2' },
  { value: '2-3', label: 'ไตรมาส 2-3' },
  { value: '3-4', label: 'ไตรมาส 3-4' },
  { value: '1-4', label: 'ไตรมาส 1-4 (ตลอดปี)' },
] as const;

export type RecordType = 'งบจัดสรร / แผนงบ' | 'เบิกจ่ายจริง';

export type RecordStatus =
  | 'วางแผน / รอดำเนินการ'
  | 'อยู่ระหว่างดำเนินการ'
  | 'ดำเนินการเรียบร้อยแล้ว'
  | 'เบิกจ่ายแล้ว'
  | 'ชะลอ/ยกเลิก';

export const RECORD_STATUS_OPTIONS: RecordStatus[] = [
  'วางแผน / รอดำเนินการ',
  'อยู่ระหว่างดำเนินการ',
  'ดำเนินการเรียบร้อยแล้ว',
  'เบิกจ่ายแล้ว',
  'ชะลอ/ยกเลิก',
];

export interface DepartmentUnit {
  id: string;
  code: string;
  name: string;
  division: string;
}

export const DEFAULT_UNITS: DepartmentUnit[] = [
  {
    id: 'unit-01',
    code: '01',
    name: 'กลุ่มงานประสานแผนและยุทธศาสตร์',
    division: 'ยุทธศาสตร์และแผนงาน',
  },
  {
    id: 'unit-02',
    code: '02',
    name: 'กลุ่มงานส่งเสริมมาตรฐานการพัฒนาทรัพยากรบุคคล',
    division: 'พัฒนาทรัพยากรบุคคล',
  },
  {
    id: 'unit-03',
    code: '03',
    name: 'กลุ่มงานวิจัยและพัฒนา',
    division: 'วิจัยและพัฒนา',
  },
  {
    id: 'unit-04',
    code: '04',
    name: 'กลุ่มงานจัดการความรู้',
    division: 'จัดการความรู้',
  },
  {
    id: 'unit-05',
    code: '05',
    name: 'ศูนย์วิทยบริการ',
    division: 'วิทยบริการและสารสนเทศ',
  },
  {
    id: 'unit-06',
    code: '06',
    name: 'วิทยาลัยการพัฒนาชุมชน',
    division: 'ฝึกอบรมและพัฒนาชุมชน',
  },
  {
    id: 'unit-07',
    code: '07',
    name: 'ฝ่ายบริหารทั่วไป',
    division: 'อำนวยการและการคลัง',
  },
];

export function resolveUnitByLabel(
  rawLabel: string,
  units: DepartmentUnit[] = DEFAULT_UNITS
): DepartmentUnit {
  const clean = (rawLabel || '').trim();
  const exact = units.find((u) => u.name === clean);
  if (exact) return exact;

  if (clean.includes('ประสานแผน') || clean.includes('ปสผ')) {
    return units.find((u) => u.id === 'unit-01') || units[0];
  }
  if (clean.includes('ส่งเสริมมาตรฐาน') || clean.includes('ทรัพยากรบุคคล')) {
    return units.find((u) => u.id === 'unit-02') || units[1] || units[0];
  }
  if (clean.includes('วิจัย')) {
    return units.find((u) => u.id === 'unit-03') || units[2] || units[0];
  }
  if (clean.includes('จัดการความรู้')) {
    return units.find((u) => u.id === 'unit-04') || units[3] || units[0];
  }
  if (clean.includes('วิทยบริการ')) {
    return units.find((u) => u.id === 'unit-05') || units[4] || units[0];
  }
  if (clean.includes('วิทยาลัย')) {
    return units.find((u) => u.id === 'unit-06') || units[5] || units[0];
  }
  if (clean.includes('บริหารทั่วไป')) {
    return units.find((u) => u.id === 'unit-07') || units[6] || units[0];
  }

  return units[0];
}

export interface BudgetCeiling {
  id: string;
  fiscalYear: FiscalYear;
  unitId: string;
  unitName: string;
  category: string;
  allocatedAmount: number;
  note: string;
  updatedAt: string;
}

export interface BudgetRecord {
  id: string;
  fiscalYear: FiscalYear;
  unitId: string;
  unitName: string;
  planCode: string;
  title: string;
  category: ExpenseCategory;
  recordType: RecordType;
  plannedAmount: number;
  disbursedAmount: number;
  status: RecordStatus;
  actionDate: string; // ISO date YYYY-MM-DD
  documentRef: string; // Google Drive URL or Document Ref
  note: string;
  updatedAt: string;
  // Operational plan fields matching the attached spreadsheet schema
  budgetSection?: string; // งบดำเนินงาน / งบฝึกอบรม
  outputName?: string; // ผลผลิตที่ 1 / ผลผลิตที่ 2
  itemNo?: string; // ที่ / ลำดับ (e.g. 1, 3.1, 3.2.1)
  parentTitle?: string; // โครงการหลัก (กรณีเป็นกิจกรรมย่อย)
  venue?: string; // สถานที่
  isCompleted?: boolean; // ดำเนินการเรียบร้อย (TRUE/FALSE)
  approvalStatus?: string; // สถานะขออนุมัติโครงการ (กง.เขียนโครงการ / กลุ่มงานรับคืน / ...)
  sentFromPlanDate?: string; // ออกจาก กง.ปสผ.
  targetQuarter?: string; // ดำเนินการไตรมาส (1, 2, 3, 4, 2-3, 3-4, 1-4)
  scheduleText?: string; // กำหนดดำเนินการ วัน/เดือน/ปี
  targetGroup?: string; // กลุ่มเป้าหมาย
  outcomeSummary?: string; // ผลการดำเนินงาน
}

export interface SheetConnectionInfo {
  spreadsheetId: string;
  spreadsheetTitle: string;
  spreadsheetUrl: string;
  sheetNames: string[];
  lastSyncedAt: string | null;
}

export interface ConfirmDialogState {
  isOpen: boolean;
  title: string;
  description: string;
  details?: string[];
  confirmLabel: string;
  cancelLabel?: string;
  tone?: 'primary' | 'danger';
  onConfirm: () => Promise<void> | void;
}
