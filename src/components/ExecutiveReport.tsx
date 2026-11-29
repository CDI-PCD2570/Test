import React, { useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Award,
  Ban,
  Building2,
  Calendar,
  CheckCheck,
  CheckCircle2,
  ChevronRight,
  ClipboardList,
  Clock,
  ExternalLink,
  Eye,
  FileSpreadsheet,
  FileText,
  Layers,
  MapPin,
  PencilLine,
  Printer,
  Save,
  Search,
  TrendingUp,
  Users,
  X,
} from 'lucide-react';
import {
  BudgetCeiling,
  BudgetRecord,
  DepartmentUnit,
  EXPENSE_CATEGORIES,
  FiscalYear,
  PROJECT_RISK_LEVELS,
  PROJECT_TRACKING_STAGES,
  ProjectRiskLevel,
  ProjectTrackingStage,
  RECORD_STATUS_OPTIONS,
  RecordStatus,
  resolveTrackingDetails,
} from '../types/budget';
import {
  formatCompactTHB,
  formatCurrencyTHB,
  formatPercent,
  formatThaiDate,
} from '../utils/formatters';

interface ExecutiveReportProps {
  fiscalYear: FiscalYear;
  periodLabel: string;
  selectedUnitId: string;
  units: DepartmentUnit[];
  yearRecords: BudgetRecord[];
  yearCeilings: BudgetCeiling[];
  onSelectUnit: (unitId: string) => void;
  onUpdateProjectTracking?: (
    recordId: string,
    patch: {
      trackingStage?: ProjectTrackingStage;
      progressPct?: number;
      riskLevel?: ProjectRiskLevel;
      executiveNote?: string;
    }
  ) => void;
  onEditRecord?: (record: BudgetRecord) => void;
  onConfirmInlineEdit?: (updatedRecord: BudgetRecord, originalRecord: BudgetRecord) => Promise<void> | void;
  sheetTabName?: string;
  onOpenTrackingView?: () => void;
}

interface UnitSummaryRow {
  unitId: string;
  unitName: string;
  projectCount: number;
  completedCount: number;
  inProgressCount: number;
  plannedCount: number;
  cancelledCount: number;
  ceilingAmount: number;
  plannedAmount: number;
  allocatedTotal: number;
  disbursedTotal: number;
  remainingTotal: number;
  disbursementPct: number;
  statusLabel: string;
  statusTone: 'emerald' | 'blue' | 'amber' | 'rose' | 'slate';
}

function getStatusVisual(status: RecordStatus) {
  switch (status) {
    case 'ดำเนินการเรียบร้อยแล้ว':
      return {
        icon: CheckCheck,
        textClass: 'text-teal-700 dark:text-teal-300',
        barClass: 'bg-teal-500',
      };
    case 'เบิกจ่ายแล้ว':
      return {
        icon: CheckCircle2,
        textClass: 'text-emerald-700 dark:text-emerald-300',
        barClass: 'bg-emerald-500',
      };
    case 'อยู่ระหว่างดำเนินการ':
      return {
        icon: Clock,
        textClass: 'text-amber-700 dark:text-amber-300',
        barClass: 'bg-amber-500',
      };
    case 'ชะลอ/ยกเลิก':
      return {
        icon: Ban,
        textClass: 'text-slate-600 dark:text-slate-300',
        barClass: 'bg-slate-400 dark:bg-slate-500',
      };
    default:
      return {
        icon: FileText,
        textClass: 'text-blue-700 dark:text-blue-300',
        barClass: 'bg-blue-500',
      };
  }
}

