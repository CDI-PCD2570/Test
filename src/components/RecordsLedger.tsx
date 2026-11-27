import React, { useMemo, useState } from 'react';
import {
  Ban,
  CheckCheck,
  CheckCircle2,
  Clock,
  Edit3,
  ExternalLink,
  FileText,
  FolderOpen,
  MapPin,
  Search,
  Table2,
  Trash2,
  Users,
} from 'lucide-react';
import {
  APPROVAL_STATUS_OPTIONS,
  BUDGET_SECTIONS,
  BudgetRecord,
  RECORD_STATUS_OPTIONS,
  RecordStatus,
} from '../types/budget';
import { formatCurrencyTHB, formatThaiDate } from '../utils/formatters';

interface RecordsLedgerProps {
  records: BudgetRecord[];
  fiscalYear: string;
  onEdit: (record: BudgetRecord) => void;
  onDelete: (record: BudgetRecord) => void;
  onToggleCompleted: (record: BudgetRecord) => void;
  onClearAll: () => void;
}

function renderStatusInline(status: RecordStatus) {
  switch (status) {
    case 'ดำเนินการเรียบร้อยแล้ว':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-teal-700 whitespace-nowrap dark:text-teal-300">
          <CheckCheck className="h-3.5 w-3.5 shrink-0" />
          ดำเนินการเรียบร้อยแล้ว
        </span>
      );
    case 'เบิกจ่ายแล้ว':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 whitespace-nowrap dark:text-emerald-300">
          <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
          เบิกจ่ายแล้ว
        </span>
      );
    case 'อยู่ระหว่างดำเนินการ':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700 whitespace-nowrap dark:text-amber-300">
          <Clock className="h-3.5 w-3.5 shrink-0" />
          อยู่ระหว่างดำเนินการ
        </span>
      );
    case 'ชะลอ/ยกเลิก':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 whitespace-nowrap dark:text-slate-300">
          <Ban className="h-3.5 w-3.5 shrink-0" />
          ชะลอ/ยกเลิก
        </span>
      );
    default:
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-700 whitespace-nowrap dark:text-blue-300">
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

