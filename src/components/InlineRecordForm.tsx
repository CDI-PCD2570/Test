import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  Building2,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  FileText,
  Link2,
  Plus,
  Receipt,
  ShieldCheck,
  X,
} from 'lucide-react';
import {
  APPROVAL_STATUS_OPTIONS,
  BUDGET_SECTIONS,
  BudgetRecord,
  DepartmentUnit,
  EXPENSE_CATEGORIES,
  ExpenseCategory,
  FiscalYear,
  OUTPUT_GROUPS,
  RECORD_STATUS_OPTIONS,
  RecordStatus,
  RecordType,
  TARGET_QUARTER_OPTIONS,
} from '../types/budget';

interface InlineRecordFormProps {
  fiscalYear: FiscalYear;
  selectedUnitId: string;
  units: DepartmentUnit[];
  editingRecord: BudgetRecord | null;
  existingCount: number;
  onCancelEdit: () => void;
  onSaveRecord: (
    payload: Omit<BudgetRecord, 'id' | 'updatedAt' | 'unitName'> & { id?: string }
  ) => void;
  onAddUnit: (unit: { code: string; name: string; division: string }) => void;
}

const INPUT_CLASS =
  'mt-1.5 min-h-[40px] w-full rounded-lg border border-slate-300 bg-white px-3 text-xs sm:text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:placeholder:text-slate-400 dark:focus:border-blue-400';

