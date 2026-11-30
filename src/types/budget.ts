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
  'ตรวจสอบภายใน',
  'เสนอ อพช.อนุมัติ',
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
    name: 'ฝ่ายอำนวยการ',
    division: 'อำนวยการและการคลัง',
  },
];

export function resolveUnitByLabel(
  rawLabel: string,
  units: DepartmentUnit[] = DEFAULT_UNITS
): DepartmentUnit {
  const clean = (rawLabel || '').trim();
  const lower = clean.toLowerCase();
  const exact = units.find((u) => u.name === clean);
  if (exact) return exact;

  if (clean.includes('ประสานแผน') || clean.includes('ปสผ')) {
    return units.find((u) => u.id === 'unit-01') || units[0];
  }
  if (
    clean.includes('ส่งเสริมมาตรฐาน') ||
    clean.includes('ทรัพยากรบุคคล') ||
    clean.includes('มฐ')
  ) {
    return units.find((u) => u.id === 'unit-02') || units[1] || units[0];
  }
  if (clean.includes('วิจัย') || clean.includes('วจ.') || clean === 'วจ' || clean.includes('กง.วจ')) {
    return units.find((u) => u.id === 'unit-03') || units[2] || units[0];
  }
  if (
    clean.includes('จัดการความรู้') ||
    lower === 'km' ||
    lower.includes('km.') ||
    clean.includes('จค.') ||
    clean === 'จค'
  ) {
    return units.find((u) => u.id === 'unit-04') || units[3] || units[0];
  }
  if (clean.includes('วิทยบริการ') || clean.includes('ศวบ') || clean.includes('ศว.')) {
    return units.find((u) => u.id === 'unit-05') || units[4] || units[0];
  }
  if (clean.includes('วิทยาลัย') || clean.includes('วพช')) {
    return units.find((u) => u.id === 'unit-06') || units[5] || units[0];
  }
  if (
    clean.includes('อำนวยการ') ||
    clean.includes('บริหารทั่วไป') ||
    clean.includes('ฝบท') ||
    clean.includes('ฝอ.') ||
    clean === 'ฝอ'
  ) {
    return units.find((u) => u.id === 'unit-07') || units[6] || units[0];
  }

  return units[0];
}

export type ProjectTrackingStage =
  | 'เสนอ กง.ปสผ.'
  | 'กลุ่มงานรับคืน/แก้ไข'
  | 'อยู่ระหว่างตรวจสอบภายใน'
  | 'อนุมัติแล้ว'
  | 'อยู่ระหว่างดำเนินโครงการ'
  | 'เสร็จสมบูรณ์'
  | 'ชะลอ/ยกเลิก';

export const PROJECT_TRACKING_STAGES: Array<{
  stage: ProjectTrackingStage;
  shortLabel: string;
  defaultPct: number;
  tone: 'slate' | 'blue' | 'amber' | 'indigo' | 'cyan' | 'teal' | 'rose';
}> = [
  {
    stage: 'เสนอ กง.ปสผ.',
    shortLabel: '1. เสนอ กง.ปสผ.',
    defaultPct: 25,
    tone: 'blue',
  },
  {
    stage: 'กลุ่มงานรับคืน/แก้ไข',
    shortLabel: '2. กลุ่มงานรับคืน/แก้ไข',
    defaultPct: 35,
    tone: 'amber',
  },
  {
    stage: 'อยู่ระหว่างตรวจสอบภายใน',
    shortLabel: '3. อยู่ระหว่างตรวจสอบภายใน',
    defaultPct: 45,
    tone: 'cyan',
  },
  {
    stage: 'อนุมัติแล้ว',
    shortLabel: '4. อนุมัติแล้ว',
    defaultPct: 60,
    tone: 'indigo',
  },
  {
    stage: 'อยู่ระหว่างดำเนินโครงการ',
    shortLabel: '5. อยู่ระหว่างดำเนินโครงการ',
    defaultPct: 80,
    tone: 'slate',
  },
  {
    stage: 'เสร็จสมบูรณ์',
    shortLabel: '6. เสร็จสมบูรณ์',
    defaultPct: 100,
    tone: 'teal',
  },
  {
    stage: 'ชะลอ/ยกเลิก',
    shortLabel: '7. ชะลอ/ยกเลิก',
    defaultPct: 0,
    tone: 'rose',
  },
];