export const RecordsLedger: React.FC<RecordsLedgerProps> = ({
  records,
  fiscalYear,
  onEdit,
  onDelete,
  onToggleCompleted,
  onClearAll,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [sectionFilter, setSectionFilter] = useState<string>('ALL');
  const [approvalFilter, setApprovalFilter] = useState<string>('ALL');
  const [completedFilter, setCompletedFilter] = useState<'ALL' | 'TRUE' | 'FALSE'>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | RecordStatus>('ALL');

  const approvalOptions = useMemo(() => {
    const set = new Set<string>(APPROVAL_STATUS_OPTIONS);
    for (const r of records) {
      if (r.approvalStatus) set.add(r.approvalStatus);
    }
    return Array.from(set);
  }, [records]);

  const filteredRecords = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return records
      .filter((r) => {
        if (sectionFilter !== 'ALL' && (r.budgetSection || 'งบดำเนินงาน') !== sectionFilter) {
          return false;
        }
        if (approvalFilter !== 'ALL' && (r.approvalStatus || '') !== approvalFilter) {
          return false;
        }
        const done = Boolean(
          r.isCompleted ||
            r.status === 'ดำเนินการเรียบร้อยแล้ว' ||
            r.status === 'เบิกจ่ายแล้ว'
        );
        if (completedFilter === 'TRUE' && !done) return false;
        if (completedFilter === 'FALSE' && done) return false;
        if (statusFilter !== 'ALL' && r.status !== statusFilter) return false;

        if (!q) return true;
        return (
          r.title.toLowerCase().includes(q) ||
          (r.parentTitle || '').toLowerCase().includes(q) ||
          r.unitName.toLowerCase().includes(q) ||
          (r.venue || '').toLowerCase().includes(q) ||
          (r.approvalStatus || '').toLowerCase().includes(q) ||
          (r.targetGroup || '').toLowerCase().includes(q) ||
          (r.outcomeSummary || '').toLowerCase().includes(q) ||
          (r.itemNo || '').toLowerCase().includes(q) ||
          r.planCode.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        const secCmp = (a.budgetSection || '').localeCompare(b.budgetSection || '');
        if (secCmp !== 0) return secCmp;
        const itemCmp = compareItemNumbers(a.itemNo || '', b.itemNo || '');
        if (itemCmp !== 0) return itemCmp;
        return b.actionDate.localeCompare(a.actionDate);
      });
  }, [records, searchQuery, sectionFilter, approvalFilter, completedFilter, statusFilter]);

  return (
    <section className="rounded-xl border border-slate-200 bg-white shadow-xs dark:border-slate-800 dark:bg-slate-900">
      {/* Header */}
      <div className="flex flex-col gap-3 border-b border-slate-200 px-5 py-4 dark:border-slate-800">
        <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
          <div className="flex items-start gap-2.5">
            <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
              <Table2 className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-slate-900 sm:text-base dark:text-white">
                ทะเบียนติดตามโครงการตามแผนปฏิบัติงานและการเบิกจ่าย พ.ศ. {fiscalYear}
              </h2>
              <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300">
                แสดงลำดับโครงการ สถานที่ สถานะขออนุมัติ กำหนดการ กลุ่มเป้าหมาย และผลการดำเนินงาน ·{' '}
                {filteredRecords.length} รายการ
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 sm:flex-initial sm:w-56">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500 dark:text-slate-300" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="ค้นหาโครงการ, สถานที่, กลุ่มงาน..."
                className="min-h-[38px] w-full rounded-lg border border-slate-300 bg-white pl-8 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:placeholder:text-slate-400"
              />
            </div>

            <button
              type="button"
              onClick={onClearAll}
              disabled={records.length === 0}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50/70 px-3 py-1.5 text-xs font-medium text-rose-600 transition-colors hover:bg-rose-100 disabled:opacity-40 whitespace-nowrap shrink-0 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-400 dark:hover:bg-rose-950/70"
            >
              <Trash2 className="h-3.5 w-3.5" />
              ล้างข้อมูลทั้งหมด
            </button>
          </div>
        </div>

        {/* Multi-criteria Operational Filters */}
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={sectionFilter}
            onChange={(e) => setSectionFilter(e.target.value)}
            aria-label="กรองตามหมวดงบ"
            className="min-h-[36px] rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium text-slate-800 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
          >
            <option value="ALL">ทุกหมวดงบ</option>
            {BUDGET_SECTIONS.map((sec) => (
              <option key={sec} value={sec}>
                {sec}
              </option>
            ))}
          </select>

          <select
            value={approvalFilter}
            onChange={(e) => setApprovalFilter(e.target.value)}
            aria-label="กรองตามสถานะขออนุมัติโครงการ"
            className="min-h-[36px] rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium text-slate-800 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
          >
            <option value="ALL">ทุกสถานะขออนุมัติ</option>
            {approvalOptions.map((opt) => (
              <option key={opt} value={opt}>
                {opt}
              </option>
            ))}
          </select>

          <select
            value={completedFilter}
            onChange={(e) => setCompletedFilter(e.target.value as 'ALL' | 'TRUE' | 'FALSE')}
            aria-label="กรองตามผลการดำเนินการเรียบร้อย"
            className="min-h-[36px] rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium text-slate-800 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
          >
            <option value="ALL">ดำเนินการเรียบร้อย: ทั้งหมด</option>
            <option value="TRUE">ดำเนินการเรียบร้อยแล้ว (TRUE)</option>
            <option value="FALSE">ยังไม่แล้วเสร็จ (FALSE)</option>
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'ALL' | RecordStatus)}
            aria-label="กรองตามสถานะการดำเนินงาน"
            className="min-h-[36px] rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium text-slate-800 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
          >
            <option value="ALL">ทุกสถานะการดำเนินงาน</option>
            {RECORD_STATUS_OPTIONS.map((opt) => (
              <option key={opt} value={opt}>
                {opt}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Empty State */}
      {filteredRecords.length === 0 ? (
        <div className="flex flex-col items-center justify-center px-6 py-16 text-center">
          <FolderOpen className="h-10 w-10 text-slate-400 dark:text-slate-500" />
          <p className="mt-3 text-sm text-slate-600 dark:text-slate-300">
            {records.length === 0
              ? `ยังไม่มีข้อมูลโครงการหรือการเบิกจ่ายในปี พ.ศ. ${fiscalYear} ตามเงื่อนไขที่เลือก (สามารถนำเข้าจากไฟล์ CSV หรือโหลดชุดข้อมูลตั้งต้นได้)`
              : 'ไม่พบรายการที่ตรงกับคำค้นหาหรือตัวกรองที่เลือก'}
          </p>
        </div>
      ) : (
        <>
          {/* Desktop Operational Table */}
          <div className="hidden overflow-x-auto lg:block">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/80 font-semibold text-slate-600 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-300">
                  <th className="px-3.5 py-3 whitespace-nowrap">ที่ / ไตรมาส</th>
                  <th className="px-3.5 py-3">กลุ่มงาน / หมวดงบ</th>
                  <th className="px-3.5 py-3">โครงการ / สถานที่ / กลุ่มเป้าหมาย</th>
                  <th className="px-3.5 py-3">ขออนุมัติ / ออกจาก กง.ปสผ.</th>
                  <th className="px-3.5 py-3 whitespace-nowrap">กำหนดดำเนินการ</th>
                  <th className="px-3.5 py-3 whitespace-nowrap">ดำเนินการเรียบร้อย</th>
                  <th className="px-3.5 py-3 text-right whitespace-nowrap">งบประมาณ / เบิกจ่าย</th>
                  <th className="px-3.5 py-3 text-right whitespace-nowrap">จัดการ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredRecords.map((rec) => {
                  const isDone = Boolean(
                    rec.isCompleted ||
                      rec.status === 'ดำเนินการเรียบร้อยแล้ว' ||
                      rec.status === 'เบิกจ่ายแล้ว'
                  );
                  const isLink =
                    rec.documentRef.startsWith('http://') ||
                    rec.documentRef.startsWith('https://');
                  const displayAmount = rec.plannedAmount || rec.disbursedAmount;
                  const outcomeText = rec.outcomeSummary || rec.note;

                  return (
                    <tr
                      key={rec.id}
                      className="transition-colors hover:bg-slate-50/90 dark:hover:bg-slate-800/40"
                    >
                      <td className="px-3.5 py-3.5 align-top whitespace-nowrap font-mono-num">
                        <div className="font-semibold text-slate-900 dark:text-white">
                          {rec.itemNo || '-'}
                        </div>
                        <div className="mt-0.5 text-[11px] text-slate-600 dark:text-slate-300">
                          {rec.targetQuarter ? `Q${rec.targetQuarter}` : formatThaiDate(rec.actionDate)}
                        </div>
                      </td>

                      <td className="px-3.5 py-3.5 align-top max-w-[195px]">
                        <div className="font-medium text-slate-900 leading-snug dark:text-white">
                          {rec.unitName}
                        </div>
                        <div className="mt-0.5 text-[11px] text-slate-600 dark:text-slate-300">
                          {rec.budgetSection || 'งบดำเนินงาน'}
                        </div>
                        {rec.outputName && (
                          <div className="mt-0.5 truncate text-[10px] text-slate-500 dark:text-slate-400">
                            {rec.outputName}
                          </div>
                        )}
                      </td>

                      <td className="px-3.5 py-3.5 align-top max-w-[340px]">
                        {rec.parentTitle && (
                          <div className="text-[11px] font-medium text-indigo-700 dark:text-indigo-300">
                            {rec.parentTitle}
                          </div>
                        )}
                        <div className="font-semibold text-slate-900 leading-snug dark:text-white">
                          {rec.title}
                        </div>
                        {(rec.venue || rec.targetGroup) && (
                          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-slate-600 dark:text-slate-300">
                            {rec.venue && (
                              <span className="inline-flex items-center gap-1">
                                <MapPin className="h-3 w-3 shrink-0 text-slate-500 dark:text-slate-400" />
                                {rec.venue}
                              </span>
                            )}
                            {rec.targetGroup && (
                              <span className="inline-flex items-center gap-1">
                                <Users className="h-3 w-3 shrink-0 text-slate-500 dark:text-slate-400" />
                                {rec.targetGroup}
                              </span>
                            )}
                          </div>
                        )}
                        {outcomeText && (
                          <div className="mt-1 text-[11px] leading-relaxed text-teal-800 dark:text-teal-300">
                            ผลดำเนินงาน: {outcomeText}
                          </div>
                        )}
                      </td>

                      <td className="px-3.5 py-3.5 align-top max-w-[175px]">
                        <div className="font-medium text-slate-800 dark:text-slate-100">
                          {rec.approvalStatus || '-'}
                        </div>
                        {rec.sentFromPlanDate && (
                          <div className="mt-0.5 font-mono-num text-[11px] text-slate-600 dark:text-slate-300">
                            ออก กง.ปสผ.: {rec.sentFromPlanDate}
                          </div>
                        )}
                      </td>

                      <td className="px-3.5 py-3.5 align-top max-w-[155px] text-slate-700 dark:text-slate-200">
                        {rec.scheduleText || formatThaiDate(rec.actionDate)}
                      </td>

                      <td className="px-3.5 py-3.5 align-top">
                        <label className="inline-flex cursor-pointer items-center gap-2">
                          <input
                            type="checkbox"
                            checked={isDone}
                            onChange={() => onToggleCompleted(rec)}
                            className="h-4 w-4 rounded border-slate-300 text-teal-600 focus:ring-teal-500"
                            aria-label={`สลับสถานะดำเนินการเรียบร้อย: ${rec.title}`}
                          />
                          {renderStatusInline(rec.status)}
                        </label>
                      </td>

                      <td className="px-3.5 py-3.5 align-top text-right whitespace-nowrap font-mono-num">
                        <div className="font-semibold text-blue-700 dark:text-blue-300">
                          ฿{formatCurrencyTHB(displayAmount, true)}
                        </div>
                        {rec.disbursedAmount > 0 && (
                          <div className="mt-0.5 text-[11px] font-medium text-rose-600 dark:text-rose-300">
                            เบิกจ่าย ฿{formatCurrencyTHB(rec.disbursedAmount, true)}
                          </div>
                        )}
                      </td>

                      <td className="px-3.5 py-3.5 align-top text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          {isLink && (
                            <a
                              href={rec.documentRef}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="rounded-md p-1.5 text-slate-600 hover:bg-slate-100 hover:text-blue-700 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-blue-300"
                              title="เปิดเอกสารหลักฐาน"
                            >
                              <ExternalLink className="h-3.5 w-3.5" />
                            </a>
                          )}
                          <button
                            type="button"
                            onClick={() => onEdit(rec)}
                            className="rounded-md p-1.5 text-slate-600 hover:bg-slate-100 hover:text-blue-700 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-blue-300"
                            title="แก้ไข"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDelete(rec)}
                            className="rounded-md p-1.5 text-slate-600 hover:bg-red-50 hover:text-red-600 dark:text-slate-300 dark:hover:bg-red-950/50 dark:hover:text-red-300"
                            title="ลบ"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Mobile Stacked Cards */}
          <div className="divide-y divide-slate-200 lg:hidden dark:divide-slate-800">
            {filteredRecords.map((rec) => {
              const isDone = Boolean(
                rec.isCompleted ||
                  rec.status === 'ดำเนินการเรียบร้อยแล้ว' ||
                  rec.status === 'เบิกจ่ายแล้ว'
              );
              const displayAmount = rec.plannedAmount || rec.disbursedAmount;
              const isLink =
                rec.documentRef.startsWith('http://') ||
                rec.documentRef.startsWith('https://');
              const outcomeText = rec.outcomeSummary || rec.note;

              return (
                <div key={rec.id} className="space-y-2.5 p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-[11px] font-mono-num text-slate-600 dark:text-slate-300">
                        {rec.itemNo ? `ข้อ ${rec.itemNo} · ` : ''}
                        {rec.targetQuarter ? `Q${rec.targetQuarter}` : formatThaiDate(rec.actionDate)} ·{' '}
                        {rec.budgetSection || 'งบดำเนินงาน'}
                      </div>
                      {rec.parentTitle && (
                        <div className="mt-0.5 text-[11px] font-medium text-indigo-700 dark:text-indigo-300">
                          {rec.parentTitle}
                        </div>
                      )}
                      <h3 className="mt-0.5 text-sm font-semibold text-slate-900 dark:text-white">
                        {rec.title}
                      </h3>
                      <p className="mt-0.5 text-xs text-slate-700 dark:text-slate-300">
                        {rec.unitName}
                        {rec.approvalStatus ? ` · ${rec.approvalStatus}` : ''}
                      </p>
                      {(rec.venue || rec.scheduleText || rec.targetGroup) && (
                        <p className="mt-1 text-[11px] text-slate-600 dark:text-slate-300">
                          {[rec.venue, rec.scheduleText, rec.targetGroup].filter(Boolean).join(' · ')}
                        </p>
                      )}
                      {outcomeText && (
                        <p className="mt-1 text-[11px] text-teal-700 dark:text-teal-300">
                          ผลดำเนินงาน: {outcomeText}
                        </p>
                      )}
                    </div>
                    <div className="text-right shrink-0">
                      <div className="font-mono-num text-sm font-bold text-blue-700 dark:text-blue-300">
                        ฿{formatCurrencyTHB(displayAmount, true)}
                      </div>
                      {rec.disbursedAmount > 0 && (
                        <div className="font-mono-num text-[11px] font-medium text-rose-600 dark:text-rose-300">
                          เบิกจ่าย ฿{formatCurrencyTHB(rec.disbursedAmount, true)}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <label className="inline-flex cursor-pointer items-center gap-2 text-xs">
                      <input
                        type="checkbox"
                        checked={isDone}
                        onChange={() => onToggleCompleted(rec)}
                        className="h-4 w-4 rounded border-slate-300 text-teal-600 focus:ring-teal-500"
                      />
                      {renderStatusInline(rec.status)}
                    </label>
                    <div className="flex items-center gap-1.5">
                      {isLink && (
                        <a
                          href={rec.documentRef}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex min-h-[38px] items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-blue-600 hover:bg-slate-50 dark:border-slate-700 dark:text-blue-300"
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                        </a>
                      )}
                      <button
                        type="button"
                        onClick={() => onEdit(rec)}
                        className="inline-flex min-h-[38px] items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                        แก้ไข
                      </button>
                      <button
                        type="button"
                        onClick={() => onDelete(rec)}
                        className="inline-flex min-h-[38px] items-center gap-1 rounded-lg border border-rose-200 px-3 py-1.5 text-xs font-medium text-rose-600 hover:bg-rose-50 dark:border-rose-900/60 dark:text-rose-400 dark:hover:bg-rose-950/40"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        ลบ
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}
    </section>
  );
};