export const InlineRecordForm: React.FC<InlineRecordFormProps> = ({
  fiscalYear,
  selectedUnitId,
  units,
  editingRecord,
  existingCount,
  onCancelEdit,
  onSaveRecord,
  onAddUnit,
}) => {
  const [recordType, setRecordType] = useState<RecordType>('งบจัดสรร / แผนงบ');
  const [unitId, setUnitId] = useState<string>(
    selectedUnitId !== 'ALL' ? selectedUnitId : units[0]?.id || 'unit-01'
  );
  const [budgetSection, setBudgetSection] = useState<string>(BUDGET_SECTIONS[0]);
  const [outputName, setOutputName] = useState<string>(OUTPUT_GROUPS[0]);
  const [itemNo, setItemNo] = useState<string>('');
  const [parentTitle, setParentTitle] = useState<string>('');
  const [title, setTitle] = useState<string>('');
  const [amountInput, setAmountInput] = useState<string>('');
  const [actionDate, setActionDate] = useState<string>(new Date().toISOString().slice(0, 10));
  const [category, setCategory] = useState<ExpenseCategory>(EXPENSE_CATEGORIES[1].name);
  const [status, setStatus] = useState<RecordStatus>('วางแผน / รอดำเนินการ');
  const [isCompleted, setIsCompleted] = useState<boolean>(false);
  const [approvalStatus, setApprovalStatus] = useState<string>(APPROVAL_STATUS_OPTIONS[0]);
  const [sentFromPlanDate, setSentFromPlanDate] = useState<string>('');
  const [targetQuarter, setTargetQuarter] = useState<string>('1');
  const [scheduleText, setScheduleText] = useState<string>('');
  const [venue, setVenue] = useState<string>('');
  const [targetGroup, setTargetGroup] = useState<string>('');
  const [outcomeSummary, setOutcomeSummary] = useState<string>('');
  const [documentRef, setDocumentRef] = useState<string>('');
  const [showDetails, setShowDetails] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const [showAddUnit, setShowAddUnit] = useState(false);
  const [newUnitName, setNewUnitName] = useState('');

  useEffect(() => {
    setError(null);
    if (editingRecord) {
      setRecordType(editingRecord.recordType);
      setUnitId(editingRecord.unitId);
      setBudgetSection(editingRecord.budgetSection || BUDGET_SECTIONS[0]);
      setOutputName(editingRecord.outputName || OUTPUT_GROUPS[0]);
      setItemNo(editingRecord.itemNo || '');
      setParentTitle(editingRecord.parentTitle || '');
      setTitle(editingRecord.title);
      const amt =
        editingRecord.recordType === 'งบจัดสรร / แผนงบ'
          ? editingRecord.plannedAmount
          : editingRecord.disbursedAmount || editingRecord.plannedAmount;
      setAmountInput(amt > 0 ? String(amt) : '');
      setActionDate(editingRecord.actionDate);
      setCategory(editingRecord.category);
      setStatus(editingRecord.status);
      setIsCompleted(
        Boolean(
          editingRecord.isCompleted ||
            editingRecord.status === 'ดำเนินการเรียบร้อยแล้ว' ||
            editingRecord.status === 'เบิกจ่ายแล้ว'
        )
      );
      setApprovalStatus(editingRecord.approvalStatus || APPROVAL_STATUS_OPTIONS[0]);
      setSentFromPlanDate(editingRecord.sentFromPlanDate || '');
      setTargetQuarter(editingRecord.targetQuarter || '1');
      setScheduleText(editingRecord.scheduleText || '');
      setVenue(editingRecord.venue || '');
      setTargetGroup(editingRecord.targetGroup || '');
      setOutcomeSummary(editingRecord.outcomeSummary || editingRecord.note || '');
      setDocumentRef(editingRecord.documentRef);
      setShowDetails(
        Boolean(
          editingRecord.venue ||
            editingRecord.scheduleText ||
            editingRecord.targetGroup ||
            editingRecord.outcomeSummary ||
            editingRecord.sentFromPlanDate ||
            editingRecord.parentTitle
        )
      );
    } else if (selectedUnitId !== 'ALL') {
      setUnitId(selectedUnitId);
    }
  }, [editingRecord, selectedUnitId]);

  const handleRecordTypeChange = (nextType: RecordType) => {
    setRecordType(nextType);
    if (!editingRecord) {
      if (nextType === 'เบิกจ่ายจริง') {
        setStatus('เบิกจ่ายแล้ว');
        setIsCompleted(true);
      } else {
        setStatus('วางแผน / รอดำเนินการ');
        setIsCompleted(false);
      }
    }
  };

  const handleStatusChange = (nextStatus: RecordStatus) => {
    setStatus(nextStatus);
    if (nextStatus === 'ดำเนินการเรียบร้อยแล้ว' || nextStatus === 'เบิกจ่ายแล้ว') {
      setIsCompleted(true);
    } else {
      setIsCompleted(false);
    }
  };

  const handleToggleCompleted = (checked: boolean) => {
    setIsCompleted(checked);
    if (checked) {
      setStatus(recordType === 'เบิกจ่ายจริง' ? 'เบิกจ่ายแล้ว' : 'ดำเนินการเรียบร้อยแล้ว');
    } else if (status === 'ดำเนินการเรียบร้อยแล้ว' || status === 'เบิกจ่ายแล้ว') {
      setStatus('อยู่ระหว่างดำเนินการ');
    }
  };

  const handleCreateUnitInline = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newUnitName.trim()) return;
    onAddUnit({
      code: String(units.length + 1).padStart(2, '0'),
      name: newUnitName.trim(),
      division: 'หน่วยงานในสังกัด',
    });
    setNewUnitName('');
    setShowAddUnit(false);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const parsedAmount = parseFloat(amountInput);
    if (Number.isNaN(parsedAmount) || parsedAmount <= 0) {
      setError('กรุณาระบุจำนวนเงินงบประมาณที่มากกว่า 0 บาท');
      return;
    }
    if (!title.trim()) {
      setError('กรุณาระบุชื่อโครงการ หรือกิจกรรมตามแผน');
      return;
    }

    const planCode =
      editingRecord?.planCode ||
      `${budgetSection === 'งบฝึกอบรม' ? 'TRN' : 'OPR'}-${fiscalYear}-${itemNo.trim() || String(existingCount + 1).padStart(3, '0')}`;

    const plannedAmt =
      recordType === 'งบจัดสรร / แผนงบ'
        ? parsedAmount
        : editingRecord?.plannedAmount || 0;
    const disbursedAmt =
      recordType === 'เบิกจ่ายจริง' || isCompleted ? parsedAmount : 0;

    onSaveRecord({
      id: editingRecord?.id,
      fiscalYear,
      unitId,
      planCode,
      title: title.trim(),
      category,
      recordType,
      plannedAmount: plannedAmt,
      disbursedAmount: disbursedAmt,
      status,
      actionDate,
      documentRef: documentRef.trim(),
      note: outcomeSummary.trim(),
      budgetSection,
      outputName,
      itemNo: itemNo.trim(),
      parentTitle: parentTitle.trim(),
      venue: venue.trim(),
      isCompleted,
      approvalStatus,
      sentFromPlanDate: sentFromPlanDate.trim(),
      targetQuarter,
      scheduleText: scheduleText.trim(),
      targetGroup: targetGroup.trim(),
      outcomeSummary: outcomeSummary.trim(),
    });

    if (!editingRecord) {
      setItemNo('');
      setParentTitle('');
      setAmountInput('');
      setTitle('');
      setVenue('');
      setScheduleText('');
      setTargetGroup('');
      setOutcomeSummary('');
      setDocumentRef('');
      setSentFromPlanDate('');
    }
  };

  return (
    <section className="flex flex-col rounded-xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
      {/* Card Header */}
      <div className="flex items-center justify-between gap-2 pb-4">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-blue-600 dark:bg-blue-950/60 dark:text-blue-400">
            <Plus className="h-4 w-4" />
          </div>
          <h2 className="truncate text-sm font-semibold text-slate-900 sm:text-base dark:text-white">
            {editingRecord ? 'แก้ไขโครงการ / รายการเบิกจ่าย' : 'บันทึกโครงการ / กิจกรรมตามแผน'}
          </h2>
        </div>

        {editingRecord ? (
          <button
            type="button"
            onClick={onCancelEdit}
            className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            <X className="h-3.5 w-3.5" />
            ยกเลิก
          </button>
        ) : (
          <span className="inline-flex items-center gap-1 text-[11px] text-slate-600 whitespace-nowrap shrink-0 dark:text-slate-300">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
            ยืนยันก่อนซิงค์
          </span>
        )}
      </div>

      <form onSubmit={handleSubmit} className="flex flex-1 flex-col space-y-3">
        {/* Record Type Segmented Selector */}
        <div>
          <label className="block text-xs font-medium text-slate-700 dark:text-slate-200">
            ประเภทรายการ
          </label>
          <div className="mt-1.5 grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => handleRecordTypeChange('งบจัดสรร / แผนงบ')}
              className={`flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                recordType === 'งบจัดสรร / แผนงบ'
                  ? 'border-blue-600 bg-blue-50 text-blue-700 dark:border-blue-500 dark:bg-blue-950/60 dark:text-blue-300'
                  : 'border-slate-200 bg-slate-50/70 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-300 dark:hover:bg-slate-800'
              }`}
            >
              <FileText className="h-3.5 w-3.5 shrink-0" />
              แผนโครงการ / งบจัดสรร
            </button>
            <button
              type="button"
              onClick={() => handleRecordTypeChange('เบิกจ่ายจริง')}
              className={`flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                recordType === 'เบิกจ่ายจริง'
                  ? 'border-rose-500 bg-rose-50 text-rose-700 dark:border-rose-500 dark:bg-rose-950/50 dark:text-rose-300'
                  : 'border-slate-200 bg-slate-50/70 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-300 dark:hover:bg-slate-800'
              }`}
            >
              <Receipt className="h-3.5 w-3.5 shrink-0" />
              ดำเนินการ / เบิกจ่ายจริง
            </button>
          </div>
        </div>

        {/* Unit Selector */}
        <div>
          <div className="flex items-center justify-between">
            <label
              htmlFor="inline-unit-select"
              className="flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-200"
            >
              <Building2 className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
              กลุ่มงาน / หน่วยงานรับผิดชอบ
            </label>
            <button
              type="button"
              onClick={() => setShowAddUnit((v) => !v)}
              className="text-[11px] font-medium text-blue-600 hover:underline dark:text-blue-400"
            >
              {showAddUnit ? 'ปิด' : '+ เพิ่มกลุ่มงาน'}
            </button>
          </div>

          {showAddUnit ? (
            <div className="mt-1.5 flex gap-2">
              <input
                type="text"
                value={newUnitName}
                onChange={(e) => setNewUnitName(e.target.value)}
                placeholder="ชื่อกลุ่มงาน/หน่วยงานใหม่..."
                className="min-h-[40px] flex-1 rounded-lg border border-blue-300 bg-white px-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none dark:border-blue-700 dark:bg-slate-800 dark:text-white dark:placeholder:text-slate-400"
              />
              <button
                type="button"
                onClick={handleCreateUnitInline}
                className="min-h-[40px] rounded-lg bg-blue-600 px-3 text-xs font-medium text-white hover:bg-blue-700"
              >
                เพิ่ม
              </button>
            </div>
          ) : (
            <select
              id="inline-unit-select"
              value={unitId}
              onChange={(e) => setUnitId(e.target.value)}
              className={INPUT_CLASS}
            >
              {units.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name}
                </option>
              ))}
            </select>
          )}
        </div>

        {/* Budget Section & Output */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label
              htmlFor="inline-budget-section"
              className="block text-xs font-medium text-slate-700 dark:text-slate-200"
            >
              หมวดงบ (งบดำเนินงาน / ฝึกอบรม)
            </label>
            <select
              id="inline-budget-section"
              value={budgetSection}
              onChange={(e) => setBudgetSection(e.target.value)}
              className={INPUT_CLASS}
            >
              {BUDGET_SECTIONS.map((sec) => (
                <option key={sec} value={sec}>
                  {sec}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="inline-target-quarter"
              className="block text-xs font-medium text-slate-700 dark:text-slate-200"
            >
              ดำเนินการไตรมาส
            </label>
            <select
              id="inline-target-quarter"
              value={targetQuarter}
              onChange={(e) => setTargetQuarter(e.target.value)}
              className={INPUT_CLASS}
            >
              {TARGET_QUARTER_OPTIONS.map((q) => (
                <option key={q.value} value={q.value}>
                  {q.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Output & Item Number */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
          <div className="sm:col-span-8">
            <label
              htmlFor="inline-output"
              className="block text-xs font-medium text-slate-700 dark:text-slate-200"
            >
              ผลผลิต / แผนงานหลัก
            </label>
            <select
              id="inline-output"
              value={outputName}
              onChange={(e) => setOutputName(e.target.value)}
              className={INPUT_CLASS}
            >
              {OUTPUT_GROUPS.map((out) => (
                <option key={out} value={out}>
                  {out}
                </option>
              ))}
            </select>
          </div>
          <div className="sm:col-span-4">
            <label
              htmlFor="inline-item-no"
              className="block text-xs font-medium text-slate-700 dark:text-slate-200"
            >
              ที่ / ข้อย่อย
            </label>
            <input
              id="inline-item-no"
              type="text"
              value={itemNo}
              onChange={(e) => setItemNo(e.target.value)}
              placeholder="เช่น 1, 3.1"
              className={`${INPUT_CLASS} font-mono-num`}
            />
          </div>
        </div>

        {/* Project / Activity Title */}
        <div>
          <label
            htmlFor="inline-title"
            className="block text-xs font-medium text-slate-700 dark:text-slate-200"
          >
            ชื่อโครงการ / กิจกรรม
          </label>
          <input
            id="inline-title"
            type="text"
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="เช่น ประชุมจัดทำแผนปฏิบัติการสถาบันการพัฒนาชุมชน..."
            className={INPUT_CLASS}
          />
        </div>

        {/* Budget Amount & Approval Status */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label
              htmlFor="inline-amount"
              className="block text-xs font-medium text-slate-700 dark:text-slate-200"
            >
              งบประมาณ / จำนวนเงิน (บาท)
            </label>
            <input
              id="inline-amount"
              type="number"
              min="0"
              step="0.01"
              required
              value={amountInput}
              onChange={(e) => setAmountInput(e.target.value)}
              placeholder="0.00"
              className={`${INPUT_CLASS} font-mono-num`}
            />
          </div>

          <div>
            <label
              htmlFor="inline-approval-status"
              className="block text-xs font-medium text-slate-700 dark:text-slate-200"
            >
              สถานะขออนุมัติโครงการ
            </label>
            <select
              id="inline-approval-status"
              value={approvalStatus}
              onChange={(e) => setApprovalStatus(e.target.value)}
              className={INPUT_CLASS}
            >
              {APPROVAL_STATUS_OPTIONS.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Status & Expense Category */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label
              htmlFor="inline-status"
              className="block text-xs font-medium text-slate-700 dark:text-slate-200"
            >
              สถานะการดำเนินงาน
            </label>
            <select
              id="inline-status"
              value={status}
              onChange={(e) => handleStatusChange(e.target.value as RecordStatus)}
              className={INPUT_CLASS}
            >
              {RECORD_STATUS_OPTIONS.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="inline-category"
              className="block text-xs font-medium text-slate-700 dark:text-slate-200"
            >
              หมวดรายจ่าย (สำหรับกราฟ)
            </label>
            <select
              id="inline-category"
              value={category}
              onChange={(e) => setCategory(e.target.value as ExpenseCategory)}
              className={INPUT_CLASS}
            >
              {EXPENSE_CATEGORIES.map((c) => (
                <option key={c.name} value={c.name}>
                  {c.shortName}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Completed Toggle Matching Spreadsheet TRUE/FALSE */}
        <label className="flex cursor-pointer items-center justify-between rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-2 text-xs font-medium text-slate-800 dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-200">
          <span>ดำเนินการเรียบร้อยแล้ว (บันทึกผลเบิกจ่ายตามแผน)</span>
          <input
            type="checkbox"
            checked={isCompleted}
            onChange={(e) => handleToggleCompleted(e.target.checked)}
            className="h-4 w-4 rounded border-slate-300 text-teal-600 focus:ring-teal-500"
          />
        </label>

        {/* Expandable Operational Details */}
        <div className="border-t border-slate-100 pt-2 dark:border-slate-800">
          <button
            type="button"
            onClick={() => setShowDetails((v) => !v)}
            className="flex w-full items-center justify-between py-1 text-xs font-medium text-blue-700 hover:text-blue-800 dark:text-blue-300"
          >
            <span>
              รายละเอียดเพิ่มเติม (สถานที่, กำหนดการ, กลุ่มเป้าหมาย, ผลการดำเนินงาน)
            </span>
            {showDetails ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
          </button>

          {showDetails && (
            <div className="mt-2.5 space-y-3">
              <div>
                <label
                  htmlFor="inline-parent-title"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-200"
                >
                  โครงการหลัก (กรณีเป็นกิจกรรมย่อย เช่น 3.1, 4.1)
                </label>
                <input
                  id="inline-parent-title"
                  type="text"
                  value={parentTitle}
                  onChange={(e) => setParentTitle(e.target.value)}
                  placeholder="เช่น พัฒนานโยบายและแผนงานสถาบันการพัฒนาชุมชน"
                  className={INPUT_CLASS}
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="inline-venue"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-200"
                  >
                    สถานที่ดำเนินการ
                  </label>
                  <input
                    id="inline-venue"
                    type="text"
                    value={venue}
                    onChange={(e) => setVenue(e.target.value)}
                    placeholder="เช่น online, ศพช.ชลบุรี, สพช.นครนายก"
                    className={INPUT_CLASS}
                  />
                </div>
                <div>
                  <label
                    htmlFor="inline-sent-date"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-200"
                  >
                    ออกจาก กง.ปสผ.
                  </label>
                  <input
                    id="inline-sent-date"
                    type="text"
                    value={sentFromPlanDate}
                    onChange={(e) => setSentFromPlanDate(e.target.value)}
                    placeholder="เช่น 24/10/2568"
                    className={`${INPUT_CLASS} font-mono-num`}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="inline-schedule-text"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-200"
                  >
                    กำหนดดำเนินการ วัน/เดือน/ปี
                  </label>
                  <input
                    id="inline-schedule-text"
                    type="text"
                    value={scheduleText}
                    onChange={(e) => setScheduleText(e.target.value)}
                    placeholder="เช่น 7 - 9 ม.ค. 2569"
                    className={INPUT_CLASS}
                  />
                </div>
                <div>
                  <label
                    htmlFor="inline-action-date"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-200"
                  >
                    วันที่อ้างอิงในระบบ
                  </label>
                  <input
                    id="inline-action-date"
                    type="date"
                    required
                    value={actionDate}
                    onChange={(e) => setActionDate(e.target.value)}
                    className={`${INPUT_CLASS} font-mono-num`}
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="inline-target-group"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-200"
                >
                  กลุ่มเป้าหมาย
                </label>
                <input
                  id="inline-target-group"
                  type="text"
                  value={targetGroup}
                  onChange={(e) => setTargetGroup(e.target.value)}
                  placeholder="เช่น 1 รุ่น / 90 คน / 3 วัน"
                  className={INPUT_CLASS}
                />
              </div>

              <div>
                <label
                  htmlFor="inline-outcome-summary"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-200"
                >
                  ผลการดำเนินงาน
                </label>
                <textarea
                  id="inline-outcome-summary"
                  rows={2}
                  value={outcomeSummary}
                  onChange={(e) => setOutcomeSummary(e.target.value)}
                  placeholder="สรุปผลการดำเนินงานหรือรายงานผลที่ได้รับความเห็นชอบ..."
                  className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs sm:text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:placeholder:text-slate-400 dark:focus:border-blue-400"
                />
              </div>

              <div>
                <label
                  htmlFor="inline-doc-url"
                  className="flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-200"
                >
                  <Link2 className="h-3.5 w-3.5 text-indigo-500 dark:text-indigo-400" />
                  แนบลิงก์เอกสาร / หลักฐาน (Google Drive / URL)
                </label>
                <input
                  id="inline-doc-url"
                  type="text"
                  value={documentRef}
                  onChange={(e) => setDocumentRef(e.target.value)}
                  placeholder="https://drive.google.com/..."
                  className={INPUT_CLASS}
                />
              </div>
            </div>
          )}
        </div>

        {error && (
          <div className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-300">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <div className="pt-1 mt-auto">
          <button
            type="submit"
            className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-medium text-white shadow-xs transition-colors hover:bg-blue-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
          >
            <CheckCircle2 className="h-4 w-4" />
            {editingRecord ? 'บันทึกการแก้ไขโครงการ' : 'บันทึกรายการแผน / โครงการ'}
          </button>
        </div>
      </form>
    </section>
  );
};
