import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  FileSpreadsheet,
  PencilLine,
  Radio,
  Save,
  X,
} from 'lucide-react';
import {
  APPROVAL_STATUS_OPTIONS,
  BUDGET_SECTIONS,
  BudgetRecord,
  DepartmentUnit,
  EXPENSE_CATEGORIES,
  ExpenseCategory,
  PROJECT_RISK_LEVELS,
  PROJECT_TRACKING_STAGES,
  ProjectRiskLevel,
  ProjectTrackingStage,
  RECORD_STATUS_OPTIONS,
  RecordStatus,
  resolveTrackingDetails,
  SheetConnectionInfo,
  TARGET_QUARTER_OPTIONS,
} from '../types/budget';
import { formatCurrencyTHB } from '../utils/formatters';

interface EditRecordModalProps {
  isOpen: boolean;
  record: BudgetRecord | null;
  units: DepartmentUnit[];
  connection: SheetConnectionInfo | null;
  isSaving: boolean;
  onClose: () => void;
  onOpenSheetsSetup: () => void;
  onConfirmSave: (updatedRecord: BudgetRecord, originalRecord: BudgetRecord) => Promise<void> | void;
}

interface FieldChange {
  label: string;
  before: string;
  after: string;
}

function round2(n: number): number {
  return Math.round((Number.isFinite(n) ? n : 0) * 100) / 100;
}

