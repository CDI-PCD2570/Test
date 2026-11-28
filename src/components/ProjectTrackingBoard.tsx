import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Ban,
  Building2,
  CheckCheck,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Download,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  Layers,
  MapPin,
  Search,
  Trash2,
  Upload,
  Users,
  X,
} from 'lucide-react';
import {
  BUDGET_SECTIONS,
  BudgetCeiling,
  BudgetRecord,
  DepartmentUnit,
  PROJECT_RISK_LEVELS,
  PROJECT_TRACKING_STAGES,
  ProjectRiskLevel,
  ProjectTrackingStage,
  RecordStatus,
  resolveTrackingDetails,
} from '../types/budget';
import {
  exportRecordsToCSV,
  formatCompactTHB,
  formatCurrencyTHB,
  formatPercent,
  formatThaiDate,
} from '../utils/formatters';

export type TrackingGroupBy = 'stage' | 'approval' | 'unit' | 'section' | 'risk';

interface ProjectTrackingBoardProps {
  records: BudgetRecord[];
  yearCeilings: BudgetCeiling[];
  units: DepartmentUnit[];
  fiscalYear: string;
  onUpdateProjectTracking: (
    recordId: string,
    patch: {
      trackingStage?: ProjectTrackingStage;
      progressPct?: number;
      riskLevel?: ProjectRiskLevel;
      executiveNote?: string;
    }
  ) => void;
  onToggleCompleted: (record: BudgetRecord) => void;
  onDelete: (record: BudgetRecord) => void;
  onClearAll: () => void;
  onOpenImportModal: () => void;
  onOpenSheetsModal: () => void;
  onLoadStarterTemplate: () => void;
}

interface CategoryGroup {
  key: string;
  title: string;
  subtitle?: string;
  tone: 'slate' | 'blue' | 'amber' | 'indigo' | 'cyan' | 'teal' | 'rose';
  items: Array<{
    record: BudgetRecord;
    tracking: ReturnType<typeof resolveTrackingDetails>;
  }>;
  plannedTotal: number;
  disbursedTotal: number;
  avgProgress: number;
  completedCount: number;
}

function getToneAccentBar(tone: CategoryGroup['tone']): string {
  switch (tone) {
    case 'teal':
      return 'bg-teal-500';
    case 'cyan':
      return 'bg-cyan-500';
    case 'indigo':
      return 'bg-indigo-500';
    case 'amber':
      return 'bg-amber-500';
    case 'blue':
      return 'bg-blue-600';
    case 'rose':
      return 'bg-rose-500';
    default:
      return 'bg-slate-400';
  }
}

function renderStatusInline(status: RecordStatus) {
  switch (status) {
    case 'ดำเนินการเรียบร้อยแล้ว':
      return (
        <span className="inline-flex items-center gap-1 text-[11px] font-medium text-teal-700 whitespace-nowrap dark:text-teal-300">
          <CheckCheck className="h-3.5 w-3.5 shrink-0" />
          ดำเนินการเรียบร้อยแล้ว
        </span>
      );
    case 'เบิกจ่ายแล้ว':
      return (
        <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700 whitespace-nowrap dark:text-emerald-300">
          <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
          เบิกจ่ายแล้ว
        </span>
      );
    case 'อยู่ระหว่างดำเนินการ':
      return (
        <span className="inline-flex items-center gap-1 text-[11px] font-medium text-amber-700 whitespace-nowrap dark:text-amber-300">
          <Clock className="h-3.5 w-3.5 shrink-0" />
          อยู่ระหว่างดำเนินการ
        </span>
      );
    case 'ชะลอ/ยกเลิก':
      return (
        <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-600 whitespace-nowrap dark:text-slate-300">
          <Ban className="h-3.5 w-3.5 shrink-0" />
          ชะลอ/ยกเลิก
        </span>
      );
    default:
      return (
        <span className="inline-flex items-center gap-1 text-[11px] font-medium text-blue-700 whitespace-nowrap dark:text-blue-300">
          <FileText className="h-3.5 w-3.5 shrink-0" />
          วางแผน / รอดำเนินการ
        </span>
      );
  }
}