export type ProjectRiskLevel = 'ปกติ' | 'เฝ้าระวัง' | 'เร่งด่วน/ล่าช้า';

export const PROJECT_RISK_LEVELS: ProjectRiskLevel[] = [
  'ปกติ',
  'เฝ้าระวัง',
  'เร่งด่วน/ล่าช้า',
];

function hasEditOrReturnKeyword(text: string): boolean {
  return (
    text.includes('แก้ไข') ||
    text.includes('แก้้ไข') ||
    text.includes('ไก้ไข') ||
    text.includes('แก้ไป') ||
    text.includes('ส่งกลับ') ||
    text.includes('รับคืน')
  );
}

export function mapLegacyStage(raw?: string): ProjectTrackingStage | undefined {
  const v = (raw || '').trim();
  if (!v) return undefined;
  if (PROJECT_TRACKING_STAGES.some((s) => s.stage === v)) {
    return v as ProjectTrackingStage;
  }
  if (v === 'ยังไม่เริ่ม / รอจัดทำโครงการ' || v === 'รอจัดทำโครงการ') {
    return 'กลุ่มงานรับคืน/แก้ไข';
  }
  if (v === 'ส่งคืนแก้ไข / ปรับปรุงโครงการ') {
    return 'กลุ่มงานรับคืน/แก้ไข';
  }
  if (v === 'อยู่ระหว่างเสนอขออนุมัติ (กง.ปสผ.)') {
    return 'เสนอ กง.ปสผ.';
  }
  if (v === 'อนุมัติโครงการแล้ว / เตรียมดำเนินการ') {
    return 'อนุมัติแล้ว';
  }
  if (v === 'อยู่ระหว่างดำเนินกิจกรรม / สรุปผล' || v === 'กำลังจัด/สรุปผล') {
    return 'อยู่ระหว่างดำเนินโครงการ';
  }
  if (v === 'ดำเนินการและเบิกจ่ายเสร็จสิ้น' || v === 'เสร็จสิ้นสมบูรณ์') {
    return 'เสร็จสมบูรณ์';
  }
  if (v === 'ชะลอ / ยกเลิก') {
    return 'ชะลอ/ยกเลิก';
  }
  return undefined;
}