export const ExecutiveReport: React.FC<ExecutiveReportProps> = ({
  fiscalYear,
  periodLabel,
  selectedUnitId,
  units,
  yearRecords,
  yearCeilings,
  onSelectUnit,
  onUpdateProjectTracking,
  onEditRecord,
  onConfirmInlineEdit,
  sheetTabName,
  onOpenTrackingView,
}) => {
  const [detailTab, setDetailTab] = useState<'units' | 'sections' | 'approval' | 'categories'>('units');
  const [trackerStatusFilter, setTrackerStatusFilter] = useState<'ALL' | RecordStatus>('ALL');
  const [trackerStageFilter, setTrackerStageFilter] = useState<'ALL' | ProjectTrackingStage>('ALL');
  const [trackerRiskFilter, setTrackerRiskFilter] = useState<'ALL' | ProjectRiskLevel>('ALL');
  const [trackerSearch, setTrackerSearch] = useState('');
  const [noteDrafts, setNoteDrafts] = useState<Record<string, string>>({});
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(null);
  const [inlineSheetMode, setInlineSheetMode] = useState(false);
  const [inlineDrafts, setInlineDrafts] = useState<
    Record<
      string,
      {
        title?: string;
        unitId?: string;
        receivedDate?: string;
        approvalStatus?: string;
        plannedInput?: string;
        disbursedInput?: string;
        keyIssue?: string;
        nextStep?: string;
      }
    >
  >({});
  const [savingInlineId, setSavingInlineId] = useState<string | null>(null);

  const activeTabLabel = sheetTabName || 'Sheet 1';

  const updateInlineDraft = (
    recId: string,
    patch: {
      title?: string;
      unitId?: string;
      receivedDate?: string;
      approvalStatus?: string;
      plannedInput?: string;
      disbursedInput?: string;
      keyIssue?: string;
      nextStep?: string;
    }
  ) => {
    setInlineDrafts((prev) => ({
      ...prev,
      [recId]: {
        ...(prev[recId] || {}),
        ...patch,
      },
    }));
  };

  const handleCommitInlineRow = async (rec: BudgetRecord) => {
    const draft = inlineDrafts[rec.id];
    if (!draft || !onConfirmInlineEdit) return;

    const nextTitle = (draft.title !== undefined ? draft.title : rec.title).trim();
    if (!nextTitle) return;

    const nextUnit = units.find((u) => u.id === (draft.unitId || rec.unitId)) || units[0];
    const parsedPlan =
      draft.plannedInput !== undefined
        ? parseFloat(draft.plannedInput.replace(/,/g, '').trim())
        : rec.plannedAmount;
    const parsedDisb =
      draft.disbursedInput !== undefined
        ? parseFloat(draft.disbursedInput.replace(/,/g, '').trim())
        : rec.disbursedAmount;

    const nextPlanned =
      Number.isFinite(parsedPlan) && parsedPlan >= 0
        ? Math.round(parsedPlan * 100) / 100
        : rec.plannedAmount;
    const nextDisbursed =
      Number.isFinite(parsedDisb) && parsedDisb >= 0
        ? Math.round(parsedDisb * 100) / 100
        : rec.disbursedAmount;

    const updatedRecord: BudgetRecord = {
      ...rec,
      title: nextTitle,
      unitId: nextUnit?.id || rec.unitId,
      unitName: nextUnit?.name || rec.unitName,
      receivedDate:
        draft.receivedDate !== undefined ? draft.receivedDate.trim() : rec.receivedDate,
      approvalStatus:
        draft.approvalStatus !== undefined ? draft.approvalStatus.trim() : rec.approvalStatus,
      plannedAmount: nextPlanned,
      disbursedAmount: nextDisbursed,
      recordType:
        nextDisbursed > 0 || rec.isCompleted ? 'เบิกจ่ายจริง' : 'งบจัดสรร / แผนงบ',
      keyIssue: draft.keyIssue !== undefined ? draft.keyIssue.trim() : rec.keyIssue,
      nextStep: draft.nextStep !== undefined ? draft.nextStep.trim() : rec.nextStep,
      updatedAt: new Date().toISOString(),
    };

    setSavingInlineId(rec.id);
    try {
      await onConfirmInlineEdit(updatedRecord, rec);
      setInlineDrafts((prev) => {
        const next = { ...prev };
        delete next[rec.id];
        return next;
      });
    } finally {
      setSavingInlineId(null);
    }
  };

  const centralCeiling = useMemo(
    () =>
      yearCeilings
        .filter((c) => c.unitId === 'ALL')
        .reduce((s, c) => s + c.allocatedAmount, 0),
    [yearCeilings]
  );

  // Compute Unit-by-Unit Executive Performance Matrix
  const unitRows: UnitSummaryRow[] = useMemo(() => {
    return units.map((unit) => {
      const unitRecs = yearRecords.filter((r) => r.unitId === unit.id);
      const activeRecs = unitRecs.filter((r) => r.status !== 'ชะลอ/ยกเลิก');

      const ceilingAmount = yearCeilings
        .filter((c) => c.unitId === unit.id)
        .reduce((s, c) => s + c.allocatedAmount, 0);

      const plannedAmount = activeRecs.reduce((s, r) => s + r.plannedAmount, 0);
      const disbursedTotal = activeRecs.reduce((s, r) => s + r.disbursedAmount, 0);

      const allocatedTotal = ceilingAmount + plannedAmount;
      const remainingTotal = allocatedTotal - disbursedTotal;
      const disbursementPct =
        allocatedTotal > 0 ? (disbursedTotal / allocatedTotal) * 100 : disbursedTotal > 0 ? 100 : 0;

      const completedCount = unitRecs.filter(
        (r) => r.status === 'ดำเนินการเรียบร้อยแล้ว' || r.status === 'เบิกจ่ายแล้ว'
      ).length;
      const inProgressCount = unitRecs.filter(
        (r) => r.status === 'อยู่ระหว่างดำเนินการ'
      ).length;
      const plannedCount = unitRecs.filter(
        (r) => r.status === 'วางแผน / รอดำเนินการ'
      ).length;
      const cancelledCount = unitRecs.filter((r) => r.status === 'ชะลอ/ยกเลิก').length;

      let statusLabel = 'ยังไม่มีรายการ';
      let statusTone: UnitSummaryRow['statusTone'] = 'slate';

      if (allocatedTotal > 0 && disbursedTotal > allocatedTotal) {
        statusLabel = 'เบิกจ่ายเกินวงเงิน';
        statusTone = 'rose';
      } else if (unitRecs.length === 0 && ceilingAmount === 0) {
        statusLabel = 'ยังไม่มีรายการ';
        statusTone = 'slate';
      } else if (disbursementPct >= 80) {
        statusLabel = 'เบิกจ่ายสูงตามเป้า';
        statusTone = 'emerald';
      } else if (disbursementPct >= 40) {
        statusLabel = 'ดำเนินการต่อเนื่อง';
        statusTone = 'blue';
      } else if (allocatedTotal > 0 || unitRecs.length > 0) {
        statusLabel = 'ควรเร่งรัดเบิกจ่าย';
        statusTone = 'amber';
      }

      return {
        unitId: unit.id,
        unitName: unit.name,
        projectCount: unitRecs.length,
        completedCount,
        inProgressCount,
        plannedCount,
        cancelledCount,
        ceilingAmount,
        plannedAmount,
        allocatedTotal,
        disbursedTotal,
        remainingTotal,
        disbursementPct,
        statusLabel,
        statusTone,
      };
    });
  }, [units, yearCeilings, yearRecords]);

  // Overall Totals (including Central Ceiling if set)
  const overallTotals = useMemo(() => {
    const unitAllocated = unitRows.reduce((s, r) => s + r.allocatedTotal, 0);
    const totalAllocatedWithCentral = unitAllocated + centralCeiling;
    const totalDisbursed = unitRows.reduce((s, r) => s + r.disbursedTotal, 0);
    const totalRemaining = totalAllocatedWithCentral - totalDisbursed;
    const overallPct =
      totalAllocatedWithCentral > 0 ? (totalDisbursed / totalAllocatedWithCentral) * 100 : 0;

    const totalProjects = yearRecords.length;
    const activeProjects = yearRecords.filter((r) => r.status !== 'ชะลอ/ยกเลิก').length;
    const completedProjects = yearRecords.filter(
      (r) => r.status === 'ดำเนินการเรียบร้อยแล้ว' || r.status === 'เบิกจ่ายแล้ว'
    ).length;
    const inProgressProjects = yearRecords.filter(
      (r) => r.status === 'อยู่ระหว่างดำเนินการ'
    ).length;
    const waitingProjects = yearRecords.filter(
      (r) => r.status === 'วางแผน / รอดำเนินการ'
    ).length;
    const completionRate = activeProjects > 0 ? (completedProjects / activeProjects) * 100 : 0;

    return {
      unitAllocated,
      totalAllocatedWithCentral,
      totalDisbursed,
      totalRemaining,
      overallPct,
      totalProjects,
      activeProjects,
      completedProjects,
      inProgressProjects,
      waitingProjects,
      completionRate,
    };
  }, [centralCeiling, unitRows, yearRecords]);

  // Top Performer & Watchlist Unit
  const { topUnit, watchlistUnit } = useMemo(() => {
    const activeUnits = unitRows.filter((u) => u.allocatedTotal > 0 || u.disbursedTotal > 0);
    if (activeUnits.length === 0) {
      return { topUnit: null, watchlistUnit: null };
    }
    const sortedDesc = [...activeUnits].sort(
      (a, b) => b.disbursementPct - a.disbursementPct || b.disbursedTotal - a.disbursedTotal
    );
    const overBudget = activeUnits.find((u) => u.remainingTotal < 0);
    const lowestWithAllocation = [...activeUnits]
      .filter((u) => u.allocatedTotal > 0)
      .sort((a, b) => a.disbursementPct - b.disbursementPct)[0];

    return {
      topUnit: sortedDesc[0],
      watchlistUnit: overBudget || lowestWithAllocation || null,
    };
  }, [unitRows]);

  // Scoped records by selected unit for linked Status + 7-Stage pipeline
  const unitScopedRecords = useMemo(() => {
    return selectedUnitId === 'ALL'
      ? yearRecords
      : yearRecords.filter((r) => r.unitId === selectedUnitId);
  }, [selectedUnitId, yearRecords]);

  // Status Breakdown across all 5 statuses (linked with 7-stage tracker)
  const statusBreakdown = useMemo(() => {
    const totalCount = Math.max(unitScopedRecords.length, 1);
    return RECORD_STATUS_OPTIONS.map((status) => {
      const matched = unitScopedRecords.filter((r) => r.status === status);
      const amount = matched.reduce(
        (s, r) => s + (r.plannedAmount || r.disbursedAmount),
        0
      );
      return {
        status,
        count: matched.length,
        sharePct: (matched.length / totalCount) * 100,
        amount,
        ...getStatusVisual(status),
      };
    });
  }, [unitScopedRecords]);

  // Budget Section & Output Breakdown (งบดำเนินงาน / ผลผลิตที่ 1-2 / งบฝึกอบรม)
  const sectionOutputBreakdown = useMemo(() => {
    const map = new Map<
      string,
      {
        key: string;
        section: string;
        output: string;
        count: number;
        completedCount: number;
        planned: number;
        disbursed: number;
      }
    >();

    for (const r of yearRecords) {
      if (r.status === 'ชะลอ/ยกเลิก') continue;
      const section = (r.budgetSection || 'งบดำเนินงาน').trim();
      const output = (r.outputName || (section === 'งบฝึกอบรม' ? 'โครงการฝึกอบรมบุคลากรกรมการพัฒนาชุมชน' : 'งานบริหารทั่วไป / อื่นๆ')).trim();
      const key = `${section}::${output}`;
      const prev = map.get(key) || {
        key,
        section,
        output,
        count: 0,
        completedCount: 0,
        planned: 0,
        disbursed: 0,
      };
      const done = Boolean(
        r.isCompleted || r.status === 'ดำเนินการเรียบร้อยแล้ว' || r.status === 'เบิกจ่ายแล้ว'
      );
      prev.count += 1;
      if (done) prev.completedCount += 1;
      prev.planned += r.plannedAmount;
      prev.disbursed += r.disbursedAmount;
      map.set(key, prev);
    }

    return Array.from(map.values()).map((row) => ({
      ...row,
      execPct: row.planned > 0 ? (row.disbursed / row.planned) * 100 : row.disbursed > 0 ? 100 : 0,
    }));
  }, [yearRecords]);

  // Approval Status Breakdown (กง.เขียนโครงการ / กลุ่มงานรับคืน / ฯลฯ)
  const approvalBreakdown = useMemo(() => {
    const map = new Map<
      string,
      {
        stage: string;
        count: number;
        completedCount: number;
        planned: number;
        disbursed: number;
      }
    >();

    for (const r of yearRecords) {
      if (r.status === 'ชะลอ/ยกเลิก') continue;
      const stage = (r.approvalStatus || 'ไม่ระบุสถานะขออนุมัติ').trim();
      const prev = map.get(stage) || {
        stage,
        count: 0,
        completedCount: 0,
        planned: 0,
        disbursed: 0,
      };
      const done = Boolean(
        r.isCompleted || r.status === 'ดำเนินการเรียบร้อยแล้ว' || r.status === 'เบิกจ่ายแล้ว'
      );
      prev.count += 1;
      if (done) prev.completedCount += 1;
      prev.planned += r.plannedAmount;
      prev.disbursed += r.disbursedAmount;
      map.set(stage, prev);
    }

    return Array.from(map.values()).sort((a, b) => b.count - a.count || b.planned - a.planned);
  }, [yearRecords]);

  // Category Breakdown
  const categoryBreakdown = useMemo(() => {
    return EXPENSE_CATEGORIES.map((cat) => {
      const catRecs = yearRecords.filter(
        (r) => r.category === cat.name && r.status !== 'ชะลอ/ยกเลิก'
      );
      const planned = catRecs.reduce((s, r) => s + r.plannedAmount, 0);
      const disbursed = catRecs.reduce((s, r) => s + r.disbursedAmount, 0);
      return {
        ...cat,
        count: catRecs.length,
        planned,
        disbursed,
        sharePct:
          overallTotals.totalDisbursed > 0
            ? (disbursed / overallTotals.totalDisbursed) * 100
            : 0,
      };
    });
  }, [overallTotals.totalDisbursed, yearRecords]);

  // High-value pending / in-progress projects for executive attention
  const priorityProjects = useMemo(() => {
    return yearRecords
      .filter(
        (r) => r.status === 'วางแผน / รอดำเนินการ' || r.status === 'อยู่ระหว่างดำเนินการ'
      )
      .map((r) => ({
        ...r,
        amount: r.plannedAmount || r.disbursedAmount,
      }))
      .sort((a, b) => b.amount - a.amount)
      .slice(0, 5);
  }, [yearRecords]);

  const maxUnitScale = useMemo(() => {
    return Math.max(
      ...unitRows.map((r) => Math.max(r.allocatedTotal, r.disbursedTotal)),
      1
    );
  }, [unitRows]);

  const overBudgetUnits = useMemo(
    () => unitRows.filter((u) => u.remainingTotal < 0),
    [unitRows]
  );

  // Records scoped by unit AND clicked operational status
  const statusScopedRecords = useMemo(() => {
    return trackerStatusFilter === 'ALL'
      ? unitScopedRecords
      : unitScopedRecords.filter((r) => r.status === trackerStatusFilter);
  }, [trackerStatusFilter, unitScopedRecords]);

  // Detailed 7-Stage Executive Pipeline Breakdown (linked to Status summary)
  const stagePipeline = useMemo(() => {
    const total = Math.max(statusScopedRecords.length, 1);

    return PROJECT_TRACKING_STAGES.map((stageMeta) => {
      const matched = statusScopedRecords.filter(
        (r) => resolveTrackingDetails(r).stage === stageMeta.stage
      );
      const planned = matched.reduce((s, r) => s + r.plannedAmount, 0);
      const disbursed = matched.reduce((s, r) => s + r.disbursedAmount, 0);
      return {
        ...stageMeta,
        count: matched.length,
        sharePct: (matched.length / total) * 100,
        planned,
        disbursed,
      };
    });
  }, [statusScopedRecords]);

  // Risk / Urgency Counts (linked to Status summary)
  const riskCounts = useMemo(() => {
    const counts: Record<ProjectRiskLevel, number> = {
      'ปกติ': 0,
      'เฝ้าระวัง': 0,
      'เร่งด่วน/ล่าช้า': 0,
    };
    let avgProgress = 0;
    for (const r of statusScopedRecords) {
      const t = resolveTrackingDetails(r);
      counts[t.riskLevel] += 1;
      avgProgress += t.progressPct;
    }
    return {
      total: statusScopedRecords.length,
      avgProgress: statusScopedRecords.length > 0 ? avgProgress / statusScopedRecords.length : 0,
      counts,
    };
  }, [statusScopedRecords]);

  // Filtered Projects for Detailed Executive Tracker Table
  const trackedProjects = useMemo(() => {
    const q = trackerSearch.trim().toLowerCase();
    return statusScopedRecords
      .filter((r) => {
        const tracking = resolveTrackingDetails(r);
        if (trackerStageFilter !== 'ALL' && tracking.stage !== trackerStageFilter) {
          return false;
        }
        if (trackerRiskFilter !== 'ALL' && tracking.riskLevel !== trackerRiskFilter) {
          return false;
        }
        if (!q) return true;
        return (
          r.title.toLowerCase().includes(q) ||
          r.unitName.toLowerCase().includes(q) ||
          (r.parentTitle || '').toLowerCase().includes(q) ||
          (r.venue || '').toLowerCase().includes(q) ||
          (r.approvalStatus || '').toLowerCase().includes(q) ||
          (r.executiveNote || '').toLowerCase().includes(q) ||
          (r.receivedDate || '').toLowerCase().includes(q) ||
          (r.keyIssue || '').toLowerCase().includes(q) ||
          (r.nextStep || '').toLowerCase().includes(q) ||
          (r.itemNo || '').toLowerCase().includes(q)
        );
      })
      .map((r) => ({
        record: r,
        tracking: resolveTrackingDetails(r),
      }))
      .sort((a, b) => {
        const riskRank = (level: ProjectRiskLevel) =>
          level === 'เร่งด่วน/ล่าช้า' ? 0 : level === 'เฝ้าระวัง' ? 1 : 2;
        const rCmp = riskRank(a.tracking.riskLevel) - riskRank(b.tracking.riskLevel);
        if (rCmp !== 0) return rCmp;
        return (b.record.plannedAmount || 0) - (a.record.plannedAmount || 0);
      });
  }, [statusScopedRecords, trackerRiskFilter, trackerSearch, trackerStageFilter]);

  const selectedProjectRecord = useMemo(
    () => (selectedProjectId ? yearRecords.find((r) => r.id === selectedProjectId) ?? null : null),
    [selectedProjectId, yearRecords]
  );

  return (
    <section
      id="executive-report"
      aria-label="Dashboard รายงานผู้บริหาร"
      className="print-reset rounded-xl border border-slate-200 bg-white shadow-xs dark:border-slate-800 dark:bg-slate-900"
    >
      {/* Executive Header */}
      <div className="flex flex-col gap-3 border-b border-slate-200 px-5 py-4 lg:flex-row lg:items-center lg:justify-between dark:border-slate-800">
        <div className="flex items-start gap-3">
          <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-indigo-200 bg-indigo-50 text-indigo-700 dark:border-indigo-900/60 dark:bg-indigo-950/50 dark:text-indigo-300">
            <ClipboardList className="h-4 w-4" />
          </div>
          <div>
            <h2 className="text-base font-bold text-slate-900 sm:text-lg dark:text-white">
              Dashboard รายงานผู้บริหาร · ปีงบประมาณ พ.ศ. {fiscalYear}
            </h2>
            <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300">
              ช่วงเวลา: {periodLabel} · ครอบคลุม {units.length} หน่วยงาน/สังกัด · รายการนำเสนอ{' '}
              {yearRecords.length} รายการ
              {yearRecords.find((r) => r.dataAsOf)?.dataAsOf
                ? ` · ${yearRecords.find((r) => r.dataAsOf)?.dataAsOf}`
                : ''}
            </p>
          </div>
        </div>

        <div className="no-print flex flex-wrap items-center gap-2">
          {selectedUnitId !== 'ALL' && (
            <button
              type="button"
              onClick={() => onSelectUnit('ALL')}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-medium text-blue-700 hover:bg-blue-100 whitespace-nowrap shrink-0 dark:border-blue-900 dark:bg-blue-950/50 dark:text-blue-300"
            >
              แสดงเปรียบเทียบทุกหน่วยงาน
            </button>
          )}
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700"
          >
            <Printer className="h-3.5 w-3.5" />
            พิมพ์รายงานผู้บริหาร
          </button>
        </div>
      </div>

      {/* Band 1: 4-Column Executive Key Indicator Strip */}
      <div className="grid grid-cols-1 divide-y divide-slate-200 border-b border-slate-200 sm:grid-cols-2 sm:divide-y-0 sm:divide-x xl:grid-cols-4 dark:divide-slate-800 dark:border-slate-800">
        {/* Metric 1: Execution Rate */}
        <div className="p-5">
          <div className="flex items-center justify-between gap-2 text-xs font-medium text-slate-600 dark:text-slate-300">
            <span>อัตราเบิกจ่ายเทียบงบรวม</span>
            <TrendingUp className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
          </div>
          <div className="mt-2 font-mono-num text-2xl font-bold text-slate-900 dark:text-white">
            {formatPercent(overallTotals.overallPct)}
          </div>
          <div className="mt-1.5 text-xs text-slate-600 dark:text-slate-300 font-mono-num">
            เบิกจ่าย ฿{formatCompactTHB(overallTotals.totalDisbursed)} / ฿
            {formatCompactTHB(overallTotals.totalAllocatedWithCentral)}
          </div>
          <div className="mt-2 flex items-center gap-1.5 text-xs font-medium">
            {overallTotals.totalRemaining < 0 ? (
              <span className="inline-flex items-center gap-1 text-rose-600 dark:text-rose-300">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                เกินกรอบงบ ฿{formatCurrencyTHB(Math.abs(overallTotals.totalRemaining), true)}
              </span>
            ) : overallTotals.overallPct >= 80 ? (
              <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-300">
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                เบิกจ่ายใกล้ครบตามเป้าหมาย
              </span>
            ) : overallTotals.totalDisbursed > 0 ? (
              <span className="inline-flex items-center gap-1 text-blue-700 dark:text-blue-300">
                <Clock className="h-3.5 w-3.5 shrink-0" />
                คงเหลือเบิกจ่าย ฿{formatCompactTHB(overallTotals.totalRemaining)}
              </span>
            ) : (
              <span className="text-slate-500 dark:text-slate-400">
                ยังไม่มีการเบิกจ่ายในช่วงเวลาที่เลือก
              </span>
            )}
          </div>
        </div>

        {/* Metric 2: Plan / Project Completion */}
        <div className="p-5">
          <div className="flex items-center justify-between gap-2 text-xs font-medium text-slate-600 dark:text-slate-300">
            <span>ผลสัมฤทธิ์แผนงาน / โครงการ</span>
            <CheckCheck className="h-4 w-4 text-teal-600 dark:text-teal-400" />
          </div>
          <div className="mt-2 font-mono-num text-2xl font-bold text-slate-900 dark:text-white">
            {formatPercent(overallTotals.completionRate)}
          </div>
          <div className="mt-1.5 text-xs text-slate-600 dark:text-slate-300 font-mono-num">
            เสร็จสิ้น/เบิกแล้ว {overallTotals.completedProjects} จาก {overallTotals.activeProjects}{' '}
            รายการที่เดินหน้า
          </div>
          <div className="mt-2 text-xs text-slate-600 dark:text-slate-300">
            อยู่ระหว่างดำเนินการ {overallTotals.inProgressProjects} · รอดำเนินการ{' '}
            {overallTotals.waitingProjects}
          </div>
        </div>

        {/* Metric 3: Top Disbursing Unit */}
        <div className="p-5">
          <div className="flex items-center justify-between gap-2 text-xs font-medium text-slate-600 dark:text-slate-300">
            <span>หน่วยงานเบิกจ่ายเด่นสุด</span>
            <Award className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
          </div>
          {topUnit ? (
            <>
              <div className="mt-2 font-mono-num text-2xl font-bold text-emerald-700 dark:text-emerald-300">
                {formatPercent(topUnit.disbursementPct)}
              </div>
              <div className="mt-1.5 truncate text-xs font-semibold text-slate-900 dark:text-white">
                {topUnit.unitName}
              </div>
              <div className="mt-1 text-xs font-mono-num text-slate-600 dark:text-slate-300">
                เบิกจ่ายสะสม ฿{formatCurrencyTHB(topUnit.disbursedTotal, true)}
              </div>
              <div className="mt-1.5 text-[11px] font-mono-num text-slate-600 dark:text-slate-300">
                เสร็จสิ้น {topUnit.completedCount} · เหลืออีก{' '}
                {topUnit.inProgressCount + topUnit.plannedCount} รายการ (จาก{' '}
                {topUnit.projectCount} รายการ)
              </div>
            </>
          ) : (
            <>
              <div className="mt-2 text-2xl font-bold text-slate-400 dark:text-slate-500">-</div>
              <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
                ยังไม่มีข้อมูลเปรียบเทียบรายหน่วยงาน
              </p>
            </>
          )}
        </div>

        {/* Metric 4: Watchlist / Priority Follow-up */}
        <div className="p-5">
          <div className="flex items-center justify-between gap-2 text-xs font-medium text-slate-600 dark:text-slate-300">
            <span>หน่วยงานที่ควรติดตามใกล้ชิด</span>
            <AlertTriangle className="h-4 w-4 text-amber-600 dark:text-amber-400" />
          </div>
          {watchlistUnit ? (
            (() => {
              const remainingItemsCount =
                watchlistUnit.inProgressCount + watchlistUnit.plannedCount;
              return (
                <>
                  <div
                    className={`mt-2 font-mono-num text-2xl font-bold ${
                      watchlistUnit.remainingTotal < 0
                        ? 'text-rose-600 dark:text-rose-300'
                        : 'text-amber-700 dark:text-amber-300'
                    }`}
                  >
                    {formatPercent(watchlistUnit.disbursementPct)}
                  </div>
                  <div className="mt-1.5 truncate text-xs font-semibold text-slate-900 dark:text-white">
                    {watchlistUnit.unitName}
                  </div>
                  <div className="mt-1 text-xs font-mono-num text-slate-600 dark:text-slate-300">
                    {watchlistUnit.remainingTotal < 0
                      ? `เกินงบ ฿${formatCurrencyTHB(Math.abs(watchlistUnit.remainingTotal), true)}`
                      : `คงเหลืออีก ฿${formatCurrencyTHB(watchlistUnit.remainingTotal, true)}`}
                  </div>
                  <div className="mt-1.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-slate-600 dark:text-slate-300">
                    <span className="font-mono-num font-semibold text-amber-700 dark:text-amber-300">
                      เหลืออีก {remainingItemsCount} รายการ
                    </span>
                    <span className="text-slate-400 dark:text-slate-500">·</span>
                    <span className="font-mono-num text-[11px]">
                      กำลังทำ {watchlistUnit.inProgressCount} / รอ {watchlistUnit.plannedCount}{' '}
                      (จาก {watchlistUnit.projectCount} รายการ)
                    </span>
                  </div>
                </>
              );
            })()
          ) : (
            <>
              <div className="mt-2 text-2xl font-bold text-slate-400 dark:text-slate-500">-</div>
              <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
                ยังไม่มีหน่วยงานที่ต้องเร่งรัดพิเศษ
              </p>
            </>
          )}
        </div>
      </div>

      {/* Band 2: Comparative Unit Bars (Full Width Responsive Grid) */}
      <div className="border-b border-slate-200 p-5 dark:border-slate-800">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-4">
          <div className="flex items-center gap-2">
            <Building2 className="h-4 w-4 text-blue-600 dark:text-blue-400" />
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              เปรียบเทียบการใช้งบประมาณรายหน่วยงาน / สังกัด{' '}
              <span className="no-print">(คลิกเพื่อกรอง)</span>
            </h3>
          </div>
          {centralCeiling > 0 && (
            <span className="text-[11px] text-slate-600 dark:text-slate-300">
              งบรวมส่วนกลาง (ไม่แยกหน่วยงาน): ฿{formatCurrencyTHB(centralCeiling, true)}
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {unitRows.map((row) => {
            const isSelected = selectedUnitId === row.unitId;
            const allocatedWidthPct =
              row.allocatedTotal > 0
                ? Math.max(4, (row.allocatedTotal / maxUnitScale) * 100)
                : 0;
            const fillPct = Math.min(100, Math.max(0, row.disbursementPct));
            const fillBarColor =
              row.statusTone === 'rose'
                ? 'bg-rose-500'
                : row.statusTone === 'emerald'
                  ? 'bg-emerald-500'
                  : row.statusTone === 'amber'
                    ? 'bg-amber-500'
                    : 'bg-blue-600';

            return (
              <button
                key={row.unitId}
                type="button"
                onClick={() =>
                  onSelectUnit(selectedUnitId === row.unitId ? 'ALL' : row.unitId)
                }
                className={`block w-full rounded-lg border px-3.5 py-2.5 text-left transition-colors ${
                  isSelected
                    ? 'border-blue-500 bg-blue-50/70 dark:border-blue-500 dark:bg-blue-950/40'
                    : 'border-slate-200/80 bg-slate-50/50 hover:bg-slate-100/80 dark:border-slate-800 dark:bg-slate-950/50 dark:hover:bg-slate-800/70'
                }`}
              >
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-900 dark:text-white">
                    {row.unitName}
                  </span>
                  <div className="flex items-center gap-3 font-mono-num text-xs">
                    <span className="text-slate-600 dark:text-slate-300">
                      เบิกจ่าย ฿{formatCurrencyTHB(row.disbursedTotal, true)} / ฿
                      {formatCurrencyTHB(row.allocatedTotal, true)}
                    </span>
                    <span
                      className={`font-bold ${
                        row.statusTone === 'rose'
                          ? 'text-rose-600 dark:text-rose-300'
                          : row.statusTone === 'emerald'
                            ? 'text-emerald-700 dark:text-emerald-300'
                            : row.statusTone === 'amber'
                              ? 'text-amber-700 dark:text-amber-300'
                              : row.statusTone === 'blue'
                                ? 'text-blue-700 dark:text-blue-300'
                                : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {formatPercent(row.disbursementPct)}
                    </span>
                  </div>
                </div>

                {/* Proportional Track */}
                <div className="print-bar-track mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                  {row.allocatedTotal > 0 ? (
                    <div
                      className="h-full rounded-full bg-slate-300/80 dark:bg-slate-700"
                      style={{ width: `${allocatedWidthPct}%` }}
                    >
                      <div
                        className={`print-bar-fill h-full rounded-full transition-all duration-300 ${fillBarColor}`}
                        style={{ width: `${fillPct}%` }}
                      />
                    </div>
                  ) : row.disbursedTotal > 0 ? (
                    <div
                      className={`print-bar-fill h-full rounded-full ${fillBarColor}`}
                      style={{
                        width: `${Math.min(100, (row.disbursedTotal / maxUnitScale) * 100)}%`,
                      }}
                    />
                  ) : null}
                </div>

                <div className="mt-1.5 flex items-center justify-between text-[11px] text-slate-600 dark:text-slate-300">
                  <span>
                    {row.projectCount} รายการ · เสร็จสิ้น/เบิกแล้ว {row.completedCount} ·
                    กำลังดำเนินการ {row.inProgressCount}
                  </span>
                  <span>{row.statusLabel}</span>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Band 3: Detailed Breakdown Matrix (Units / Sections & Outputs / Approval Status / Categories) */}
      <div className="border-b border-slate-200 p-5 dark:border-slate-800">
        <div className="flex flex-col gap-3 pb-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 sm:text-base dark:text-white">
              {detailTab === 'units'
                ? 'ตารางรายงานสรุปงบประมาณและผลดำเนินงานรายกลุ่มงานอย่างละเอียด'
                : detailTab === 'sections'
                  ? 'ตารางสรุปตามหมวดงบและผลผลิต (งบดำเนินงาน / งบฝึกอบรม)'
                  : detailTab === 'approval'
                    ? 'ตารางสรุปสถานะขออนุมัติโครงการ (ติดตามการส่งต่อ กง.ปสผ.)'
                    : 'ตารางสรุปงบประมาณตามหมวดรายจ่าย'}
            </h3>
            <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300">
              แสดงยอดกรอบงบประมาณ แผนโครงการ ผลเบิกจ่ายจริง คงเหลือ และสถานะภาพรวมสำหรับนำเสนอผู้บริหาร
            </p>
          </div>

          <div className="no-print flex flex-wrap items-center gap-1 self-start rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
            <button
              type="button"
              onClick={() => setDetailTab('units')}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                detailTab === 'units'
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-white'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
              }`}
            >
              รายกลุ่มงาน (7 หน่วยงาน)
            </button>
            <button
              type="button"
              onClick={() => setDetailTab('sections')}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                detailTab === 'sections'
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-white'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
              }`}
            >
              ตามหมวดงบ / ผลผลิต
            </button>
            <button
              type="button"
              onClick={() => setDetailTab('approval')}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                detailTab === 'approval'
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-white'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
              }`}
            >
              สถานะขออนุมัติ
            </button>
            <button
              type="button"
              onClick={() => setDetailTab('categories')}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                detailTab === 'categories'
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-white'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
              }`}
            >
              หมวดรายจ่าย
            </button>
          </div>
        </div>

        {detailTab === 'units' ? (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/80 font-semibold text-slate-700 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-200">
                  <th className="px-3 py-3">หน่วยงาน / สังกัด</th>
                  <th className="px-3 py-3 text-right whitespace-nowrap">ทั้งหมด</th>
                  <th className="px-3 py-3 text-right whitespace-nowrap">เสร็จสิ้น/เบิกแล้ว</th>
                  <th className="px-3 py-3 text-right whitespace-nowrap">กำลังทำ/รอ</th>
                  <th className="px-3 py-3 text-right whitespace-nowrap">กรอบงบ+แผน (฿)</th>
                  <th className="px-3 py-3 text-right whitespace-nowrap">เบิกจ่ายจริง (฿)</th>
                  <th className="px-3 py-3 text-right whitespace-nowrap">คงเหลือ (฿)</th>
                  <th className="px-3 py-3 text-right whitespace-nowrap">อัตราเบิกจ่าย</th>
                  <th className="px-3 py-3 whitespace-nowrap">ประเมินผลภาพรวม</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {unitRows.map((r) => (
                  <tr
                    key={r.unitId}
                    className="transition-colors hover:bg-slate-50/90 dark:hover:bg-slate-800/40"
                  >
                    <td className="px-3 py-3 font-semibold text-slate-900 dark:text-white">
                      {r.unitName}
                    </td>
                    <td className="px-3 py-3 text-right font-mono-num text-slate-700 dark:text-slate-200">
                      {r.projectCount}
                    </td>
                    <td className="px-3 py-3 text-right font-mono-num text-emerald-700 dark:text-emerald-300">
                      {r.completedCount}
                    </td>
                    <td className="px-3 py-3 text-right font-mono-num text-amber-700 dark:text-amber-300">
                      {r.inProgressCount + r.plannedCount}
                    </td>
                    <td className="px-3 py-3 text-right font-mono-num text-blue-700 dark:text-blue-300">
                      {formatCurrencyTHB(r.allocatedTotal, true)}
                    </td>
                    <td className="px-3 py-3 text-right font-mono-num font-semibold text-rose-600 dark:text-rose-300">
                      {formatCurrencyTHB(r.disbursedTotal, true)}
                    </td>
                    <td
                      className={`px-3 py-3 text-right font-mono-num font-semibold ${
                        r.remainingTotal < 0
                          ? 'text-rose-600 dark:text-rose-300'
                          : 'text-slate-900 dark:text-white'
                      }`}
                    >
                      {formatCurrencyTHB(r.remainingTotal, true)}
                    </td>
                    <td className="px-3 py-3 text-right font-mono-num font-semibold text-slate-800 dark:text-slate-100">
                      {formatPercent(r.disbursementPct)}
                    </td>
                    <td className="px-3 py-3 whitespace-nowrap">
                      <span
                        className={`font-medium ${
                          r.statusTone === 'rose'
                            ? 'text-rose-600 dark:text-rose-300'
                            : r.statusTone === 'emerald'
                              ? 'text-emerald-700 dark:text-emerald-300'
                              : r.statusTone === 'amber'
                                ? 'text-amber-700 dark:text-amber-300'
                                : r.statusTone === 'blue'
                                  ? 'text-blue-700 dark:text-blue-300'
                                  : 'text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        {r.statusLabel}
                      </span>
                    </td>
                  </tr>
                ))}

                {centralCeiling > 0 && (
                  <tr className="bg-slate-50/60 dark:bg-slate-950/40">
                    <td className="px-3 py-2.5 font-medium text-slate-700 dark:text-slate-300">
                      กรอบงบประมาณตั้งต้นส่วนกลาง (ไม่ระบุหน่วยงาน)
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono-num text-slate-500 dark:text-slate-400">
                      -
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono-num text-slate-500 dark:text-slate-400">
                      -
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono-num text-slate-500 dark:text-slate-400">
                      -
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono-num font-medium text-indigo-700 dark:text-indigo-300">
                      {formatCurrencyTHB(centralCeiling, true)}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono-num text-slate-500 dark:text-slate-400">
                      0.00
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono-num text-slate-700 dark:text-slate-200">
                      {formatCurrencyTHB(centralCeiling, true)}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono-num text-slate-500 dark:text-slate-400">
                      -
                    </td>
                    <td className="px-3 py-2.5 text-slate-600 dark:text-slate-300">วงเงินตั้งต้นรวม</td>
                  </tr>
                )}
              </tbody>
              <tfoot>
                <tr className="border-t-2 border-slate-300 bg-slate-100/80 font-bold text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-white">
                  <td className="px-3 py-3">รวมทั้งหมด (ปีงบประมาณ พ.ศ. {fiscalYear})</td>
                  <td className="px-3 py-3 text-right font-mono-num">
                    {overallTotals.totalProjects}
                  </td>
                  <td className="px-3 py-3 text-right font-mono-num text-emerald-700 dark:text-emerald-300">
                    {overallTotals.completedProjects}
                  </td>
                  <td className="px-3 py-3 text-right font-mono-num text-amber-700 dark:text-amber-300">
                    {overallTotals.inProgressProjects + overallTotals.waitingProjects}
                  </td>
                  <td className="px-3 py-3 text-right font-mono-num text-blue-700 dark:text-blue-300">
                    {formatCurrencyTHB(overallTotals.totalAllocatedWithCentral, true)}
                  </td>
                  <td className="px-3 py-3 text-right font-mono-num text-rose-600 dark:text-rose-300">
                    {formatCurrencyTHB(overallTotals.totalDisbursed, true)}
                  </td>
                  <td
                    className={`px-3 py-3 text-right font-mono-num ${
                      overallTotals.totalRemaining < 0
                        ? 'text-rose-600 dark:text-rose-300'
                        : 'text-emerald-700 dark:text-emerald-300'
                    }`}
                  >
                    {formatCurrencyTHB(overallTotals.totalRemaining, true)}
                  </td>
                  <td className="px-3 py-3 text-right font-mono-num">
                    {formatPercent(overallTotals.overallPct)}
                  </td>
                  <td className="px-3 py-3 whitespace-nowrap">
                    {overallTotals.totalRemaining < 0
                      ? 'เกินกรอบงบประมาณ'
                      : overallTotals.overallPct >= 80
                        ? 'บรรลุเป้าหมายเบิกจ่าย'
                        : 'อยู่ระหว่างติดตามผล'}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        ) : detailTab === 'sections' ? (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/80 font-semibold text-slate-700 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-200">
                  <th className="px-3 py-3">หมวดงบ</th>
                  <th className="px-3 py-3">ผลผลิต / แผนงาน</th>
                  <th className="px-3 py-3 text-right whitespace-nowrap">จำนวนโครงการ</th>
                  <th className="px-3 py-3 text-right whitespace-nowrap">ดำเนินการเรียบร้อย</th>
                  <th className="px-3 py-3 text-right whitespace-nowrap">งบประมาณตามแผน (฿)</th>
                  <th className="px-3 py-3 text-right whitespace-nowrap">เบิกจ่าย / แล้วเสร็จ (฿)</th>
                  <th className="px-3 py-3 text-right whitespace-nowrap">ร้อยละเบิกจ่าย</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {sectionOutputBreakdown.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-3 py-8 text-center text-slate-500 dark:text-slate-400">
                      ยังไม่มีข้อมูลหมวดงบและผลผลิตในปีงบประมาณที่เลือก
                    </td>
                  </tr>
                ) : (
                  sectionOutputBreakdown.map((row) => (
                    <tr
                      key={row.key}
                      className="transition-colors hover:bg-slate-50/90 dark:hover:bg-slate-800/40"
                    >
                      <td className="px-3 py-3 font-semibold text-slate-900 dark:text-white">
                        {row.section}
                      </td>
                      <td className="px-3 py-3 text-slate-800 dark:text-slate-200">
                        {row.output}
                      </td>
                      <td className="px-3 py-3 text-right font-mono-num text-slate-700 dark:text-slate-200">
                        {row.count}
                      </td>
                      <td className="px-3 py-3 text-right font-mono-num text-teal-700 dark:text-teal-300">
                        {row.completedCount}
                      </td>
                      <td className="px-3 py-3 text-right font-mono-num text-blue-700 dark:text-blue-300">
                        {formatCurrencyTHB(row.planned, true)}
                      </td>
                      <td className="px-3 py-3 text-right font-mono-num font-semibold text-rose-600 dark:text-rose-300">
                        {formatCurrencyTHB(row.disbursed, true)}
                      </td>
                      <td className="px-3 py-3 text-right font-mono-num font-semibold text-slate-900 dark:text-white">
                        {formatPercent(row.execPct)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        ) : detailTab === 'approval' ? (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/80 font-semibold text-slate-700 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-200">
                  <th className="px-3 py-3">สถานะขออนุมัติโครงการ</th>
                  <th className="px-3 py-3 text-right whitespace-nowrap">จำนวนโครงการ</th>
                  <th className="px-3 py-3 text-right whitespace-nowrap">ดำเนินการเรียบร้อย</th>
                  <th className="px-3 py-3 text-right whitespace-nowrap">งบประมาณตามแผน (฿)</th>
                  <th className="px-3 py-3 text-right whitespace-nowrap">เบิกจ่าย / แล้วเสร็จ (฿)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {approvalBreakdown.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-3 py-8 text-center text-slate-500 dark:text-slate-400">
                      ยังไม่มีข้อมูลสถานะขออนุมัติโครงการในปีงบประมาณที่เลือก
                    </td>
                  </tr>
                ) : (
                  approvalBreakdown.map((row) => (
                    <tr
                      key={row.stage}
                      className="transition-colors hover:bg-slate-50/90 dark:hover:bg-slate-800/40"
                    >
                      <td className="px-3 py-3 font-semibold text-slate-900 dark:text-white">
                        {row.stage}
                      </td>
                      <td className="px-3 py-3 text-right font-mono-num text-slate-700 dark:text-slate-200">
                        {row.count}
                      </td>
                      <td className="px-3 py-3 text-right font-mono-num text-teal-700 dark:text-teal-300">
                        {row.completedCount}
                      </td>
                      <td className="px-3 py-3 text-right font-mono-num text-blue-700 dark:text-blue-300">
                        {formatCurrencyTHB(row.planned, true)}
                      </td>
                      <td className="px-3 py-3 text-right font-mono-num font-semibold text-rose-600 dark:text-rose-300">
                        {formatCurrencyTHB(row.disbursed, true)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/80 font-semibold text-slate-700 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-200">
                  <th className="px-3 py-3">หมวดหมู่ / แผนงาน</th>
                  <th className="px-3 py-3 text-right whitespace-nowrap">จำนวนรายการ</th>
                  <th className="px-3 py-3 text-right whitespace-nowrap">แผนจัดสรร (฿)</th>
                  <th className="px-3 py-3 text-right whitespace-nowrap">เบิกจ่ายจริง (฿)</th>
                  <th className="px-3 py-3 text-right whitespace-nowrap">สัดส่วนการเบิกจ่าย</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {categoryBreakdown.map((cat) => (
                  <tr
                    key={cat.name}
                    className="transition-colors hover:bg-slate-50/90 dark:hover:bg-slate-800/40"
                  >
                    <td className="px-3 py-3 font-medium text-slate-900 dark:text-white">
                      <span className="inline-flex items-center gap-2">
                        <span
                          className="h-2.5 w-2.5 shrink-0 rounded-xs"
                          style={{ backgroundColor: cat.color }}
                        />
                        {cat.name}
                      </span>
                    </td>
                    <td className="px-3 py-3 text-right font-mono-num text-slate-700 dark:text-slate-200">
                      {cat.count}
                    </td>
                    <td className="px-3 py-3 text-right font-mono-num text-blue-700 dark:text-blue-300">
                      {formatCurrencyTHB(cat.planned, true)}
                    </td>
                    <td className="px-3 py-3 text-right font-mono-num font-semibold text-rose-600 dark:text-rose-300">
                      {formatCurrencyTHB(cat.disbursed, true)}
                    </td>
                    <td className="px-3 py-3 text-right font-mono-num font-semibold text-slate-800 dark:text-slate-100">
                      {formatPercent(cat.sharePct)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Band 4: Linked Operational Status (5) + Detailed 7-Stage Executive Tracking & Deep-Dive */}
      <div className="border-b border-slate-200 dark:border-slate-800">
        {/* Connected Top Strip: 5 Status Summary (Left) + 7-Stage Executive Pipeline (Right) */}
        <div className="grid grid-cols-1 divide-y divide-slate-200 border-b border-slate-200 lg:grid-cols-12 lg:divide-y-0 lg:divide-x dark:divide-slate-800 dark:border-slate-800">
          {/* Left: Clickable Operational Status Summary (5 Statuses) */}
          <div className="p-5 lg:col-span-4">
            <div className="flex items-center justify-between gap-2 pb-3.5">
              <div className="flex items-center gap-2">
                <Layers className="h-4 w-4 text-teal-600 dark:text-teal-400" />
                <div>
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                    สรุปสถานะการดำเนินงาน
                  </h3>
                  <p className="no-print text-[11px] text-slate-600 dark:text-slate-300">
                    คลิกเลือกสถานะเพื่อดูรายการเชื่อมโยงกับ 7 ระยะ
                  </p>
                </div>
              </div>
              {trackerStatusFilter !== 'ALL' && (
                <button
                  type="button"
                  onClick={() => setTrackerStatusFilter('ALL')}
                  className="no-print rounded-md border border-slate-300 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  ทั้งหมด
                </button>
              )}
            </div>

            <div className="space-y-2">
              {statusBreakdown.map((item) => {
                const IconComp = item.icon;
                const isActive = trackerStatusFilter === item.status;
                return (
                  <button
                    key={item.status}
                    type="button"
                    onClick={() =>
                      setTrackerStatusFilter((prev) =>
                        prev === item.status ? 'ALL' : item.status
                      )
                    }
                    className={`print-avoid-break block w-full rounded-lg border p-2.5 text-left transition-colors ${
                      isActive
                        ? 'border-teal-600 bg-teal-50/75 ring-1 ring-teal-500/30 dark:border-teal-500 dark:bg-teal-950/40'
                        : 'border-slate-200/80 bg-slate-50/50 hover:bg-slate-100/80 dark:border-slate-800 dark:bg-slate-950/40 dark:hover:bg-slate-800/60'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span
                        className={`inline-flex items-center gap-1.5 font-semibold ${item.textClass}`}
                      >
                        <IconComp className="h-3.5 w-3.5 shrink-0" />
                        {item.status}
                      </span>
                      <span className="inline-flex items-center gap-1 font-mono-num text-slate-700 dark:text-slate-200">
                        <strong>{item.count}</strong> ({formatPercent(item.sharePct)})
                        <ChevronRight className="no-print h-3.5 w-3.5 text-slate-400" />
                      </span>
                    </div>
                    <div className="print-bar-track mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-200/80 dark:bg-slate-800">
                      <div
                        className={`print-bar-fill h-full rounded-full transition-all duration-300 ${item.barClass}`}
                        style={{ width: `${item.count > 0 ? Math.max(3, item.sharePct) : 0}%` }}
                      />
                    </div>
                    <div className="mt-1 flex items-center justify-between font-mono-num text-[11px] text-slate-600 dark:text-slate-300">
                      <span>งบประมาณ ฿{formatCompactTHB(item.amount)}</span>
                      <span className="no-print text-[10px] text-teal-700 dark:text-teal-300">
                        {isActive ? 'กำลังกรองสถานะนี้' : 'คลิกดูรายการ'}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Right: Detailed 7-Stage Executive Tracking Pipeline */}
          <div className="p-5 lg:col-span-8">
            <div className="flex flex-col gap-3 pb-4 xl:flex-row xl:items-center xl:justify-between">
              <div className="flex items-start gap-2.5">
                <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-blue-200 bg-blue-50 text-blue-700 dark:border-blue-900/60 dark:bg-blue-950/50 dark:text-blue-300">
                  <Activity className="h-4 w-4" />
                </div>
                <div>
                  <h3 className="text-sm font-semibold text-slate-900 sm:text-base dark:text-white">
                    สถานะการติดตามโครงการอย่างละเอียดสำหรับผู้บริหาร (7 ระยะ · ความคืบหน้า &amp; ความเร่งด่วน)
                  </h3>
                  <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300">
                    {trackerStatusFilter !== 'ALL'
                      ? `เชื่อมโยงเฉพาะสถานะ "${trackerStatusFilter}" (${riskCounts.total} รายการ) · `
                      : ''}
                    คลิกแต่ละช่องเพื่อเจาะดูรายละเอียดเชิงลึกรายโครงการและอัปเดตสถานะได้ทันที
                  </p>
                </div>
              </div>

              <div className="no-print flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setTrackerRiskFilter('ALL')}
                  className={`min-h-[32px] rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors ${
                    trackerRiskFilter === 'ALL'
                      ? 'border-slate-900 bg-slate-900 text-white dark:border-white dark:bg-white dark:text-slate-900'
                      : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                  }`}
                >
                  ทั้งหมด ({riskCounts.total})
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setTrackerRiskFilter((v) =>
                      v === 'เร่งด่วน/ล่าช้า' ? 'ALL' : 'เร่งด่วน/ล่าช้า'
                    )
                  }
                  className={`min-h-[32px] rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors ${
                    trackerRiskFilter === 'เร่งด่วน/ล่าช้า'
                      ? 'border-rose-600 bg-rose-600 text-white'
                      : 'border-rose-200 bg-rose-50/70 text-rose-700 hover:bg-rose-100 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300'
                  }`}
                >
                  เร่งด่วน/ล่าช้า ({riskCounts.counts['เร่งด่วน/ล่าช้า']})
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setTrackerRiskFilter((v) => (v === 'เฝ้าระวัง' ? 'ALL' : 'เฝ้าระวัง'))
                  }
                  className={`min-h-[32px] rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors ${
                    trackerRiskFilter === 'เฝ้าระวัง'
                      ? 'border-amber-600 bg-amber-600 text-white'
                      : 'border-amber-200 bg-amber-50/70 text-amber-800 hover:bg-amber-100 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-300'
                  }`}
                >
                  เฝ้าระวัง ({riskCounts.counts['เฝ้าระวัง']})
                </button>
                <button
                  type="button"
                  onClick={() => setTrackerRiskFilter((v) => (v === 'ปกติ' ? 'ALL' : 'ปกติ'))}
                  className={`min-h-[32px] rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors ${
                    trackerRiskFilter === 'ปกติ'
                      ? 'border-emerald-600 bg-emerald-600 text-white'
                      : 'border-emerald-200 bg-emerald-50/70 text-emerald-800 hover:bg-emerald-100 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300'
                  }`}
                >
                  ปกติ ({riskCounts.counts['ปกติ']})
                </button>
              </div>
            </div>

            {/* 7-Stage Pipeline Grid */}
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 xl:grid-cols-7">
              {stagePipeline.map((item) => {
                const active = trackerStageFilter === item.stage;
                const barClass =
                  item.tone === 'teal'
                    ? 'bg-teal-500'
                    : item.tone === 'cyan'
                      ? 'bg-cyan-500'
                      : item.tone === 'indigo'
                        ? 'bg-indigo-500'
                        : item.tone === 'amber'
                          ? 'bg-amber-500'
                          : item.tone === 'blue'
                            ? 'bg-blue-500'
                            : item.tone === 'rose'
                              ? 'bg-rose-500'
                              : 'bg-slate-400';

                return (
                  <button
                    key={item.stage}
                    type="button"
                    onClick={() => {
                      setTrackerStageFilter((prev) => (prev === item.stage ? 'ALL' : item.stage));
                      document
                        .getElementById('executive-tracker-table')
                        ?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
                    }}
                    className={`print-avoid-break flex flex-col justify-between rounded-xl border p-3 text-left transition-colors ${
                      active
                        ? 'border-blue-600 bg-blue-50/80 ring-1 ring-blue-500/30 dark:border-blue-500 dark:bg-blue-950/50'
                        : 'border-slate-200 bg-slate-50/60 hover:bg-slate-100/80 dark:border-slate-800 dark:bg-slate-950/40 dark:hover:bg-slate-800/60'
                    }`}
                  >
                    <div className="text-[11px] font-semibold leading-snug text-slate-800 dark:text-slate-100">
                      {item.shortLabel}
                    </div>
                    <div className="mt-2 flex items-baseline justify-between gap-1 font-mono-num">
                      <span className="text-lg font-bold text-slate-900 dark:text-white">
                        {item.count}
                      </span>
                      <span className="text-[11px] text-slate-600 dark:text-slate-300">
                        {formatPercent(item.sharePct)}
                      </span>
                    </div>
                    <div className="print-bar-track mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                      <div
                        className={`print-bar-fill h-full rounded-full ${barClass}`}
                        style={{ width: `${item.count > 0 ? Math.max(8, item.sharePct) : 0}%` }}
                      />
                    </div>
                    <div className="mt-1.5 flex items-center justify-between gap-1 font-mono-num text-[10px] text-slate-600 dark:text-slate-300">
                      <span className="truncate">฿{formatCompactTHB(item.planned)}</span>
                      <span className="no-print shrink-0 text-blue-700 dark:text-blue-300">
                        {active ? 'เลือกอยู่' : 'เจาะดู'}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Linked Deep-Dive Project Table */}
        <div id="executive-tracker-table" className="p-5">
          {/* Search & Active Filter Reset Bar */}
          <div className="no-print flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
            <div className="relative w-full sm:max-w-xs">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500 dark:text-slate-300" />
              <input
                type="text"
                value={trackerSearch}
                onChange={(e) => setTrackerSearch(e.target.value)}
                placeholder="ค้นหารายโครงการ, หน่วยงาน, ประเด็นสำคัญ..."
                className="min-h-[36px] w-full rounded-lg border border-slate-300 bg-white pl-8 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:placeholder:text-slate-400"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
              <span>
                แสดง{' '}
                <strong className="font-mono-num text-slate-900 dark:text-white">
                  {trackedProjects.length}
                </strong>{' '}
                โครงการ
              </span>
              {trackerStatusFilter !== 'ALL' && (
                <button
                  type="button"
                  onClick={() => setTrackerStatusFilter('ALL')}
                  className="inline-flex items-center gap-1 rounded-md border border-teal-200 bg-teal-50 px-2 py-1 text-[11px] font-medium text-teal-800 hover:bg-teal-100 dark:border-teal-800 dark:bg-teal-950/50 dark:text-teal-300"
                >
                  สถานะ: {trackerStatusFilter}
                  <X className="h-3 w-3" />
                </button>
              )}
              {trackerStageFilter !== 'ALL' && (
                <button
                  type="button"
                  onClick={() => setTrackerStageFilter('ALL')}
                  className="inline-flex items-center gap-1 rounded-md border border-blue-200 bg-blue-50 px-2 py-1 text-[11px] font-medium text-blue-800 hover:bg-blue-100 dark:border-blue-800 dark:bg-blue-950/50 dark:text-blue-300"
                >
                  ระยะ: {trackerStageFilter}
                  <X className="h-3 w-3" />
                </button>
              )}
              {(trackerStatusFilter !== 'ALL' ||
                trackerStageFilter !== 'ALL' ||
                trackerRiskFilter !== 'ALL' ||
                trackerSearch) && (
                <button
                  type="button"
                  onClick={() => {
                    setTrackerStatusFilter('ALL');
                    setTrackerStageFilter('ALL');
                    setTrackerRiskFilter('ALL');
                    setTrackerSearch('');
                  }}
                  className="rounded-md border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  ล้างตัวกรองทั้งหมด
                </button>
              )}
              {onConfirmInlineEdit && (
                <button
                  type="button"
                  onClick={() => {
                    setInlineSheetMode((v) => !v);
                    setInlineDrafts({});
                  }}
                  className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                    inlineSheetMode
                      ? 'border-emerald-600 bg-emerald-600 text-white hover:bg-emerald-700'
                      : 'border-emerald-300 bg-emerald-50/80 text-emerald-800 hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300'
                  }`}
                >
                  <FileSpreadsheet className="h-3.5 w-3.5" />
                  {inlineSheetMode
                    ? `ปิดโหมดแก้ไขตาราง (${activeTabLabel})`
                    : `แก้ไขบนตาราง (${activeTabLabel})`}
                </button>
              )}
              {onOpenTrackingView && (
                <button
                  type="button"
                  onClick={onOpenTrackingView}
                  className="inline-flex items-center gap-1 rounded-md border border-blue-200 bg-blue-50/80 px-2.5 py-1 text-[11px] font-medium text-blue-700 hover:bg-blue-100 dark:border-blue-900 dark:bg-blue-950/50 dark:text-blue-300"
                >
                  ดูแบบแยกหมวดหมู่เต็มจอ
                  <ArrowRight className="h-3 w-3" />
                </button>
              )}
            </div>
          </div>

          {inlineSheetMode && (
            <div className="no-print mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-200 bg-emerald-50/70 px-3.5 py-2 text-xs text-emerald-900 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-200">
              <span>
                <strong>โหมดแก้ไขตาราง {activeTabLabel} โดยตรง:</strong>{' '}
                แก้ไขชื่อโครงการ กลุ่มงาน วันที่รับเรื่อง สถานะปัจจุบัน ประเด็นสำคัญ ขั้นตอนต่อไป และงบประมาณในแถวที่ต้องการ แล้วกด{' '}
                <strong>&ldquo;ยืนยันอัปเดต&rdquo;</strong> เพื่อบันทึกและส่งข้อมูลกลับ Google Sheet ทันที
              </span>
            </div>
          )}

          {/* Detailed Project Tracker Table */}
          <div className="mt-3 overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/80 font-semibold text-slate-700 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-200">
                  <th className="px-3 py-3 whitespace-nowrap">ที่ / ไตรมาส</th>
                  <th className="px-3 py-3">โครงการ / หน่วยงาน / รายละเอียดเชิงลึก</th>
                  <th className="px-3 py-3 min-w-[220px]">ขั้นตอนติดตาม/ความก้าวหน้า</th>
                  <th className="px-3 py-3 min-w-[165px]">ความเร่งด่วน &amp; สถานะปัจจุบัน</th>
                  <th className="px-3 py-3 text-right whitespace-nowrap">งบแผน / เบิกจ่าย (฿)</th>
                  <th className="px-3 py-3 min-w-[220px]">ข้อสั่งการผู้บริหาร / เชิงลึก</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {trackedProjects.length === 0 ? (
                  <tr>
                    <td
                      colSpan={6}
                      className="px-3 py-8 text-center text-slate-500 dark:text-slate-400"
                    >
                      ไม่พบโครงการที่ตรงกับเงื่อนไขการติดตามในมุมมองนี้
                    </td>
                  </tr>
                ) : (
                  trackedProjects.map(({ record: rec, tracking }) => {
                    const noteVal =
                      noteDrafts[rec.id] !== undefined
                        ? noteDrafts[rec.id]
                        : rec.executiveNote || '';
                    const draft = inlineDrafts[rec.id];
                    const hasInlineChanges = Boolean(draft && Object.keys(draft).length > 0);
                    const isSavingRow = savingInlineId === rec.id;

                    return (
                      <tr
                        key={rec.id}
                        className={`transition-colors ${
                          hasInlineChanges
                            ? 'bg-emerald-50/40 dark:bg-emerald-950/20'
                            : 'hover:bg-slate-50/90 dark:hover:bg-slate-800/40'
                        }`}
                      >
                        <td className="px-3 py-3 align-top whitespace-nowrap font-mono-num">
                          <div className="font-semibold text-slate-900 dark:text-white">
                            {rec.itemNo || '-'}
                          </div>
                          <div className="mt-0.5 text-[11px] text-slate-600 dark:text-slate-300">
                            {rec.targetQuarter ? `Q${rec.targetQuarter}` : formatThaiDate(rec.actionDate)}
                          </div>
                          {inlineSheetMode ? (
                            <input
                              type="text"
                              aria-label={`วันที่รับเรื่อง ${rec.title}`}
                              value={
                                draft?.receivedDate !== undefined
                                  ? draft.receivedDate
                                  : rec.receivedDate || ''
                              }
                              onChange={(e) =>
                                updateInlineDraft(rec.id, { receivedDate: e.target.value })
                              }
                              placeholder="รับเรื่อง (เช่น 19.10.69)"
                              className="mt-1 w-[108px] rounded border border-slate-300 bg-white px-1.5 py-1 text-[11px] text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                            />
                          ) : (
                            rec.receivedDate && (
                              <div className="mt-0.5 text-[10px] text-slate-500 dark:text-slate-400">
                                รับเรื่อง {rec.receivedDate}
                              </div>
                            )
                          )}
                        </td>

                        <td className="px-3 py-3 align-top max-w-[330px]">
                          {inlineSheetMode ? (
                            <div className="space-y-1.5">
                              <select
                                aria-label={`กลุ่มงาน ${rec.title}`}
                                value={draft?.unitId || rec.unitId}
                                onChange={(e) =>
                                  updateInlineDraft(rec.id, { unitId: e.target.value })
                                }
                                className="w-full rounded border border-slate-300 bg-white px-2 py-1 text-[11px] font-medium text-blue-700 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-blue-300"
                              >
                                {units.map((u) => (
                                  <option key={u.id} value={u.id}>
                                    {u.name}
                                  </option>
                                ))}
                              </select>
                              <input
                                type="text"
                                aria-label={`ชื่อโครงการ ${rec.title}`}
                                value={draft?.title !== undefined ? draft.title : rec.title}
                                onChange={(e) =>
                                  updateInlineDraft(rec.id, { title: e.target.value })
                                }
                                className="w-full rounded border border-slate-300 bg-white px-2 py-1 text-xs font-semibold text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                              />
                              <input
                                type="text"
                                aria-label={`ประเด็นสำคัญ ${rec.title}`}
                                value={
                                  draft?.keyIssue !== undefined
                                    ? draft.keyIssue
                                    : rec.keyIssue || ''
                                }
                                onChange={(e) =>
                                  updateInlineDraft(rec.id, { keyIssue: e.target.value })
                                }
                                placeholder="ประเด็นสำคัญ..."
                                className="w-full rounded border border-amber-200 bg-amber-50/40 px-2 py-1 text-[11px] text-amber-900 placeholder:text-slate-400 focus:border-amber-500 focus:outline-none dark:border-amber-900/60 dark:bg-slate-800 dark:text-amber-200"
                              />
                              <input
                                type="text"
                                aria-label={`ขั้นตอนต่อไป ${rec.title}`}
                                value={
                                  draft?.nextStep !== undefined
                                    ? draft.nextStep
                                    : rec.nextStep || ''
                                }
                                onChange={(e) =>
                                  updateInlineDraft(rec.id, { nextStep: e.target.value })
                                }
                                placeholder="ขั้นตอนต่อไป..."
                                className="w-full rounded border border-indigo-200 bg-indigo-50/40 px-2 py-1 text-[11px] text-indigo-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none dark:border-indigo-900/60 dark:bg-slate-800 dark:text-indigo-200"
                              />
                            </div>
                          ) : (
                            <>
                              <div className="text-[11px] font-medium text-blue-700 dark:text-blue-300">
                                {rec.unitName}
                              </div>
                              {rec.parentTitle && (
                                <div className="mt-0.5 text-[11px] text-indigo-700 dark:text-indigo-300">
                                  {rec.parentTitle}
                                </div>
                              )}
                              <button
                                type="button"
                                onClick={() => setSelectedProjectId(rec.id)}
                                className="mt-0.5 text-left font-semibold text-slate-900 leading-snug hover:text-blue-700 hover:underline dark:text-white dark:hover:text-blue-300"
                              >
                                {rec.title}
                              </button>
                              {(rec.venue || rec.targetGroup) && (
                                <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] text-slate-600 dark:text-slate-300">
                                  {rec.venue && (
                                    <span className="inline-flex items-center gap-1">
                                      <MapPin className="h-3 w-3 shrink-0" />
                                      {rec.venue}
                                    </span>
                                  )}
                                  {rec.targetGroup && (
                                    <span className="inline-flex items-center gap-1">
                                      <Users className="h-3 w-3 shrink-0" />
                                      {rec.targetGroup}
                                    </span>
                                  )}
                                </div>
                              )}
                              {rec.keyIssue && (
                                <div className="mt-1 text-[11px] text-amber-700 dark:text-amber-300">
                                  ประเด็นสำคัญ: {rec.keyIssue}
                                </div>
                              )}
                              {rec.nextStep && (
                                <div className="mt-0.5 text-[11px] text-indigo-700 dark:text-indigo-300">
                                  ขั้นตอนต่อไป: {rec.nextStep}
                                </div>
                              )}
                              {!rec.nextStep && rec.outcomeSummary && (
                                <div className="mt-1 text-[11px] text-teal-700 dark:text-teal-300">
                                  ผล: {rec.outcomeSummary}
                                </div>
                              )}
                            </>
                          )}
                        </td>

                        <td className="px-3 py-3 align-top">
                          {onUpdateProjectTracking ? (
                            <>
                              <select
                                aria-label={`ขั้นตอนติดตาม/ความก้าวหน้า ${rec.title}`}
                                value={tracking.stage}
                                onChange={(e) => {
                                  const nextStage = e.target.value as ProjectTrackingStage;
                                  const meta = PROJECT_TRACKING_STAGES.find(
                                    (s) => s.stage === nextStage
                                  );
                                  onUpdateProjectTracking(rec.id, {
                                    trackingStage: nextStage,
                                    progressPct: meta?.defaultPct ?? tracking.progressPct,
                                  });
                                }}
                                className="no-print min-h-[32px] w-full rounded-md border border-slate-300 bg-white px-2 text-[11px] font-medium text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                              >
                                {PROJECT_TRACKING_STAGES.map((s) => (
                                  <option key={s.stage} value={s.stage}>
                                    {s.shortLabel}
                                  </option>
                                ))}
                              </select>
                              <div className="print-only text-[11px] font-semibold">
                                {PROJECT_TRACKING_STAGES.find((s) => s.stage === tracking.stage)
                                  ?.shortLabel || tracking.stage}
                              </div>
                            </>
                          ) : (
                            <div className="font-medium text-slate-900 dark:text-white">
                              {PROJECT_TRACKING_STAGES.find((s) => s.stage === tracking.stage)
                                ?.shortLabel || tracking.stage}
                            </div>
                          )}
                        </td>

                        <td className="px-3 py-3 align-top">
                          {onUpdateProjectTracking ? (
                            <>
                              <select
                                aria-label={`ระดับความเร่งด่วน ${rec.title}`}
                                value={tracking.riskLevel}
                                onChange={(e) =>
                                  onUpdateProjectTracking(rec.id, {
                                    riskLevel: e.target.value as ProjectRiskLevel,
                                  })
                                }
                                className={`no-print min-h-[32px] w-full rounded-md border px-2 text-[11px] font-semibold focus:outline-none ${
                                  tracking.riskLevel === 'เร่งด่วน/ล่าช้า'
                                    ? 'border-rose-300 bg-rose-50 text-rose-700 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-300'
                                    : tracking.riskLevel === 'เฝ้าระวัง'
                                      ? 'border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-300'
                                      : 'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300'
                                }`}
                              >
                                {PROJECT_RISK_LEVELS.map((lvl) => (
                                  <option key={lvl} value={lvl}>
                                    {lvl}
                                  </option>
                                ))}
                              </select>
                              <div className="print-only text-[11px] font-bold">
                                ระดับ: {tracking.riskLevel}
                              </div>
                            </>
                          ) : (
                            <span className="font-semibold">{tracking.riskLevel}</span>
                          )}
                          {inlineSheetMode ? (
                            <input
                              type="text"
                              aria-label={`สถานะปัจจุบัน ${rec.title}`}
                              value={
                                draft?.approvalStatus !== undefined
                                  ? draft.approvalStatus
                                  : rec.approvalStatus || ''
                              }
                              onChange={(e) =>
                                updateInlineDraft(rec.id, { approvalStatus: e.target.value })
                              }
                              placeholder="สถานะปัจจุบัน (เช่น ตรวจสอบภายใน)"
                              className="mt-1.5 w-full rounded border border-slate-300 bg-white px-2 py-1 text-[11px] font-medium text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                            />
                          ) : (
                            <>
                              <div className="mt-1.5 text-[11px] font-medium text-slate-800 dark:text-slate-100">
                                สถานะ: {rec.approvalStatus || '-'}
                              </div>
                              {(rec.receivedDate || rec.sentFromPlanDate || rec.scheduleText) && (
                                <div className="mt-0.5 text-[10px] text-slate-600 dark:text-slate-300">
                                  {rec.receivedDate
                                    ? `รับเรื่อง ${rec.receivedDate}`
                                    : rec.sentFromPlanDate
                                      ? `ออก กง.ปสผ. ${rec.sentFromPlanDate}`
                                      : ''}
                                  {!rec.receivedDate && rec.sentFromPlanDate && rec.scheduleText
                                    ? ' · '
                                    : ''}
                                  {!rec.receivedDate && rec.scheduleText ? rec.scheduleText : ''}
                                </div>
                              )}
                            </>
                          )}
                        </td>

                        <td className="px-3 py-3 align-top text-right whitespace-nowrap font-mono-num">
                          {inlineSheetMode ? (
                            <div className="space-y-1 text-right">
                              <input
                                type="number"
                                min="0"
                                step="0.01"
                                aria-label={`งบประมาณรวม ${rec.title}`}
                                value={
                                  draft?.plannedInput !== undefined
                                    ? draft.plannedInput
                                    : String(rec.plannedAmount ?? 0)
                                }
                                onChange={(e) =>
                                  updateInlineDraft(rec.id, { plannedInput: e.target.value })
                                }
                                className="w-[115px] rounded border border-blue-300 bg-white px-2 py-1 text-right font-mono-num text-[11px] font-semibold text-blue-700 focus:border-blue-600 focus:outline-none dark:border-blue-800 dark:bg-slate-800 dark:text-blue-300"
                              />
                              <input
                                type="number"
                                min="0"
                                step="0.01"
                                aria-label={`เบิกจ่าย ${rec.title}`}
                                value={
                                  draft?.disbursedInput !== undefined
                                    ? draft.disbursedInput
                                    : String(rec.disbursedAmount ?? 0)
                                }
                                onChange={(e) =>
                                  updateInlineDraft(rec.id, { disbursedInput: e.target.value })
                                }
                                className="w-[115px] rounded border border-rose-200 bg-white px-2 py-1 text-right font-mono-num text-[11px] text-rose-600 focus:border-rose-500 focus:outline-none dark:border-rose-900 dark:bg-slate-800 dark:text-rose-300"
                              />
                            </div>
                          ) : (
                            <>
                              <div className="font-semibold text-blue-700 dark:text-blue-300">
                                {formatCurrencyTHB(rec.plannedAmount || rec.disbursedAmount, true)}
                              </div>
                              <div className="mt-0.5 text-[11px] text-rose-600 dark:text-rose-300">
                                เบิก {formatCurrencyTHB(rec.disbursedAmount, true)}
                              </div>
                            </>
                          )}
                        </td>

                        <td className="px-3 py-3 align-top">
                          <div className="flex items-start gap-1.5">
                            {onUpdateProjectTracking ? (
                              <>
                                <input
                                  type="text"
                                  value={noteVal}
                                  onChange={(e) =>
                                    setNoteDrafts((prev) => ({
                                      ...prev,
                                      [rec.id]: e.target.value,
                                    }))
                                  }
                                  onBlur={() => {
                                    if (noteVal !== (rec.executiveNote || '')) {
                                      onUpdateProjectTracking(rec.id, {
                                        executiveNote: noteVal.trim(),
                                      });
                                    }
                                  }}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter') {
                                      e.currentTarget.blur();
                                    }
                                  }}
                                  placeholder="บันทึกข้อสั่งการผู้บริหาร..."
                                  className="no-print min-h-[32px] flex-1 rounded-md border border-slate-300 bg-white px-2 text-[11px] text-slate-900 placeholder:text-slate-400 focus:border-indigo-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:placeholder:text-slate-400"
                                />
                                <div className="print-only flex-1 whitespace-normal text-[11px] leading-snug">
                                  {noteVal || '-'}
                                </div>
                              </>
                            ) : (
                              <span className="flex-1 text-[11px] text-slate-700 dark:text-slate-200">
                                {rec.executiveNote || '-'}
                              </span>
                            )}
                            {onEditRecord && (
                              <button
                                type="button"
                                onClick={() => onEditRecord(rec)}
                                title="แก้ไขข้อมูลโครงการ"
                                className="no-print inline-flex min-h-[32px] shrink-0 items-center gap-1 rounded-md border border-blue-200 bg-blue-50/70 px-2 text-[11px] font-medium text-blue-700 transition-colors hover:bg-blue-100 dark:border-blue-800 dark:bg-blue-950/50 dark:text-blue-300 dark:hover:bg-blue-900/60"
                              >
                                <PencilLine className="h-3.5 w-3.5" />
                                แก้ไข
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => setSelectedProjectId(rec.id)}
                              title="ดูรายละเอียดเชิงลึก"
                              className="no-print inline-flex min-h-[32px] shrink-0 items-center gap-1 rounded-md border border-slate-300 bg-white px-2 text-[11px] font-medium text-slate-700 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                            >
                              <Eye className="h-3.5 w-3.5" />
                              เชิงลึก
                            </button>
                          </div>

                          {inlineSheetMode && hasInlineChanges && (
                            <div className="no-print mt-2 flex flex-wrap items-center justify-end gap-1.5">
                              <button
                                type="button"
                                disabled={isSavingRow}
                                onClick={() =>
                                  setInlineDrafts((prev) => {
                                    const next = { ...prev };
                                    delete next[rec.id];
                                    return next;
                                  })
                                }
                                className="rounded border border-slate-300 bg-white px-2 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                              >
                                ยกเลิก
                              </button>
                              <button
                                type="button"
                                disabled={isSavingRow}
                                onClick={() => handleCommitInlineRow(rec)}
                                className="inline-flex items-center gap-1 rounded bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                              >
                                <Save className="h-3 w-3" />
                                {isSavingRow
                                  ? 'กำลังอัปเดต...'
                                  : `ยืนยันอัปเดต ${activeTabLabel}`}
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Band 5: Executive Insights & High-Priority Projects Watchlist */}
      <div className="grid grid-cols-1 divide-y divide-slate-200 lg:grid-cols-12 lg:divide-y-0 lg:divide-x dark:divide-slate-800">
        {/* Left: Executive Findings */}
        <div className="p-5 lg:col-span-5">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
            สรุปประเด็นสำคัญสำหรับผู้บริหาร
          </h3>
          {yearRecords.length === 0 && overallTotals.totalAllocatedWithCentral <= 0 ? (
            <p className="mt-2.5 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
              ยังไม่มีข้อมูลแผนงานหรือรายการเบิกจ่ายในปีงบประมาณ พ.ศ. {fiscalYear} ระบบจะประมวลผลข้อสังเกตและตัวชี้วัดผู้บริหารให้อัตโนมัติทันทีเมื่อมีการบันทึกข้อมูลหรืออ่านข้อมูลจาก Google Sheets
            </p>
          ) : (
            <ul className="mt-3 space-y-2.5 text-xs leading-relaxed text-slate-700 dark:text-slate-200">
              <li className="flex items-start gap-2">
                <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-blue-600 dark:text-blue-400" />
                <span>
                  ภาพรวมปี พ.ศ. {fiscalYear} มีวงเงินรวมทั้งสิ้น{' '}
                  <strong className="font-mono-num text-slate-900 dark:text-white">
                    ฿{formatCurrencyTHB(overallTotals.totalAllocatedWithCentral, true)}
                  </strong>{' '}
                  เบิกจ่ายจริงแล้ว{' '}
                  <strong className="font-mono-num text-rose-600 dark:text-rose-300">
                    ฿{formatCurrencyTHB(overallTotals.totalDisbursed, true)}
                  </strong>{' '}
                  ({formatPercent(overallTotals.overallPct)})
                </span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-teal-600 dark:text-teal-400" />
                <span>
                  โครงการ/รายการที่ดำเนินการเรียบร้อยแล้วหรือเบิกจ่ายแล้วมีจำนวน{' '}
                  <strong className="font-mono-num">
                    {overallTotals.completedProjects} รายการ
                  </strong>{' '}
                  และมีรายการที่อยู่ระหว่างดำเนินการ/รอดำเนินการ{' '}
                  <strong className="font-mono-num">
                    {overallTotals.inProgressProjects + overallTotals.waitingProjects} รายการ
                  </strong>
                </span>
              </li>
              {overBudgetUnits.length > 0 ? (
                <li className="flex items-start gap-2 text-rose-700 dark:text-rose-300">
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <span>
                    แจ้งเตือน: พบ {overBudgetUnits.length} หน่วยงานที่มียอดเบิกจ่ายเกินวงเงินจัดสรร (
                    {overBudgetUnits.map((u) => u.unitName).join(', ')})
                  </span>
                </li>
              ) : (
                <li className="flex items-start gap-2 text-emerald-700 dark:text-emerald-300">
                  <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <span>ทุกหน่วยงานยังคงควบคุมการเบิกจ่ายอยู่ภายในกรอบงบประมาณที่ได้รับจัดสรร</span>
                </li>
              )}
            </ul>
          )}
        </div>

        {/* Right: Top Pending / In-Progress Projects */}
        <div className="p-5 lg:col-span-7">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
            โครงการที่มีงบประมาณสูงสุดที่อยู่ระหว่างดำเนินการ / รอติดตาม (Top 5)
          </h3>

          {priorityProjects.length === 0 ? (
            <p className="mt-2.5 text-xs text-slate-600 dark:text-slate-300">
              ไม่มีรายการค้างดำเนินการหรือรอดำเนินการในช่วงเวลาที่เลือก
            </p>
          ) : (
            <div className="mt-3 divide-y divide-slate-100 dark:divide-slate-800">
              {priorityProjects.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSelectedProjectId(item.id)}
                  className="flex w-full flex-wrap items-center justify-between gap-2 rounded-md px-2 py-2.5 text-left text-xs transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/60"
                >
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-semibold text-slate-900 dark:text-white">
                      {item.itemNo ? `${item.itemNo} ` : ''}
                      {item.title}
                    </div>
                    <div className="mt-0.5 text-[11px] text-slate-600 dark:text-slate-300">
                      {item.unitName} ·{' '}
                      {item.targetQuarter
                        ? `ไตรมาส ${item.targetQuarter}`
                        : formatThaiDate(item.actionDate)}
                      {item.approvalStatus ? ` · ${item.approvalStatus}` : ''}
                      {item.venue ? ` · ${item.venue}` : ''} ·{' '}
                      <span
                        className={
                          item.status === 'อยู่ระหว่างดำเนินการ'
                            ? 'font-medium text-amber-700 dark:text-amber-300'
                            : 'font-medium text-blue-700 dark:text-blue-300'
                        }
                      >
                        {item.status}
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-right font-mono-num font-bold text-slate-900 dark:text-white">
                      ฿{formatCurrencyTHB(item.amount, true)}
                    </span>
                    <ChevronRight className="no-print h-3.5 w-3.5 text-slate-400" />
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Deep-Dive Project Detail Modal */}
      {selectedProjectRecord && (
        <div
          className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="deep-dive-project-title"
          onClick={() => setSelectedProjectId(null)}
        >
          <div
            className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-xl dark:border-slate-700 dark:bg-slate-900"
            onClick={(e) => e.stopPropagation()}
          >
            {(() => {
              const rec = selectedProjectRecord;
              const tracking = resolveTrackingDetails(rec);
              const stageMeta = PROJECT_TRACKING_STAGES.find((s) => s.stage === tracking.stage);
              const remaining = Math.max(0, (rec.plannedAmount || 0) - (rec.disbursedAmount || 0));
              const noteVal =
                noteDrafts[rec.id] !== undefined ? noteDrafts[rec.id] : rec.executiveNote || '';

              return (
                <>
                  <div className="flex items-start justify-between gap-3 border-b border-slate-200 px-5 py-4 dark:border-slate-800">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-blue-700 dark:text-blue-300">
                        <span>{rec.unitName}</span>
                        {rec.itemNo && (
                          <span className="font-mono-num text-slate-600 dark:text-slate-300">
                            · ที่ {rec.itemNo}
                          </span>
                        )}
                        {rec.targetQuarter && (
                          <span className="font-mono-num text-slate-600 dark:text-slate-300">
                            · ไตรมาส {rec.targetQuarter}
                          </span>
                        )}
                      </div>
                      <h4
                        id="deep-dive-project-title"
                        className="mt-1 text-base font-bold text-slate-900 leading-snug dark:text-white"
                      >
                        {rec.title}
                      </h4>
                      {rec.parentTitle && (
                        <p className="mt-0.5 text-xs text-indigo-700 dark:text-indigo-300">
                          {rec.parentTitle}
                        </p>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => setSelectedProjectId(null)}
                      aria-label="ปิดรายละเอียดเชิงลึก"
                      className="rounded-lg border border-slate-200 p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>

                  <div className="space-y-4 p-5 text-xs">
                    {/* Financial Summary Strip */}
                    <div className="grid grid-cols-3 gap-3 rounded-lg border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-950/50">
                      <div>
                        <div className="text-[11px] text-slate-600 dark:text-slate-300">งบประมาณแผน</div>
                        <div className="mt-1 font-mono-num text-sm font-bold text-blue-700 dark:text-blue-300">
                          ฿{formatCurrencyTHB(rec.plannedAmount, true)}
                        </div>
                      </div>
                      <div>
                        <div className="text-[11px] text-slate-600 dark:text-slate-300">เบิกจ่าย</div>
                        <div className="mt-1 font-mono-num text-sm font-bold text-rose-600 dark:text-rose-300">
                          ฿{formatCurrencyTHB(rec.disbursedAmount, true)}
                        </div>
                      </div>
                      <div>
                        <div className="text-[11px] text-slate-600 dark:text-slate-300">คงเหลือ</div>
                        <div className="mt-1 font-mono-num text-sm font-bold text-emerald-700 dark:text-emerald-300">
                          ฿{formatCurrencyTHB(remaining, true)}
                        </div>
                      </div>
                    </div>

                    {/* Structured S01 & Operational Metadata */}
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div className="rounded-lg border border-slate-200 p-3 dark:border-slate-800">
                        <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                          สถานะการดำเนินงาน
                        </div>
                        <div className="mt-1 font-semibold text-slate-900 dark:text-white">
                          {rec.status}
                        </div>
                      </div>
                      <div className="rounded-lg border border-slate-200 p-3 dark:border-slate-800">
                        <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                          สถานะปัจจุบัน (ขออนุมัติ)
                        </div>
                        <div className="mt-1 font-semibold text-slate-900 dark:text-white">
                          {rec.approvalStatus || '-'}
                        </div>
                      </div>
                      <div className="rounded-lg border border-slate-200 p-3 dark:border-slate-800">
                        <div className="flex items-center gap-1.5 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                          <Calendar className="h-3.5 w-3.5" />
                          วันที่รับเรื่อง / กำหนดการ
                        </div>
                        <div className="mt-1 font-medium text-slate-900 dark:text-white">
                          {rec.receivedDate || rec.scheduleText || formatThaiDate(rec.actionDate)}
                        </div>
                      </div>
                      <div className="rounded-lg border border-slate-200 p-3 dark:border-slate-800">
                        <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                          หมวดงบ / ผลผลิต
                        </div>
                        <div className="mt-1 font-medium text-slate-900 dark:text-white">
                          {rec.budgetSection || rec.category}
                          {rec.outputName ? ` · ${rec.outputName}` : ''}
                        </div>
                      </div>
                    </div>

                    {(rec.keyIssue || rec.nextStep || rec.outcomeSummary) && (
                      <div className="space-y-2.5 rounded-lg border border-slate-200 bg-slate-50/50 p-3.5 dark:border-slate-800 dark:bg-slate-950/40">
                        {rec.keyIssue && (
                          <div>
                            <div className="text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                              ประเด็นสำคัญ
                            </div>
                            <p className="mt-0.5 text-slate-800 dark:text-slate-200">
                              {rec.keyIssue}
                            </p>
                          </div>
                        )}
                        {rec.nextStep && (
                          <div>
                            <div className="text-[11px] font-semibold text-indigo-700 dark:text-indigo-300">
                              ขั้นตอนต่อไป
                            </div>
                            <p className="mt-0.5 text-slate-800 dark:text-slate-200">
                              {rec.nextStep}
                            </p>
                          </div>
                        )}
                        {rec.outcomeSummary && (
                          <div>
                            <div className="text-[11px] font-semibold text-teal-700 dark:text-teal-300">
                              สรุปผลลัพธ์ / หมายเหตุ
                            </div>
                            <p className="mt-0.5 text-slate-800 dark:text-slate-200">
                              {rec.outcomeSummary}
                            </p>
                          </div>
                        )}
                      </div>
                    )}

                    {/* Interactive Stage, Risk & Executive Note */}
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div>
                        <label className="mb-1 block text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                          ขั้นตอนติดตาม/ความก้าวหน้า
                        </label>
                        {onUpdateProjectTracking ? (
                          <select
                            value={tracking.stage}
                            onChange={(e) => {
                              const nextStage = e.target.value as ProjectTrackingStage;
                              const meta = PROJECT_TRACKING_STAGES.find(
                                (s) => s.stage === nextStage
                              );
                              onUpdateProjectTracking(rec.id, {
                                trackingStage: nextStage,
                                progressPct: meta?.defaultPct ?? tracking.progressPct,
                              });
                            }}
                            className="min-h-[36px] w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                          >
                            {PROJECT_TRACKING_STAGES.map((s) => (
                              <option key={s.stage} value={s.stage}>
                                {s.shortLabel}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <div className="rounded-lg border border-slate-200 px-3 py-2 font-medium text-slate-900 dark:border-slate-800 dark:text-white">
                            {stageMeta?.shortLabel || tracking.stage}
                          </div>
                        )}
                      </div>

                      <div>
                        <label className="mb-1 block text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                          ระดับความเร่งด่วน
                        </label>
                        {onUpdateProjectTracking ? (
                          <select
                            value={tracking.riskLevel}
                            onChange={(e) =>
                              onUpdateProjectTracking(rec.id, {
                                riskLevel: e.target.value as ProjectRiskLevel,
                              })
                            }
                            className="min-h-[36px] w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-semibold text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                          >
                            {PROJECT_RISK_LEVELS.map((lvl) => (
                              <option key={lvl} value={lvl}>
                                {lvl}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <div className="rounded-lg border border-slate-200 px-3 py-2 font-medium text-slate-900 dark:border-slate-800 dark:text-white">
                            {tracking.riskLevel}
                          </div>
                        )}
                      </div>
                    </div>

                    <div>
                      <label className="mb-1 block text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                        ข้อสั่งการผู้บริหาร
                      </label>
                      {onUpdateProjectTracking ? (
                        <textarea
                          rows={2}
                          value={noteVal}
                          onChange={(e) =>
                            setNoteDrafts((prev) => ({
                              ...prev,
                              [rec.id]: e.target.value,
                            }))
                          }
                          onBlur={() => {
                            if (noteVal !== (rec.executiveNote || '')) {
                              onUpdateProjectTracking(rec.id, {
                                executiveNote: noteVal.trim(),
                              });
                            }
                          }}
                          placeholder="บันทึกข้อสั่งการหรือแนวทางติดตามเพิ่มเติม..."
                          className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-indigo-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:placeholder:text-slate-400"
                        />
                      ) : (
                        <div className="rounded-lg border border-slate-200 px-3 py-2 text-slate-700 dark:border-slate-800 dark:text-slate-200">
                          {rec.executiveNote || '-'}
                        </div>
                      )}
                    </div>

                    {rec.documentRef && (
                      <div className="pt-1">
                        {/^https?:\/\//i.test(rec.documentRef) ? (
                          <a
                            href={rec.documentRef}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-700 hover:underline dark:text-blue-300"
                          >
                            <ExternalLink className="h-3.5 w-3.5" />
                            เปิดเอกสารอ้างอิงโครงการ
                          </a>
                        ) : (
                          <div className="text-xs text-slate-600 dark:text-slate-300">
                            เอกสารอ้างอิง: <span className="font-medium text-slate-900 dark:text-white">{rec.documentRef}</span>
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-200 px-5 py-3 dark:border-slate-800">
                    {onEditRecord && (
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedProjectId(null);
                          onEditRecord(rec);
                        }}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3.5 py-2 text-xs font-semibold text-blue-700 hover:bg-blue-100 dark:border-blue-800 dark:bg-blue-950/50 dark:text-blue-300 dark:hover:bg-blue-900/60"
                      >
                        <PencilLine className="h-3.5 w-3.5" />
                        แก้ไขข้อมูลและอัปเดต Sheet
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setSelectedProjectId(null)}
                      className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-white dark:text-slate-900 dark:hover:bg-slate-100"
                    >
                      ปิดหน้าต่าง
                    </button>
                  </div>
                </>
              );
            })()}
          </div>
        </div>
      )}
    </section>
  );
};