function compareItemNumbers(aNo: string, bNo: string): number {
  if (!aNo && !bNo) return 0;
  if (!aNo) return 1;
  if (!bNo) return -1;
  const aParts = aNo.split('.').map((p) => parseInt(p, 10));
  const bParts = bNo.split('.').map((p) => parseInt(p, 10));
  const len = Math.max(aParts.length, bParts.length);
  for (let i = 0; i < len; i++) {
    const av = Number.isFinite(aParts[i]) ? aParts[i] : 0;
    const bv = Number.isFinite(bParts[i]) ? bParts[i] : 0;
    if (av !== bv) return av - bv;
  }
  return aNo.localeCompare(bNo);
}

export const ProjectTrackingBoard: React.FC<ProjectTrackingBoardProps> = ({
  records,
  yearCeilings,
  units,
  fiscalYear,
  onUpdateProjectTracking,
  onToggleCompleted,
  onDelete,
  onClearAll,
  onOpenImportModal,
  onOpenSheetsModal,
  onLoadStarterTemplate,
}) => {
  const [groupBy, setGroupBy] = useState<TrackingGroupBy>('stage');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategoryKey, setSelectedCategoryKey] = useState<string>('ALL');
  const [riskFilter, setRiskFilter] = useState<'ALL' | ProjectRiskLevel>('ALL');
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});
  const [noteDrafts, setNoteDrafts] = useState<Record<string, string>>({});

  // Search + Risk filtering first (so category counts stay intuitive)
  const baseFiltered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return records
      .map((record) => ({
        record,
        tracking: resolveTrackingDetails(record),
      }))
      .filter(({ record, tracking }) => {
        if (riskFilter !== 'ALL' && tracking.riskLevel !== riskFilter) {
          return false;
        }
        if (!q) return true;
        return (
          record.title.toLowerCase().includes(q) ||
          (record.parentTitle || '').toLowerCase().includes(q) ||
          record.unitName.toLowerCase().includes(q) ||
          (record.budgetSection || '').toLowerCase().includes(q) ||
          (record.outputName || '').toLowerCase().includes(q) ||
          (record.venue || '').toLowerCase().includes(q) ||
          (record.approvalStatus || '').toLowerCase().includes(q) ||
          (record.targetGroup || '').toLowerCase().includes(q) ||
          (record.outcomeSummary || '').toLowerCase().includes(q) ||
          (record.executiveNote || '').toLowerCase().includes(q) ||
          (record.receivedDate || '').toLowerCase().includes(q) ||
          (record.keyIssue || '').toLowerCase().includes(q) ||
          (record.nextStep || '').toLowerCase().includes(q) ||
          tracking.stage.toLowerCase().includes(q) ||
          tracking.riskLevel.toLowerCase().includes(q) ||
          (record.itemNo || '').toLowerCase().includes(q) ||
          record.planCode.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        const itemCmp = compareItemNumbers(a.record.itemNo || '', b.record.itemNo || '');
        if (itemCmp !== 0) return itemCmp;
        return (b.record.plannedAmount || 0) - (a.record.plannedAmount || 0);
      });
  }, [records, riskFilter, searchQuery]);

  // Build ordered category groups based on groupBy
  const allGroups: CategoryGroup[] = useMemo(() => {
    const buildGroupMeta = (
      key: string,
      title: string,
      tone: CategoryGroup['tone'],
      items: CategoryGroup['items'],
      subtitle?: string
    ): CategoryGroup => {
      const plannedTotal = items.reduce((s, it) => s + it.record.plannedAmount, 0);
      const disbursedTotal = items.reduce((s, it) => s + it.record.disbursedAmount, 0);
      const avgProgress =
        items.length > 0
          ? items.reduce((s, it) => s + it.tracking.progressPct, 0) / items.length
          : 0;
      const completedCount = items.filter(
        (it) =>
          it.record.isCompleted ||
          it.record.status === 'ดำเนินการเรียบร้อยแล้ว' ||
          it.record.status === 'เบิกจ่ายแล้ว'
      ).length;

      return {
        key,
        title,
        subtitle,
        tone,
        items,
        plannedTotal,
        disbursedTotal,
        avgProgress,
        completedCount,
      };
    };

    if (groupBy === 'stage') {
      return PROJECT_TRACKING_STAGES.map((stageMeta) => {
        const items = baseFiltered.filter((x) => x.tracking.stage === stageMeta.stage);
        return buildGroupMeta(
          stageMeta.stage,
          stageMeta.stage,
          stageMeta.tone,
          items,
          `ความคืบหน้ามาตรฐาน ${stageMeta.defaultPct}%`
        );
      }).filter((g) => g.items.length > 0);
    }

    if (groupBy === 'approval') {
      const map = new Map<string, CategoryGroup['items']>();
      for (const item of baseFiltered) {
        const key = (item.record.approvalStatus || 'ไม่ระบุสถานะปัจจุบัน').trim();
        const existing = map.get(key) || [];
        existing.push(item);
        map.set(key, existing);
      }
      return Array.from(map.entries())
        .sort((a, b) => b[1].length - a[1].length)
        .map(([label, items]) => {
          const tone: CategoryGroup['tone'] = label.includes('อพช') || label.includes('อนุมัติแล้ว')
            ? 'indigo'
            : label.includes('ตรวจสอบ')
              ? 'amber'
              : label.includes('รับคืน') || label.includes('แก้ไข')
                ? 'rose'
                : 'blue';
          return buildGroupMeta(label, `สถานะปัจจุบัน: ${label}`, tone, items);
        });
    }

    if (groupBy === 'unit') {
      const unitGroups = units.map((u) => {
        const items = baseFiltered.filter((x) => x.record.unitId === u.id);
        return buildGroupMeta(u.id, u.name, 'blue', items, u.division);
      });
      const knownUnitIds = new Set(units.map((u) => u.id));
      const others = baseFiltered.filter((x) => !knownUnitIds.has(x.record.unitId));
      if (others.length > 0) {
        unitGroups.push(buildGroupMeta('other-units', 'หน่วยงานอื่นๆ', 'slate', others));
      }
      return unitGroups.filter((g) => g.items.length > 0);
    }

    if (groupBy === 'section') {
      const map = new Map<string, CategoryGroup['items']>();
      for (const sec of BUDGET_SECTIONS) {
        map.set(sec, []);
      }
      for (const item of baseFiltered) {
        const sec = (item.record.budgetSection || 'งบดำเนินงาน').trim();
        const existing = map.get(sec) || [];
        existing.push(item);
        map.set(sec, existing);
      }
      return Array.from(map.entries())
        .filter(([, items]) => items.length > 0)
        .map(([sec, items]) =>
          buildGroupMeta(
            sec,
            sec,
            sec.includes('ฝึกอบรม') ? 'indigo' : sec.includes('ลงทุน') ? 'amber' : 'blue',
            items
          )
        );
    }

    // groupBy === 'risk'
    const riskDefs: Array<{ level: ProjectRiskLevel; tone: CategoryGroup['tone']; desc: string }> = [
      { level: 'เร่งด่วน/ล่าช้า', tone: 'rose', desc: 'ต้องเร่งรัดติดตามหรือแก้ไขทันที' },
      { level: 'เฝ้าระวัง', tone: 'amber', desc: 'อยู่ระหว่างแก้ไขหรือรอเอกสารประกอบ' },
      { level: 'ปกติ', tone: 'teal', desc: 'ดำเนินงานตามแผนปฏิบัติการปกติ' },
    ];
    return riskDefs
      .map((d) =>
        buildGroupMeta(
          d.level,
          `ระดับความเร่งด่วน: ${d.level}`,
          d.tone,
          baseFiltered.filter((x) => x.tracking.riskLevel === d.level),
          d.desc
        )
      )
      .filter((g) => g.items.length > 0);
  }, [baseFiltered, groupBy, units]);

  const visibleGroups = useMemo(() => {
    if (selectedCategoryKey === 'ALL') return allGroups;
    const matched = allGroups.filter((g) => g.key === selectedCategoryKey);
    return matched.length > 0 ? matched : allGroups;
  }, [allGroups, selectedCategoryKey]);

  const totalVisibleCount = useMemo(
    () => visibleGroups.reduce((s, g) => s + g.items.length, 0),
    [visibleGroups]
  );

  const handleGroupByChange = (next: TrackingGroupBy) => {
    setGroupBy(next);
    setSelectedCategoryKey('ALL');
    setCollapsedGroups({});
  };

  const toggleGroupCollapsed = (key: string) => {
    setCollapsedGroups((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  return (
    <section
      aria-label="สถานะการติดตามโครงการแบบแยกหมวดหมู่"
      className="space-y-4"
    >
      {/* Top Search & Categorization Control Card */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h2 className="text-base font-bold text-slate-900 sm:text-lg dark:text-white">
              สถานะการติดตามโครงการ (แยกตามหมวดหมู่) · พ.ศ. {fiscalYear}
            </h2>
            <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300">
              ค้นหาและจัดกลุ่มโครงการอัตโนมัติ แสดง{' '}
              <strong className="font-mono-num text-slate-900 dark:text-white">
                {totalVisibleCount}
              </strong>{' '}
              รายการ ใน{' '}
              <strong className="font-mono-num text-slate-900 dark:text-white">
                {visibleGroups.length}
              </strong>{' '}
              หมวดหมู่
              {records.find((r) => r.dataAsOf)?.dataAsOf
                ? ` · ${records.find((r) => r.dataAsOf)?.dataAsOf}`
                : ''}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() =>
                exportRecordsToCSV(
                  visibleGroups.flatMap((g) => g.items.map((i) => i.record)),
                  yearCeilings,
                  `สถานะติดตามโครงการ_พศ_${fiscalYear}`
                )
              }
              disabled={totalVisibleCount === 0}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50/70 px-3 py-1.5 text-xs font-medium text-emerald-700 transition-colors hover:bg-emerald-100 disabled:opacity-40 whitespace-nowrap shrink-0 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300"
            >
              <Download className="h-3.5 w-3.5" />
              ส่งออก CSV
            </button>
            <button
              type="button"
              onClick={onClearAll}
              disabled={records.length === 0}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50/70 px-3 py-1.5 text-xs font-medium text-rose-600 transition-colors hover:bg-rose-100 disabled:opacity-40 whitespace-nowrap shrink-0 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-400"
            >
              <Trash2 className="h-3.5 w-3.5" />
              ล้างข้อมูลปีนี้
            </button>
          </div>
        </div>

        {/* Prominent Instant Search + Group-By Switcher */}
        <div className="mt-4 grid grid-cols-1 gap-3 lg:grid-cols-12 lg:items-center">
          {/* Search Input */}
          <div className="relative lg:col-span-5">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500 dark:text-slate-300" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="ค้นหาชื่อโครงการ, ข้อที่, กลุ่มงาน, สถานที่, ข้อสั่งการ..."
              aria-label="ค้นหาโครงการ"
              className="min-h-[42px] w-full rounded-xl border border-slate-300 bg-slate-50/70 pl-10 pr-9 text-xs sm:text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:placeholder:text-slate-400 dark:focus:bg-slate-800"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="ล้างคำค้นหา"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-slate-500 hover:bg-slate-200 hover:text-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          {/* Group-By Category Selector */}
          <div className="flex flex-wrap items-center gap-1.5 rounded-xl bg-slate-100 p-1 lg:col-span-7 dark:bg-slate-800">
            <span className="px-2 text-[11px] font-semibold text-slate-600 dark:text-slate-300 whitespace-nowrap">
              จัดหมวดหมู่ตาม:
            </span>
            <button
              type="button"
              onClick={() => handleGroupByChange('stage')}
              className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                groupBy === 'stage'
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-white'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
              }`}
            >
              <Layers className="h-3.5 w-3.5" />
              ขั้นตอนติดตาม (7 ระยะ)
            </button>
            <button
              type="button"
              onClick={() => handleGroupByChange('approval')}
              className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                groupBy === 'approval'
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-white'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
              }`}
            >
              <Clock className="h-3.5 w-3.5" />
              สถานะปัจจุบัน
            </button>
            <button
              type="button"
              onClick={() => handleGroupByChange('unit')}
              className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                groupBy === 'unit'
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-white'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
              }`}
            >
              <Building2 className="h-3.5 w-3.5" />
              กลุ่มงาน / หน่วยงาน
            </button>
            <button
              type="button"
              onClick={() => handleGroupByChange('section')}
              className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                groupBy === 'section'
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-white'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
              }`}
            >
              <FileText className="h-3.5 w-3.5" />
              หมวดงบประมาณ
            </button>
            <button
              type="button"
              onClick={() => handleGroupByChange('risk')}
              className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                groupBy === 'risk'
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-white'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
              }`}
            >
              <AlertTriangle className="h-3.5 w-3.5" />
              ระดับความเร่งด่วน
            </button>
          </div>
        </div>

        {/* Category Quick Jump Strip + Risk Filter */}
        {allGroups.length > 0 && (
          <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
            <button
              type="button"
              onClick={() => setSelectedCategoryKey('ALL')}
              className={`min-h-[32px] rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                selectedCategoryKey === 'ALL'
                  ? 'border-blue-600 bg-blue-600 text-white'
                  : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
              }`}
            >
              ทุกหมวดหมู่ ({baseFiltered.length})
            </button>

            {allGroups.map((g) => (
              <button
                key={g.key}
                type="button"
                onClick={() =>
                  setSelectedCategoryKey((prev) => (prev === g.key ? 'ALL' : g.key))
                }
                className={`min-h-[32px] rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                  selectedCategoryKey === g.key
                    ? 'border-blue-600 bg-blue-50 text-blue-800 dark:border-blue-500 dark:bg-blue-950/60 dark:text-blue-200'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700'
                }`}
              >
                {g.title} ({g.items.length})
              </button>
            ))}

            {groupBy !== 'risk' && (
              <select
                value={riskFilter}
                onChange={(e) => setRiskFilter(e.target.value as 'ALL' | ProjectRiskLevel)}
                aria-label="กรองตามระดับความเร่งด่วน"
                className="ml-auto min-h-[32px] rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-800 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              >
                <option value="ALL">ความเร่งด่วน: ทั้งหมด</option>
                {PROJECT_RISK_LEVELS.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            )}
          </div>
        )}
      </div>

      {/* Empty State or Categorized Groups */}
      {visibleGroups.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-xl border border-slate-200 bg-white px-6 py-16 text-center shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <FolderOpen className="h-10 w-10 text-slate-400 dark:text-slate-500" />
          <h3 className="mt-3 text-sm font-semibold text-slate-900 dark:text-white">
            {records.length === 0
              ? `ยังไม่มีรายการโครงการในปีงบประมาณ พ.ศ. ${fiscalYear}`
              : 'ไม่พบโครงการที่ตรงกับคำค้นหาหรือหมวดหมู่ที่เลือก'}
          </h3>
          <p className="mt-1 max-w-md text-xs leading-relaxed text-slate-600 dark:text-slate-300">
            {records.length === 0
              ? 'สามารถนำเข้าข้อมูลจากไฟล์ (CSV, Excel, Word, PDF, JSON) หรือเชื่อม Google Sheet ID แบบ Real-time ได้ทันที'
              : 'ลองล้างคำค้นหาหรือเลือกดูทุกหมวดหมู่'}
          </p>

          {records.length === 0 ? (
            <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
              <button
                type="button"
                onClick={onOpenSheetsModal}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700"
              >
                <FileSpreadsheet className="h-4 w-4" />
                เชื่อม Google Sheet ID (Real-time)
              </button>
              <button
                type="button"
                onClick={onOpenImportModal}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              >
                <Upload className="h-4 w-4" />
                นำเข้าไฟล์ (ทุกประเภท)
              </button>
              <button
                type="button"
                onClick={onLoadStarterTemplate}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                โหลดชุดข้อมูลตัวอย่าง พ.ศ. {fiscalYear}
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setSelectedCategoryKey('ALL');
                setRiskFilter('ALL');
              }}
              className="mt-4 inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-4 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            >
              แสดงโครงการทั้งหมด
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          {visibleGroups.map((group) => {
            const isCollapsed = Boolean(collapsedGroups[group.key]);
            return (
              <div
                key={group.key}
                className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs dark:border-slate-800 dark:bg-slate-900"
              >
                {/* Category Header */}
                <button
                  type="button"
                  onClick={() => toggleGroupCollapsed(group.key)}
                  className="flex w-full flex-col gap-2.5 border-b border-slate-200 bg-slate-50/70 px-4 py-3.5 text-left transition-colors hover:bg-slate-100/80 sm:flex-row sm:items-center sm:justify-between dark:border-slate-800 dark:bg-slate-950/40 dark:hover:bg-slate-800/50"
                >
                  <div className="flex items-start gap-2.5 min-w-0">
                    <span className="mt-0.5 text-slate-500 dark:text-slate-300">
                      {isCollapsed ? (
                        <ChevronRight className="h-4 w-4" />
                      ) : (
                        <ChevronDown className="h-4 w-4" />
                      )}
                    </span>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className={`h-2.5 w-2.5 shrink-0 rounded-xs ${getToneAccentBar(group.tone)}`} />
                        <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                          {group.title}
                        </h3>
                        <span className="font-mono-num text-xs text-slate-600 dark:text-slate-300">
                          · {group.items.length} โครงการ (เสร็จสิ้น {group.completedCount})
                        </span>
                      </div>
                      {group.subtitle && (
                        <p className="mt-0.5 text-[11px] text-slate-600 dark:text-slate-300">
                          {group.subtitle}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-4 pl-6 sm:pl-0 font-mono-num text-xs shrink-0">
                    <div className="text-slate-700 dark:text-slate-200">
                      แผน{' '}
                      <strong className="text-blue-700 dark:text-blue-300">
                        ฿{formatCompactTHB(group.plannedTotal)}
                      </strong>
                    </div>
                    <div className="text-slate-700 dark:text-slate-200">
                      เบิก{' '}
                      <strong className="text-rose-600 dark:text-rose-300">
                        ฿{formatCompactTHB(group.disbursedTotal)}
                      </strong>
                    </div>
                    <div className="flex items-center gap-2">
                      <div className="h-1.5 w-16 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700">
                        <div
                          className={`h-full rounded-full ${getToneAccentBar(group.tone)}`}
                          style={{ width: `${Math.min(100, Math.round(group.avgProgress))}%` }}
                        />
                      </div>
                      <span className="font-semibold text-slate-900 dark:text-white">
                        {formatPercent(group.avgProgress)}
                      </span>
                    </div>
                  </div>
                </button>

                {/* Category Items */}
                {!isCollapsed && (
                  <div className="overflow-x-auto">
                    <table className="w-full border-collapse text-left text-xs">
                      <thead>
                        <tr className="border-b border-slate-200 bg-white font-semibold text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">
                          <th className="px-3.5 py-2.5 whitespace-nowrap">ที่ / ไตรมาส</th>
                          <th className="px-3.5 py-2.5">โครงการ / กลุ่มงาน / สถานที่</th>
                          <th className="px-3.5 py-2.5 min-w-[215px]">ขั้นตอนติดตาม &amp; ความก้าวหน้า</th>
                          <th className="px-3.5 py-2.5 min-w-[165px]">ความเร่งด่วน &amp; ขออนุมัติ</th>
                          <th className="px-3.5 py-2.5 text-right whitespace-nowrap">งบประมาณ / เบิกจ่าย</th>
                          <th className="px-3.5 py-2.5 min-w-[220px]">ข้อสั่งการผู้บริหาร &amp; สถานะ</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {group.items.map(({ record: rec, tracking }) => {
                          const isDone = Boolean(
                            rec.isCompleted ||
                              rec.status === 'ดำเนินการเรียบร้อยแล้ว' ||
                              rec.status === 'เบิกจ่ายแล้ว'
                          );
                          const isLink =
                            rec.documentRef.startsWith('http://') ||
                            rec.documentRef.startsWith('https://');
                          const noteVal =
                            noteDrafts[rec.id] !== undefined
                              ? noteDrafts[rec.id]
                              : rec.executiveNote || '';

                          return (
                            <tr
                              key={rec.id}
                              className="transition-colors hover:bg-slate-50/80 dark:hover:bg-slate-800/40"
                            >
                              <td className="px-3.5 py-3 align-top whitespace-nowrap font-mono-num">
                                <div className="font-semibold text-slate-900 dark:text-white">
                                  {rec.itemNo || '-'}
                                </div>
                                <div className="mt-0.5 text-[11px] text-slate-600 dark:text-slate-300">
                                  {rec.targetQuarter
                                    ? `Q${rec.targetQuarter}`
                                    : formatThaiDate(rec.actionDate)}
                                </div>
                                {rec.receivedDate && (
                                  <div className="mt-0.5 text-[10px] text-slate-500 dark:text-slate-400">
                                    รับเรื่อง {rec.receivedDate}
                                  </div>
                                )}
                              </td>

                              <td className="px-3.5 py-3 align-top max-w-[330px]">
                                <div className="text-[11px] font-medium text-blue-700 dark:text-blue-300">
                                  {rec.unitName} · {rec.budgetSection || 'งบดำเนินงาน'}
                                </div>
                                {rec.parentTitle && (
                                  <div className="mt-0.5 text-[11px] text-indigo-700 dark:text-indigo-300">
                                    {rec.parentTitle}
                                  </div>
                                )}
                                <div className="mt-0.5 font-semibold text-slate-900 leading-snug dark:text-white">
                                  {rec.title}
                                </div>
                                {(rec.venue || rec.targetGroup || rec.scheduleText) && (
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
                                    {rec.scheduleText && <span>{rec.scheduleText}</span>}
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
                                {!rec.nextStep && (rec.outcomeSummary || rec.note) && (
                                  <div className="mt-1 text-[11px] text-teal-700 dark:text-teal-300">
                                    ผลดำเนินงาน: {rec.outcomeSummary || rec.note}
                                  </div>
                                )}
                              </td>

                              <td className="px-3.5 py-3 align-top">
                                <select
                                  aria-label={`ขั้นตอนติดตาม ${rec.title}`}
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
                                  className="min-h-[34px] w-full rounded-md border border-slate-300 bg-white px-2 text-[11px] font-medium text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                                >
                                  {PROJECT_TRACKING_STAGES.map((s) => (
                                    <option key={s.stage} value={s.stage}>
                                      {s.stage}
                                    </option>
                                  ))}
                                </select>

                                <div className="mt-2 flex items-center gap-2">
                                  <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700">
                                    <div
                                      className={`h-full rounded-full transition-all ${
                                        tracking.progressPct >= 100
                                          ? 'bg-teal-500'
                                          : tracking.riskLevel === 'เร่งด่วน/ล่าช้า'
                                            ? 'bg-rose-500'
                                            : tracking.riskLevel === 'เฝ้าระวัง'
                                              ? 'bg-amber-500'
                                              : 'bg-blue-600'
                                      }`}
                                      style={{ width: `${tracking.progressPct}%` }}
                                    />
                                  </div>
                                  <select
                                    aria-label={`ความก้าวหน้า ${rec.title}`}
                                    value={tracking.progressPct}
                                    onChange={(e) =>
                                      onUpdateProjectTracking(rec.id, {
                                        progressPct: Number(e.target.value),
                                      })
                                    }
                                    className="rounded border border-slate-200 bg-white px-1 py-0.5 font-mono-num text-[11px] font-semibold text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                                  >
                                    {[0, 10, 20, 25, 35, 50, 55, 70, 80, 90, 100].map((pct) => (
                                      <option key={pct} value={pct}>
                                        {pct}%
                                      </option>
                                    ))}
                                    {![0, 10, 20, 25, 35, 50, 55, 70, 80, 90, 100].includes(
                                      tracking.progressPct
                                    ) && (
                                      <option value={tracking.progressPct}>
                                        {tracking.progressPct}%
                                      </option>
                                    )}
                                  </select>
                                </div>
                              </td>

                              <td className="px-3.5 py-3 align-top">
                                <select
                                  aria-label={`ระดับความเร่งด่วน ${rec.title}`}
                                  value={tracking.riskLevel}
                                  onChange={(e) =>
                                    onUpdateProjectTracking(rec.id, {
                                      riskLevel: e.target.value as ProjectRiskLevel,
                                    })
                                  }
                                  className={`min-h-[34px] w-full rounded-md border px-2 text-[11px] font-semibold focus:outline-none ${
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

                                <div className="mt-1.5 text-[11px] font-medium text-slate-800 dark:text-slate-100">
                                  สถานะ: {rec.approvalStatus || '-'}
                                </div>
                                {(rec.receivedDate || rec.sentFromPlanDate) && (
                                  <div className="mt-0.5 font-mono-num text-[10px] text-slate-600 dark:text-slate-300">
                                    {rec.receivedDate
                                      ? `วันที่รับเรื่อง: ${rec.receivedDate}`
                                      : `ออก กง.ปสผ.: ${rec.sentFromPlanDate}`}
                                  </div>
                                )}
                              </td>

                              <td className="px-3.5 py-3 align-top text-right whitespace-nowrap font-mono-num">
                                <div className="font-semibold text-blue-700 dark:text-blue-300">
                                  ฿{formatCurrencyTHB(rec.plannedAmount || rec.disbursedAmount, true)}
                                </div>
                                {rec.disbursedAmount > 0 && (
                                  <div className="mt-0.5 text-[11px] font-medium text-rose-600 dark:text-rose-300">
                                    เบิก ฿{formatCurrencyTHB(rec.disbursedAmount, true)}
                                  </div>
                                )}
                              </td>

                              <td className="px-3.5 py-3 align-top">
                                <div className="flex items-center gap-1.5">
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
                                    className="min-h-[32px] flex-1 rounded-md border border-slate-300 bg-white px-2 text-[11px] text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:placeholder:text-slate-400"
                                  />
                                  {isLink && (
                                    <a
                                      href={rec.documentRef}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      title="เปิดเอกสารหลักฐาน"
                                      className="rounded-md p-1.5 text-slate-600 hover:bg-slate-100 hover:text-blue-700 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-blue-300"
                                    >
                                      <ExternalLink className="h-3.5 w-3.5" />
                                    </a>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => onDelete(rec)}
                                    title="ลบรายการ"
                                    className="rounded-md p-1.5 text-slate-500 hover:bg-red-50 hover:text-red-600 dark:text-slate-300 dark:hover:bg-red-950/50 dark:hover:text-red-300"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </button>
                                </div>

                                <div className="mt-2 flex items-center justify-between gap-2">
                                  <label className="inline-flex cursor-pointer items-center gap-1.5">
                                    <input
                                      type="checkbox"
                                      checked={isDone}
                                      onChange={() => onToggleCompleted(rec)}
                                      className="h-3.5 w-3.5 rounded border-slate-300 text-teal-600 focus:ring-teal-500"
                                      aria-label={`ดำเนินการเรียบร้อย: ${rec.title}`}
                                    />
                                    {renderStatusInline(rec.status)}
                                  </label>
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
};