export function resolveTrackingDetails(
  r: Pick<
    BudgetRecord,
    | 'trackingStage'
    | 'progressPct'
    | 'riskLevel'
    | 'status'
    | 'isCompleted'
    | 'approvalStatus'
    | 'sentFromPlanDate'
    | 'outcomeSummary'
    | 'keyIssue'
    | 'nextStep'
  >
): {
  stage: ProjectTrackingStage;
  progressPct: number;
  riskLevel: ProjectRiskLevel;
} {
  const approval = (r.approvalStatus || '').trim();
  const issueAndNext = `${r.keyIssue || ''} ${r.nextStep || ''}`.trim();
  const needsRevision = hasEditOrReturnKeyword(approval) || hasEditOrReturnKeyword(issueAndNext);
  const isSubmittedToDg = approval.includes('อพช') || approval.includes('อนุมัติแล้ว') || approval.includes('อนุมัติโครงการแล้ว');
  const isDone = Boolean(
    r.isCompleted || r.status === 'ดำเนินการเรียบร้อยแล้ว' || r.status === 'เบิกจ่ายแล้ว'
  );

  const explicitStage = mapLegacyStage(r.trackingStage);
  let stage: ProjectTrackingStage;
  if (explicitStage) {
    stage = explicitStage;
  } else if (r.status === 'ชะลอ/ยกเลิก') {
    stage = 'ชะลอ/ยกเลิก';
  } else if (isDone) {
    stage = 'เสร็จสมบูรณ์';
  } else if (needsRevision) {
    stage = 'กลุ่มงานรับคืน/แก้ไข';
  } else if (approval.includes('ตรวจสอบภายใน')) {
    stage = 'อยู่ระหว่างตรวจสอบภายใน';
  } else if (
    approval.includes('อนุมัติโครงการแล้ว') ||
    approval.includes('อนุมัติแล้ว') ||
    approval.includes('ศพช.')
  ) {
    stage = 'อนุมัติแล้ว';
  } else if (
    approval.includes('ดำเนินโครงการ') ||
    approval.includes('กำลังดำเนินการ')
  ) {
    stage = 'อยู่ระหว่างดำเนินโครงการ';
  } else if (
    approval.includes('ปสผ') ||
    approval.includes('เสนอ') ||
    approval.includes('อพช') ||
    approval.includes('เขียนโครงการ') ||
    Boolean(r.sentFromPlanDate)
  ) {
    stage = 'เสนอ กง.ปสผ.';
  } else if (r.status === 'อยู่ระหว่างดำเนินการ') {
    stage = 'อยู่ระหว่างดำเนินโครงการ';
  } else {
    stage = 'กลุ่มงานรับคืน/แก้ไข';
  }

  let progressPct =
    typeof r.progressPct === 'number' && Number.isFinite(r.progressPct)
      ? Math.min(100, Math.max(0, Math.round(r.progressPct)))
      : isSubmittedToDg && !needsRevision
        ? 45
        : PROJECT_TRACKING_STAGES.find((s) => s.stage === stage)?.defaultPct ?? 0;
  if (isDone && !explicitStage) {
    progressPct = 100;
  }

  let riskLevel: ProjectRiskLevel;
  if (r.riskLevel && PROJECT_RISK_LEVELS.includes(r.riskLevel)) {
    riskLevel = r.riskLevel;
  } else if (
    stage === 'ชะลอ/ยกเลิก' ||
    (needsRevision &&
      (issueAndNext.includes('ผอ.') ||
        issueAndNext.includes('ส่งกลับ') ||
        issueAndNext.includes('ประมาณการ')))
  ) {
    riskLevel = 'เร่งด่วน/ล่าช้า';
  } else if (
    stage === 'กลุ่มงานรับคืน/แก้ไข' ||
    issueAndNext.includes('ปรับแผน')
  ) {
    riskLevel = 'เฝ้าระวัง';
  } else {
    riskLevel = 'ปกติ';
  }

  return { stage, progressPct, riskLevel };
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
  // Project approval status fields (S01 schema: วันที่รับเรื่อง / สถานะปัจจุบัน / ประเด็นสำคัญ / ขั้นตอนต่อไป)
  receivedDate?: string; // วันที่รับเรื่อง (e.g. 19.10.69)
  keyIssue?: string; // ประเด็นสำคัญ
  nextStep?: string; // ขั้นตอนต่อไป
  dataAsOf?: string; // ข้อมูล ณ วันที่ ...
  // Detailed Executive Tracking Fields
  trackingStage?: ProjectTrackingStage;
  progressPct?: number; // 0 - 100
  riskLevel?: ProjectRiskLevel;
  executiveNote?: string; // ข้อสั่งการ / ปัญหาอุปสรรคสำหรับผู้บริหาร
}

export interface GoogleSheetConnectionInfo {
  sheetId: string;
  sheetName?: string;
  gid?: string;
  spreadsheetTitle?: string;
  availableSheets?: Array<{ sheetId: number; title: string }>;
  autoSyncSeconds: number; // 0 = manual only, 5 | 10 | 30 | 60
  lastSyncedAt?: string;
  lastHash?: string;
  connectedMode?: 'public-csv' | 'api';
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