export const EditRecordModal: React.FC<EditRecordModalProps> = ({
  isOpen,
  record,
  units,
  connection,
  isSaving,
  onClose,
  onOpenSheetsSetup,
  onConfirmSave,
}) => {
  const [step, setStep] = useState<'edit' | 'confirm'>('edit');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Form fields
  const [itemNo, setItemNo] = useState('');
  const [title, setTitle] = useState('');
  const [parentTitle, setParentTitle] = useState('');
  const [unitId, setUnitId] = useState('unit-01');
  const [budgetSection, setBudgetSection] = useState('งบดำเนินงาน');
  const [category, setCategory] = useState<ExpenseCategory>(EXPENSE_CATEGORIES[0].name);
  const [plannedInput, setPlannedInput] = useState('0');
  const [disbursedInput, setDisbursedInput] = useState('0');
  const [status, setStatus] = useState<RecordStatus>('อยู่ระหว่างดำเนินการ');
  const [trackingStage, setTrackingStage] = useState<ProjectTrackingStage>('เสนอ กง.ปสผ.');
  const [riskLevel, setRiskLevel] = useState<ProjectRiskLevel>('ปกติ');
  const [approvalStatus, setApprovalStatus] = useState('');
  const [targetQuarter, setTargetQuarter] = useState('');
  const [receivedDate, setReceivedDate] = useState('');
  const [scheduleText, setScheduleText] = useState('');
  const [venue, setVenue] = useState('');
  const [targetGroup, setTargetGroup] = useState('');
  const [keyIssue, setKeyIssue] = useState('');
  const [nextStep, setNextStep] = useState('');
  const [executiveNote, setExecutiveNote] = useState('');
  const [outcomeSummary, setOutcomeSummary] = useState('');
  const [documentRef, setDocumentRef] = useState('');
  const [isCompleted, setIsCompleted] = useState(false);

  useEffect(() => {
    if (!isOpen || !record) return;
    const resolved = resolveTrackingDetails(record);
    setStep('edit');
    setErrorMsg(null);
    setItemNo(record.itemNo || '');
    setTitle(record.title || '');
    setParentTitle(record.parentTitle || '');
    setUnitId(record.unitId || units[0]?.id || 'unit-01');
    setBudgetSection(record.budgetSection || 'งบดำเนินงาน');
    setCategory(record.category || EXPENSE_CATEGORIES[0].name);
    setPlannedInput(String(record.plannedAmount ?? 0));
    setDisbursedInput(String(record.disbursedAmount ?? 0));
    setStatus(record.status || 'อยู่ระหว่างดำเนินการ');
    setTrackingStage(resolved.stage);
    setRiskLevel(resolved.riskLevel);
    setApprovalStatus(record.approvalStatus || '');
    setTargetQuarter(record.targetQuarter || '');
    setReceivedDate(record.receivedDate || '');
    setScheduleText(record.scheduleText || '');
    setVenue(record.venue || '');
    setTargetGroup(record.targetGroup || '');
    setKeyIssue(record.keyIssue || '');
    setNextStep(record.nextStep || '');
    setExecutiveNote(record.executiveNote || '');
    setOutcomeSummary(record.outcomeSummary || '');
    setDocumentRef(record.documentRef || '');
    setIsCompleted(
      Boolean(
        record.isCompleted ||
          record.status === 'ดำเนินการเรียบร้อยแล้ว' ||
          record.status === 'เบิกจ่ายแล้ว'
      )
    );
  }, [isOpen, record, units]);

  useEffect(() => {
    if (!isOpen) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSaving) {
        if (step === 'confirm') {
          setStep('edit');
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [isOpen, isSaving, onClose, step]);

  const parsedPlanned = useMemo(() => {
    const cleaned = plannedInput.replace(/,/g, '').trim();
    const num = parseFloat(cleaned);
    return Number.isFinite(num) ? round2(num) : NaN;
  }, [plannedInput]);

  const parsedDisbursed = useMemo(() => {
    const cleaned = disbursedInput.replace(/,/g, '').trim();
    const num = parseFloat(cleaned);
    return Number.isFinite(num) ? round2(num) : NaN;
  }, [disbursedInput]);

  const liveRemaining = useMemo(() => {
    const p = Number.isFinite(parsedPlanned) ? parsedPlanned : 0;
    const d = Number.isFinite(parsedDisbursed) ? parsedDisbursed : 0;
    return round2(p - d);
  }, [parsedDisbursed, parsedPlanned]);

  const selectedUnit = useMemo(
    () => units.find((u) => u.id === unitId) || units[0],
    [unitId, units]
  );

  const builtCandidate = useMemo((): BudgetRecord | null => {
    if (!record) return null;
    const planned = Number.isFinite(parsedPlanned) && parsedPlanned >= 0 ? parsedPlanned : 0;
    const disbursed = Number.isFinite(parsedDisbursed) && parsedDisbursed >= 0 ? parsedDisbursed : 0;
    const stageMeta = PROJECT_TRACKING_STAGES.find((s) => s.stage === trackingStage);
    const nextProgress =
      status === 'ดำเนินการเรียบร้อยแล้ว' || status === 'เบิกจ่ายแล้ว' || isCompleted
        ? 100
        : stageMeta?.defaultPct ?? record.progressPct ?? 0;

    return {
      ...record,
      itemNo: itemNo.trim(),
      title: title.trim(),
      parentTitle: parentTitle.trim(),
      unitId: selectedUnit?.id || record.unitId,
      unitName: selectedUnit?.name || record.unitName,
      budgetSection: budgetSection.trim() || 'งบดำเนินงาน',
      category,
      plannedAmount: planned,
      disbursedAmount: disbursed,
      recordType: disbursed > 0 || isCompleted ? 'เบิกจ่ายจริง' : 'งบจัดสรร / แผนงบ',
      status,
      trackingStage,
      progressPct: nextProgress,
      riskLevel,
      approvalStatus: approvalStatus.trim(),
      targetQuarter: targetQuarter.trim(),
      receivedDate: receivedDate.trim(),
      scheduleText: scheduleText.trim(),
      venue: venue.trim(),
      targetGroup: targetGroup.trim(),
      keyIssue: keyIssue.trim(),
      nextStep: nextStep.trim(),
      executiveNote: executiveNote.trim(),
      outcomeSummary: outcomeSummary.trim(),
      documentRef: documentRef.trim(),
      isCompleted,
      updatedAt: new Date().toISOString(),
    };
  }, [
    approvalStatus,
    budgetSection,
    category,
    documentRef,
    executiveNote,
    isCompleted,
    itemNo,
    keyIssue,
    nextStep,
    outcomeSummary,
    parentTitle,
    parsedDisbursed,
    parsedPlanned,
    receivedDate,
    record,
    riskLevel,
    scheduleText,
    selectedUnit,
    status,
    targetGroup,
    targetQuarter,
    title,
    trackingStage,
    venue,
  ]);

  const changes = useMemo((): FieldChange[] => {
    if (!record || !builtCandidate) return [];
    const oldResolved = resolveTrackingDetails(record);
    const diffList: FieldChange[] = [];

    const checkText = (label: string, oldVal: string | undefined, newVal: string | undefined) => {
      const a = (oldVal || '').trim();
      const b = (newVal || '').trim();
      if (a !== b) {
        diffList.push({ label, before: a || '(ว่าง)', after: b || '(ว่าง)' });
      }
    };

    checkText('ข้อที่ / ลำดับ', record.itemNo, builtCandidate.itemNo);
    checkText('ชื่อโครงการ / กิจกรรม', record.title, builtCandidate.title);
    checkText('โครงการหลัก', record.parentTitle, builtCandidate.parentTitle);
    checkText('หน่วยงาน / กลุ่มงาน', record.unitName, builtCandidate.unitName);
    checkText('หมวดงบประมาณ', record.budgetSection, builtCandidate.budgetSection);
    checkText('หมวดหมู่ค่าใช้จ่าย', record.category, builtCandidate.category);

    if (round2(record.plannedAmount || 0) !== round2(builtCandidate.plannedAmount)) {
      diffList.push({
        label: 'งบประมาณ (บาท)',
        before: `฿${formatCurrencyTHB(record.plannedAmount || 0, true)}`,
        after: `฿${formatCurrencyTHB(builtCandidate.plannedAmount, true)}`,
      });
    }
    if (round2(record.disbursedAmount || 0) !== round2(builtCandidate.disbursedAmount)) {
      diffList.push({
        label: 'เบิกจ่ายจริง (บาท)',
        before: `฿${formatCurrencyTHB(record.disbursedAmount || 0, true)}`,
        after: `฿${formatCurrencyTHB(builtCandidate.disbursedAmount, true)}`,
      });
    }

    checkText('สถานะการดำเนินงาน', record.status, builtCandidate.status);
    checkText('ขั้นตอนติดตาม/ความก้าวหน้า', oldResolved.stage, builtCandidate.trackingStage);
    checkText('ระดับความเร่งด่วน', oldResolved.riskLevel, builtCandidate.riskLevel);
    checkText('สถานะปัจจุบัน (ขออนุมัติ)', record.approvalStatus, builtCandidate.approvalStatus);
    checkText('ไตรมาสเป้าหมาย', record.targetQuarter, builtCandidate.targetQuarter);
    checkText('วันที่รับเรื่อง', record.receivedDate, builtCandidate.receivedDate);
    checkText('กำหนดการดำเนินงาน', record.scheduleText, builtCandidate.scheduleText);
    checkText('สถานที่', record.venue, builtCandidate.venue);
    checkText('กลุ่มเป้าหมาย', record.targetGroup, builtCandidate.targetGroup);
    checkText('ประเด็นสำคัญ', record.keyIssue, builtCandidate.keyIssue);
    checkText('ขั้นตอนต่อไป', record.nextStep, builtCandidate.nextStep);
    checkText('ข้อสั่งการผู้บริหาร', record.executiveNote, builtCandidate.executiveNote);
    checkText('สรุปผลดำเนินงาน', record.outcomeSummary, builtCandidate.outcomeSummary);
    checkText('เอกสารอ้างอิง', record.documentRef, builtCandidate.documentRef);

    const oldDone = Boolean(
      record.isCompleted ||
        record.status === 'ดำเนินการเรียบร้อยแล้ว' ||
        record.status === 'เบิกจ่ายแล้ว'
    );
    if (oldDone !== Boolean(builtCandidate.isCompleted)) {
      diffList.push({
        label: 'สถานะแล้วเสร็จ',
        before: oldDone ? 'ดำเนินการเรียบร้อยแล้ว' : 'ยังไม่แล้วเสร็จ',
        after: builtCandidate.isCompleted ? 'ดำเนินการเรียบร้อยแล้ว' : 'ยังไม่แล้วเสร็จ',
      });
    }

    return diffList;
  }, [builtCandidate, record]);

  if (!isOpen || !record || !builtCandidate) return null;

  const handleStageSelectChange = (nextStage: ProjectTrackingStage) => {
    setTrackingStage(nextStage);
    if (nextStage === 'เสร็จสมบูรณ์') {
      setStatus('ดำเนินการเรียบร้อยแล้ว');
      setIsCompleted(true);
    } else if (nextStage === 'ชะลอ/ยกเลิก') {
      setStatus('ชะลอ/ยกเลิก');
      setIsCompleted(false);
    } else if (status === 'ดำเนินการเรียบร้อยแล้ว' || status === 'ชะลอ/ยกเลิก') {
      setStatus('อยู่ระหว่างดำเนินการ');
      setIsCompleted(false);
    }
  };

  const handleStatusSelectChange = (nextStatus: RecordStatus) => {
    setStatus(nextStatus);
    if (nextStatus === 'ดำเนินการเรียบร้อยแล้ว' || nextStatus === 'เบิกจ่ายแล้ว') {
      setIsCompleted(true);
      setTrackingStage('เสร็จสมบูรณ์');
    } else if (nextStatus === 'ชะลอ/ยกเลิก') {
      setIsCompleted(false);
      setTrackingStage('ชะลอ/ยกเลิก');
    } else {
      setIsCompleted(false);
    }
  };

  const handleProceedToConfirm = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      setErrorMsg('กรุณาระบุชื่อโครงการ / รายการงบประมาณ');
      return;
    }
    if (!Number.isFinite(parsedPlanned) || parsedPlanned < 0) {
      setErrorMsg('กรุณาระบุจำนวนเงินงบประมาณเป็นตัวเลขตั้งแต่ 0 ขึ้นไป');
      return;
    }
    if (!Number.isFinite(parsedDisbursed) || parsedDisbursed < 0) {
      setErrorMsg('กรุณาระบุจำนวนเงินเบิกจ่ายเป็นตัวเลขตั้งแต่ 0 ขึ้นไป');
      return;
    }
    setErrorMsg(null);
    setStep('confirm');
  };

  const handleFinalConfirm = async () => {
    await onConfirmSave(builtCandidate, record);
  };

  return (
    <div
      className="no-print fixed inset-0 z-[55] flex items-end justify-center bg-slate-950/60 p-0 backdrop-blur-[1px] sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="edit-record-modal-title"
      onClick={() => {
        if (!isSaving) onClose();
      }}
    >
      <div
        className="flex max-h-[94vh] w-full max-w-3xl flex-col overflow-hidden rounded-t-2xl border border-slate-200 bg-white shadow-2xl sm:rounded-xl dark:border-slate-700 dark:bg-slate-900"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 px-5 py-4 dark:border-slate-800">
          <div className="flex items-start gap-3 min-w-0">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-blue-200 bg-blue-50 text-blue-700 dark:border-blue-900/60 dark:bg-blue-950/50 dark:text-blue-300">
              <PencilLine className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h2
                id="edit-record-modal-title"
                className="text-base font-bold text-slate-900 dark:text-white"
              >
                {step === 'edit' ? 'แก้ไขข้อมูลแผนงานและงบประมาณ' : 'ตรวจสอบและยืนยันการแก้ไขข้อมูล'}
              </h2>
              <p className="mt-0.5 truncate text-xs text-slate-600 dark:text-slate-300">
                {record.itemNo ? `ที่ ${record.itemNo} · ` : ''}
                {record.title}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={isSaving}
            aria-label="ปิดหน้าต่างแก้ไข"
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 disabled:opacity-50 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Google Sheet Two-Way Link Status Banner */}
        <div className="border-b border-slate-200 bg-slate-50/70 px-5 py-2.5 text-xs dark:border-slate-800 dark:bg-slate-950/50">
          {connection?.appsScriptUrl ? (
            <div className="flex flex-wrap items-center justify-between gap-2 text-emerald-800 dark:text-emerald-300">
              <span className="inline-flex items-center gap-1.5 font-medium">
                <Radio className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                เชื่อมต่อ Google Sheet &ldquo;{connection.spreadsheetTitle}&rdquo; —
                เมื่อยืนยันการแก้ไขจะอัปเดตไปยัง Google Sheet ทันที
              </span>
              {connection.tabName && (
                <span className="font-mono-num text-[11px] text-emerald-700 dark:text-emerald-300">
                  แท็บ: {connection.tabName}
                </span>
              )}
            </div>
          ) : connection ? (
            <div className="flex flex-wrap items-center justify-between gap-2 text-amber-800 dark:text-amber-300">
              <span className="inline-flex items-center gap-1.5">
                <FileSpreadsheet className="h-3.5 w-3.5 shrink-0" />
                เชื่อมต่อ &ldquo;{connection.spreadsheetTitle}&rdquo; (โหมดอ่านอย่างเดียว — ยังไม่พบ
                Apps Script URL สำหรับเขียนกลับอัตโนมัติ)
              </span>
              <button
                type="button"
                onClick={onOpenSheetsSetup}
                className="rounded-md border border-amber-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-amber-900 hover:bg-amber-50 dark:border-amber-800 dark:bg-slate-800 dark:text-amber-200"
              >
                ตั้งค่าเขียนกลับ Sheet
              </button>
            </div>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-2 text-slate-600 dark:text-slate-300">
              <span>ยังไม่ได้เชื่อมต่อ Google Sheet (การแก้ไขจะถูกบันทึกในระบบทันที)</span>
              <button
                type="button"
                onClick={onOpenSheetsSetup}
                className="rounded-md border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                เชื่อม Google Sheet
              </button>
            </div>
          )}
        </div>

        {step === 'edit' ? (
          <form onSubmit={handleProceedToConfirm} className="flex flex-1 flex-col overflow-hidden">
            <div className="flex-1 space-y-5 overflow-y-auto p-5 text-xs">
              {errorMsg && (
                <div className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-red-800 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-200">
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  <span>{errorMsg}</span>
                </div>
              )}

              {/* Section 1: Project Identity & Unit */}
              <div className="space-y-3">
                <div className="text-[11px] font-bold tracking-wide text-slate-500 uppercase dark:text-slate-400">
                  1. ข้อมูลโครงการและหน่วยงานรับผิดชอบ
                </div>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
                  <div className="sm:col-span-3">
                    <label
                      htmlFor="edit-item-no"
                      className="block font-medium text-slate-700 dark:text-slate-200"
                    >
                      ที่ / ลำดับข้อ
                    </label>
                    <input
                      id="edit-item-no"
                      type="text"
                      value={itemNo}
                      onChange={(e) => setItemNo(e.target.value)}
                      placeholder="เช่น 1 หรือ 3.1"
                      className="mt-1 min-h-[38px] w-full rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                    />
                  </div>
                  <div className="sm:col-span-9">
                    <label
                      htmlFor="edit-title"
                      className="block font-medium text-slate-700 dark:text-slate-200"
                    >
                      ชื่อแผนงาน / โครงการ / กิจกรรม <span className="text-red-500">*</span>
                    </label>
                    <input
                      id="edit-title"
                      type="text"
                      required
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      className="mt-1 min-h-[38px] w-full rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div>
                    <label
                      htmlFor="edit-unit"
                      className="block font-medium text-slate-700 dark:text-slate-200"
                    >
                      กลุ่มงาน / หน่วยงาน
                    </label>
                    <select
                      id="edit-unit"
                      value={unitId}
                      onChange={(e) => setUnitId(e.target.value)}
                      className="mt-1 min-h-[38px] w-full rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                    >
                      {units.map((u) => (
                        <option key={u.id} value={u.id}>
                          {u.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor="edit-budget-section"
                      className="block font-medium text-slate-700 dark:text-slate-200"
                    >
                      หมวดงบประมาณ
                    </label>
                    <select
                      id="edit-budget-section"
                      value={budgetSection}
                      onChange={(e) => setBudgetSection(e.target.value)}
                      className="mt-1 min-h-[38px] w-full rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                    >
                      {BUDGET_SECTIONS.map((sec) => (
                        <option key={sec} value={sec}>
                          {sec}
                        </option>
                      ))}
                      {!BUDGET_SECTIONS.includes(
                        budgetSection as (typeof BUDGET_SECTIONS)[number]
                      ) &&
                        budgetSection && <option value={budgetSection}>{budgetSection}</option>}
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor="edit-category"
                      className="block font-medium text-slate-700 dark:text-slate-200"
                    >
                      ประเภทรายจ่าย
                    </label>
                    <select
                      id="edit-category"
                      value={category}
                      onChange={(e) => setCategory(e.target.value as ExpenseCategory)}
                      className="mt-1 min-h-[38px] w-full rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                    >
                      {EXPENSE_CATEGORIES.map((c) => (
                        <option key={c.name} value={c.name}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>

              {/* Section 2: Financial Amounts */}
              <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/60 p-4 dark:border-slate-800 dark:bg-slate-950/40">
                <div className="text-[11px] font-bold tracking-wide text-slate-500 uppercase dark:text-slate-400">
                  2. วงเงินงบประมาณและการเบิกจ่าย
                </div>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div>
                    <label
                      htmlFor="edit-planned"
                      className="block font-medium text-slate-700 dark:text-slate-200"
                    >
                      งบประมาณ (บาท)
                    </label>
                    <input
                      id="edit-planned"
                      type="number"
                      min="0"
                      step="0.01"
                      value={plannedInput}
                      onChange={(e) => setPlannedInput(e.target.value)}
                      className="mt-1 min-h-[38px] w-full rounded-lg border border-slate-300 bg-white px-3 font-mono-num text-xs font-semibold text-blue-700 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-blue-300"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="edit-disbursed"
                      className="block font-medium text-slate-700 dark:text-slate-200"
                    >
                      เบิกจ่ายจริง (บาท)
                    </label>
                    <input
                      id="edit-disbursed"
                      type="number"
                      min="0"
                      step="0.01"
                      value={disbursedInput}
                      onChange={(e) => setDisbursedInput(e.target.value)}
                      className="mt-1 min-h-[38px] w-full rounded-lg border border-slate-300 bg-white px-3 font-mono-num text-xs font-semibold text-rose-600 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-rose-300"
                    />
                  </div>
                  <div>
                    <div className="block font-medium text-slate-700 dark:text-slate-200">
                      คงเหลือคำนวณอัตโนมัติ
                    </div>
                    <div
                      className={`mt-1 flex min-h-[38px] items-center justify-between rounded-lg border px-3 font-mono-num text-xs font-bold ${
                        liveRemaining < 0
                          ? 'border-red-300 bg-red-50 text-red-700 dark:border-red-800 dark:bg-red-950/50 dark:text-red-300'
                          : 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300'
                      }`}
                    >
                      <span>฿{formatCurrencyTHB(liveRemaining, true)}</span>
                      {liveRemaining < 0 && <span className="text-[10px]">เกินงบ</span>}
                    </div>
                  </div>
                </div>
              </div>

              {/* Section 3: Status, Stage, Risk, Schedule */}
              <div className="space-y-3">
                <div className="text-[11px] font-bold tracking-wide text-slate-500 uppercase dark:text-slate-400">
                  3. ขั้นตอนติดตาม สถานะ และกำหนดการ
                </div>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div>
                    <label
                      htmlFor="edit-stage"
                      className="block font-medium text-slate-700 dark:text-slate-200"
                    >
                      ขั้นตอนติดตาม/ความก้าวหน้า
                    </label>
                    <select
                      id="edit-stage"
                      value={trackingStage}
                      onChange={(e) =>
                        handleStageSelectChange(e.target.value as ProjectTrackingStage)
                      }
                      className="mt-1 min-h-[38px] w-full rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                    >
                      {PROJECT_TRACKING_STAGES.map((s) => (
                        <option key={s.stage} value={s.stage}>
                          {s.shortLabel}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor="edit-risk"
                      className="block font-medium text-slate-700 dark:text-slate-200"
                    >
                      ระดับความเร่งด่วน
                    </label>
                    <select
                      id="edit-risk"
                      value={riskLevel}
                      onChange={(e) => setRiskLevel(e.target.value as ProjectRiskLevel)}
                      className="mt-1 min-h-[38px] w-full rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                    >
                      {PROJECT_RISK_LEVELS.map((lvl) => (
                        <option key={lvl} value={lvl}>
                          {lvl}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor="edit-status"
                      className="block font-medium text-slate-700 dark:text-slate-200"
                    >
                      สถานะการดำเนินงาน
                    </label>
                    <select
                      id="edit-status"
                      value={status}
                      onChange={(e) => handleStatusSelectChange(e.target.value as RecordStatus)}
                      className="mt-1 min-h-[38px] w-full rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                    >
                      {RECORD_STATUS_OPTIONS.map((st) => (
                        <option key={st} value={st}>
                          {st}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div>
                    <label
                      htmlFor="edit-approval"
                      className="block font-medium text-slate-700 dark:text-slate-200"
                    >
                      สถานะปัจจุบัน (ขออนุมัติ)
                    </label>
                    <input
                      id="edit-approval"
                      type="text"
                      list="approval-status-suggestions"
                      value={approvalStatus}
                      onChange={(e) => setApprovalStatus(e.target.value)}
                      placeholder="เช่น ตรวจสอบภายใน / เสนอ อพช."
                      className="mt-1 min-h-[38px] w-full rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                    />
                    <datalist id="approval-status-suggestions">
                      {APPROVAL_STATUS_OPTIONS.map((opt) => (
                        <option key={opt} value={opt} />
                      ))}
                    </datalist>
                  </div>

                  <div>
                    <label
                      htmlFor="edit-quarter"
                      className="block font-medium text-slate-700 dark:text-slate-200"
                    >
                      ไตรมาสเป้าหมาย
                    </label>
                    <select
                      id="edit-quarter"
                      value={targetQuarter}
                      onChange={(e) => setTargetQuarter(e.target.value)}
                      className="mt-1 min-h-[38px] w-full rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                    >
                      <option value="">ไม่ระบุไตรมาส</option>
                      {TARGET_QUARTER_OPTIONS.map((q) => (
                        <option key={q.value} value={q.value}>
                          {q.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor="edit-received-date"
                      className="block font-medium text-slate-700 dark:text-slate-200"
                    >
                      วันที่รับเรื่อง
                    </label>
                    <input
                      id="edit-received-date"
                      type="text"
                      value={receivedDate}
                      onChange={(e) => setReceivedDate(e.target.value)}
                      placeholder="เช่น 19.10.69"
                      className="mt-1 min-h-[38px] w-full rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div>
                    <label
                      htmlFor="edit-schedule"
                      className="block font-medium text-slate-700 dark:text-slate-200"
                    >
                      กำหนดดำเนินการ
                    </label>
                    <input
                      id="edit-schedule"
                      type="text"
                      value={scheduleText}
                      onChange={(e) => setScheduleText(e.target.value)}
                      placeholder="วัน/เดือน/ปี หรือช่วงเวลา"
                      className="mt-1 min-h-[38px] w-full rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="edit-venue"
                      className="block font-medium text-slate-700 dark:text-slate-200"
                    >
                      สถานที่ดำเนินการ
                    </label>
                    <input
                      id="edit-venue"
                      type="text"
                      value={venue}
                      onChange={(e) => setVenue(e.target.value)}
                      className="mt-1 min-h-[38px] w-full rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="edit-target-group"
                      className="block font-medium text-slate-700 dark:text-slate-200"
                    >
                      กลุ่มเป้าหมาย
                    </label>
                    <input
                      id="edit-target-group"
                      type="text"
                      value={targetGroup}
                      onChange={(e) => setTargetGroup(e.target.value)}
                      className="mt-1 min-h-[38px] w-full rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                    />
                  </div>
                </div>
              </div>

              {/* Section 4: Issues, Next Steps, Executive Notes */}
              <div className="space-y-3">
                <div className="text-[11px] font-bold tracking-wide text-slate-500 uppercase dark:text-slate-400">
                  4. ประเด็นสำคัญ ขั้นตอนต่อไป และข้อสั่งการผู้บริหาร
                </div>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="edit-key-issue"
                      className="block font-medium text-slate-700 dark:text-slate-200"
                    >
                      ประเด็นสำคัญ / อุปสรรค
                    </label>
                    <textarea
                      id="edit-key-issue"
                      rows={2}
                      value={keyIssue}
                      onChange={(e) => setKeyIssue(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="edit-next-step"
                      className="block font-medium text-slate-700 dark:text-slate-200"
                    >
                      ขั้นตอนต่อไป
                    </label>
                    <textarea
                      id="edit-next-step"
                      rows={2}
                      value={nextStep}
                      onChange={(e) => setNextStep(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="edit-exec-note"
                      className="block font-medium text-slate-700 dark:text-slate-200"
                    >
                      ข้อสั่งการผู้บริหาร
                    </label>
                    <textarea
                      id="edit-exec-note"
                      rows={2}
                      value={executiveNote}
                      onChange={(e) => setExecutiveNote(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="edit-outcome"
                      className="block font-medium text-slate-700 dark:text-slate-200"
                    >
                      สรุปผลการดำเนินงาน / หมายเหตุ
                    </label>
                    <textarea
                      id="edit-outcome"
                      rows={2}
                      value={outcomeSummary}
                      onChange={(e) => setOutcomeSummary(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:items-end">
                  <div>
                    <label
                      htmlFor="edit-doc-ref"
                      className="block font-medium text-slate-700 dark:text-slate-200"
                    >
                      เอกสารอ้างอิง / URL
                    </label>
                    <input
                      id="edit-doc-ref"
                      type="text"
                      value={documentRef}
                      onChange={(e) => setDocumentRef(e.target.value)}
                      placeholder="URL หรือเลขที่หนังสืออ้างอิง"
                      className="mt-1 min-h-[38px] w-full rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                    />
                  </div>
                  <label className="flex min-h-[38px] cursor-pointer items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 font-medium text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100">
                    <span>ทำเครื่องหมายว่า &ldquo;ดำเนินการเรียบร้อยแล้ว&rdquo;</span>
                    <input
                      type="checkbox"
                      checked={isCompleted}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        setIsCompleted(checked);
                        if (checked) {
                          setStatus('ดำเนินการเรียบร้อยแล้ว');
                          setTrackingStage('เสร็จสมบูรณ์');
                        } else if (status === 'ดำเนินการเรียบร้อยแล้ว') {
                          setStatus('อยู่ระหว่างดำเนินการ');
                        }
                      }}
                      className="h-4 w-4 rounded border-slate-300 text-teal-600 focus:ring-teal-500"
                    />
                  </label>
                </div>
              </div>
            </div>

            {/* Footer */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-slate-50/70 px-5 py-3.5 dark:border-slate-800 dark:bg-slate-950/60">
              <div className="text-[11px] text-slate-600 dark:text-slate-300">
                {changes.length > 0
                  ? `แก้ไขแล้ว ${changes.length} รายการข้อมูล`
                  : 'ยังไม่มีการเปลี่ยนแปลงข้อมูล'}
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="min-h-[38px] rounded-lg border border-slate-300 bg-white px-4 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-blue-700"
                >
                  ตรวจสอบและยืนยันการแก้ไข
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </form>
        ) : (
          /* Step 2: Explicit Confirmation & Immediate Google Sheet Update Summary */
          <div className="flex flex-1 flex-col overflow-hidden">
            <div className="flex-1 space-y-4 overflow-y-auto p-5 text-xs">
              <div className="flex items-start gap-3 rounded-xl border border-blue-200 bg-blue-50/70 p-4 dark:border-blue-900/60 dark:bg-blue-950/30">
                <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-blue-600 dark:text-blue-400" />
                <div>
                  <div className="font-bold text-slate-900 dark:text-white">
                    ยืนยันการเปลี่ยนแปลงข้อมูลโครงการ
                  </div>
                  <p className="mt-1 leading-relaxed text-slate-700 dark:text-slate-200">
                    {connection?.appsScriptUrl
                      ? `เมื่อกดยืนยัน ระบบจะบันทึกข้อมูลในหน้าเว็บและส่งข้อมูลที่แก้ไขไปยัง Google Sheet "${connection.spreadsheetTitle}" ทันที`
                      : connection
                        ? `เมื่อกดยืนยัน ระบบจะอัปเดตข้อมูลบนหน้าเว็บทันที (เชื่อมต่อ "${connection.spreadsheetTitle}" แบบอ่านอย่างเดียว — สามารถตั้งค่า Apps Script URL เพื่อเขียนกลับชีตอัตโนมัติได้)`
                        : 'เมื่อกดยืนยัน ระบบจะอัปเดตข้อมูลและคำนวณยอดงบประมาณทั้งหมดบนหน้าเว็บทันที'}
                  </p>
                </div>
              </div>

              {changes.length === 0 ? (
                <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-8 text-center text-slate-600 dark:border-slate-800 dark:bg-slate-950/40 dark:text-slate-300">
                  ไม่พบข้อมูลที่เปลี่ยนแปลงจากค่าเดิม หากต้องการแก้ไขให้กด &ldquo;กลับไปแก้ไข&rdquo;
                </div>
              ) : (
                <div className="overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800">
                  <div className="border-b border-slate-200 bg-slate-50 px-4 py-2.5 text-[11px] font-bold text-slate-700 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-200">
                    สรุปรายการที่แก้ไขเปลี่ยนแปลง ({changes.length} หัวข้อ)
                  </div>
                  <div className="divide-y divide-slate-100 dark:divide-slate-800">
                    {changes.map((c, idx) => (
                      <div
                        key={idx}
                        className="grid grid-cols-1 gap-1 px-4 py-2.5 sm:grid-cols-12 sm:items-center sm:gap-3"
                      >
                        <div className="font-semibold text-slate-800 sm:col-span-4 dark:text-slate-100">
                          {c.label}
                        </div>
                        <div className="text-slate-500 line-through sm:col-span-4 dark:text-slate-400 break-words">
                          {c.before}
                        </div>
                        <div className="font-semibold text-blue-700 sm:col-span-4 dark:text-blue-300 break-words">
                          → {c.after}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-slate-50/70 px-5 py-3.5 dark:border-slate-800 dark:bg-slate-950/60">
              <button
                type="button"
                disabled={isSaving}
                onClick={() => setStep('edit')}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-4 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                กลับไปแก้ไข
              </button>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={isSaving}
                  onClick={onClose}
                  className="min-h-[38px] rounded-lg border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  ยกเลิก
                </button>
                <button
                  type="button"
                  disabled={isSaving}
                  onClick={handleFinalConfirm}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
                >
                  <Save className="h-3.5 w-3.5" />
                  {isSaving
                    ? 'กำลังบันทึกและอัปเดต Google Sheet...'
                    : connection?.appsScriptUrl
                      ? 'ยืนยันบันทึกและอัปเดต Google Sheet ทันที'
                      : 'ยืนยันบันทึกการแก้ไข'}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
