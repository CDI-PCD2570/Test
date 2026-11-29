import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  FileSpreadsheet,
  FileText,
  Loader2,
  SlidersHorizontal,
  Upload,
  X,
} from 'lucide-react';
import {
  BudgetCeiling,
  BudgetRecord,
  DepartmentUnit,
  FiscalYear,
} from '../types/budget';
import { formatCurrencyTHB } from '../utils/formatters';
import {
  buildRecordsFromSource,
  ColumnMapping,
  detectHeaderRowIndex,
  ExtractedImportData,
  extractFileSources,
  IMPORT_FIELD_LABELS,
  ImportColumnField,
  isHierarchicalOperationalMatrix,
  suggestColumnMapping,
} from '../utils/universalImporter';

interface ImportModalProps {
  isOpen: boolean;
  fiscalYear: FiscalYear;
  units: DepartmentUnit[];
  existingYearCount: number;
  onClose: () => void;
  onConfirmImport: (payload: {
    records: BudgetRecord[];
    ceilings: BudgetCeiling[];
    strategy: 'replace' | 'append';
    fileName: string;
    detectedFormat: string;
  }) => void;
}

export const ImportModal: React.FC<ImportModalProps> = ({
  isOpen,
  fiscalYear,
  units,
  existingYearCount,
  onClose,
  onConfirmImport,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isParsing, setIsParsing] = useState(false);
  const [parseError, setParseError] = useState<string | null>(null);
  const [extracted, setExtracted] = useState<ExtractedImportData | null>(null);
  const [selectedSourceId, setSelectedSourceId] = useState<string>('');
  const [importMode, setImportMode] = useState<'auto' | 'mapped'>('auto');
  const [headerRowIndex, setHeaderRowIndex] = useState<number>(0);
  const [columnMapping, setColumnMapping] = useState<ColumnMapping>({});
  const [strategy, setStrategy] = useState<'replace' | 'append'>(
    existingYearCount > 0 ? 'replace' : 'append'
  );

  useEffect(() => {
    if (!isOpen) return;
    setStrategy(existingYearCount > 0 ? 'replace' : 'append');
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isParsing) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, isParsing, existingYearCount, onClose]);

  const activeSource = useMemo(() => {
    if (!extracted || extracted.sources.length === 0) return null;
    if (selectedSourceId === '__ALL__') {
      const mergedMatrix = extracted.sources.flatMap((s, idx) =>
        idx === 0 ? s.matrix : s.matrix.slice(1)
      );
      return {
        id: '__ALL__',
        label: `รวมทุกชีต/ตาราง (${extracted.sources.length} ส่วน)`,
        matrix: mergedMatrix,
      };
    }
    return (
      extracted.sources.find((s) => s.id === selectedSourceId) || extracted.sources[0]
    );
  }, [extracted, selectedSourceId]);

  const syncMappingForSource = (
    matrix: string[][],
    forcedHeaderRow?: number
  ) => {
    const hIdx =
      forcedHeaderRow !== undefined ? forcedHeaderRow : detectHeaderRowIndex(matrix);
    setHeaderRowIndex(hIdx);
    setColumnMapping(suggestColumnMapping(matrix[hIdx] || []));
  };

  const handleFileSelected = async (file: File) => {
    setIsParsing(true);
    setParseError(null);
    try {
      const data = await extractFileSources(file);
      if (data.sources.length === 0) {
        setExtracted(null);
        setParseError(
          `ไม่พบข้อมูลตารางหรือรายการในไฟล์ "${file.name}" กรุณาตรวจสอบว่าไฟล์มีข้อมูลข้อความหรือตารางที่อ่านได้`
        );
        return;
      }

      setExtracted(data);
      const first = data.sources[0];
      setSelectedSourceId(first.id);
      const isHier = isHierarchicalOperationalMatrix(first.matrix);
      setImportMode(first.directRecords || isHier ? 'auto' : 'auto');
      syncMappingForSource(first.matrix);
    } catch (err) {
      setExtracted(null);
      setParseError(
        err instanceof Error
          ? `ไม่สามารถอ่านไฟล์ได้: ${err.message}`
          : 'ไม่สามารถอ่านไฟล์ได้ กรุณาตรวจสอบรูปแบบไฟล์'
      );
    } finally {
      setIsParsing(false);
    }
  };

  const handleSourceChange = (nextId: string) => {
    setSelectedSourceId(nextId);
    if (!extracted) return;
    const src =
      nextId === '__ALL__'
        ? extracted.sources[0]
        : extracted.sources.find((s) => s.id === nextId);
    if (src) {
      syncMappingForSource(src.matrix);
    }
  };

  const handleHeaderRowChange = (nextRow: number) => {
    setHeaderRowIndex(nextRow);
    if (activeSource) {
      setColumnMapping(suggestColumnMapping(activeSource.matrix[nextRow] || []));
    }
  };

  const parsedPreview = useMemo(() => {
    if (!activeSource) {
      return { records: [], ceilings: [], usedMode: 'column-mapped' as const };
    }
    return buildRecordsFromSource(activeSource, {
      fiscalYear,
      units,
      mode: importMode,
      headerRowIndex,
      mapping: columnMapping,
    });
  }, [activeSource, fiscalYear, units, importMode, headerRowIndex, columnMapping]);

  const previewStats = useMemo(() => {
    const totalPlanned = parsedPreview.records.reduce((s, r) => s + r.plannedAmount, 0);
    const totalDisbursed = parsedPreview.records.reduce((s, r) => s + r.disbursedAmount, 0);
    const totalRemaining = totalPlanned - totalDisbursed;
    const completedCount = parsedPreview.records.filter((r) => r.isCompleted).length;
    return { totalPlanned, totalDisbursed, totalRemaining, completedCount };
  }, [parsedPreview.records]);

  const currentHeaders = useMemo(() => {
    if (!activeSource) return [];
    const row = activeSource.matrix[headerRowIndex] || [];
    const maxLen = Math.max(
      row.length,
      ...activeSource.matrix.slice(0, 10).map((r) => r.length),
      0
    );
    return Array.from({ length: maxLen }, (_, idx) => {
      const label = (row[idx] || '').trim();
      return label ? `คอลัมน์ ${idx + 1}: ${label}` : `คอลัมน์ ${idx + 1} (ว่าง)`;
    });
  }, [activeSource, headerRowIndex]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/55 p-0 backdrop-blur-[1px] sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="นำเข้าข้อมูลแผนงานทุกไฟล์ทุกรูปแบบ"
      onClick={() => !isParsing && onClose()}
    >
      <div
        className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-t-2xl border border-slate-200 bg-white shadow-xl sm:rounded-xl dark:border-slate-800 dark:bg-slate-900"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 px-5 py-4 dark:border-slate-800">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-blue-200 bg-blue-50 text-blue-700 dark:border-blue-900/60 dark:bg-blue-950/50 dark:text-blue-300">
              <FileSpreadsheet className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                นำเข้าข้อมูลแผนงานและโครงการ (รองรับทุกไฟล์ ทุกรูปแบบ)
              </h2>
              <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300">
                รองรับ Excel (.xlsx, .xls, .ods), CSV / TSV / TXT (UTF-8 &amp; ภาษาไทย TIS-620), Word (.docx), PDF, JSON, HTML และ Markdown
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={isParsing}
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"
            aria-label="ปิดหน้าต่างนำเข้า"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          {/* Universal Dropzone */}
          <input
            ref={fileInputRef}
            type="file"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (f) handleFileSelected(f);
            }}
            className="hidden"
          />

          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDragging(false);
              const f = e.dataTransfer.files?.[0];
              if (f) handleFileSelected(f);
            }}
            onClick={() => !isParsing && fileInputRef.current?.click()}
            className={`flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed px-4 py-6 text-center transition-colors ${
              isDragging
                ? 'border-blue-500 bg-blue-50/70 dark:border-blue-400 dark:bg-blue-950/30'
                : 'border-slate-300 bg-slate-50/60 hover:border-blue-400 hover:bg-slate-100/70 dark:border-slate-700 dark:bg-slate-950/60 dark:hover:border-blue-600 dark:hover:bg-slate-800/50'
            }`}
          >
            {isParsing ? (
              <>
                <Loader2 className="h-8 w-8 animate-spin text-blue-600 dark:text-blue-400" />
                <p className="mt-2 text-xs font-medium text-slate-700 dark:text-slate-200">
                  กำลังวิเคราะห์โครงสร้างและอ่านข้อมูลจากไฟล์...
                </p>
              </>
            ) : (
              <>
                <Upload className="h-7 w-7 text-blue-600 dark:text-blue-400" />
                <p className="mt-2 text-xs font-semibold text-slate-900 sm:text-sm dark:text-white">
                  คลิกเพื่อเลือกไฟล์ หรือลากไฟล์มาวางที่นี่ (เลือกได้ทุกนามสกุล)
                </p>
                <p className="mt-1 text-[11px] text-slate-600 dark:text-slate-300">
                  ระบบจะตรวจจับชนิดไฟล์ การเข้ารหัสภาษาไทย และจับคู่คอลัมน์ให้อัตโนมัติ
                </p>
              </>
            )}
          </div>

          {parseError && (
            <div className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-200">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600 dark:text-red-400" />
              <span>{parseError}</span>
            </div>
          )}

          {extracted && activeSource && (
            <div className="space-y-4">
              {/* Detected File Summary & Controls */}
              <div className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-4 sm:grid-cols-2 lg:grid-cols-3 dark:border-slate-800 dark:bg-slate-950/60">
                <div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    ไฟล์ที่เลือก
                  </div>
                  <div className="mt-0.5 flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-white">
                    <FileText className="h-3.5 w-3.5 shrink-0 text-blue-600 dark:text-blue-400" />
                    <span className="truncate">{extracted.fileName}</span>
                  </div>
                  <div className="mt-0.5 text-[11px] text-emerald-700 dark:text-emerald-300">
                    รูปแบบ: {extracted.detectedFormat}
                  </div>
                </div>

                {extracted.sources.length > 1 ? (
                  <div>
                    <label
                      htmlFor="import-source-select"
                      className="block text-[11px] font-medium text-slate-600 dark:text-slate-300"
                    >
                      เลือกชีต / ตาราง ({extracted.sources.length} ส่วน)
                    </label>
                    <select
                      id="import-source-select"
                      value={selectedSourceId}
                      onChange={(e) => handleSourceChange(e.target.value)}
                      className="mt-1 min-h-[36px] w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                    >
                      {extracted.sources.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.label}
                        </option>
                      ))}
                      <option value="__ALL__">รวมทุกชีต / ทุกตารางเข้าด้วยกัน</option>
                    </select>
                  </div>
                ) : (
                  <div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      โหมดการแปลงข้อมูล
                    </div>
                    <div className="mt-1 text-xs font-semibold text-slate-900 dark:text-white">
                      {parsedPreview.usedMode === 'cdd-approval-status'
                        ? 'สถานะการขออนุมัติโครงการ (รูปแบบ S01 · 8 คอลัมน์)'
                        : parsedPreview.usedMode === 'cdd-hierarchical'
                          ? 'แผนปฏิบัติงานแบบลำดับชั้น (12 คอลัมน์)'
                          : parsedPreview.usedMode === 'json-backup'
                            ? 'ข้อมูลสำรองระบบ JSON'
                            : 'ตารางทั่วไป (จับคู่คอลัมน์อัจฉริยะ)'}
                    </div>
                  </div>
                )}

                <div>
                  <label
                    htmlFor="import-mode-select"
                    className="block text-[11px] font-medium text-slate-600 dark:text-slate-300"
                  >
                    การจับคู่คอลัมน์
                  </label>
                  <select
                    id="import-mode-select"
                    value={importMode}
                    onChange={(e) => setImportMode(e.target.value as 'auto' | 'mapped')}
                    className="mt-1 min-h-[36px] w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  >
                    <option value="auto">อัตโนมัติ (แนะนำ)</option>
                    <option value="mapped">กำหนดหัวตารางและคอลัมน์เอง</option>
                  </select>
                </div>
              </div>

              {/* Manual Column Mapper (when user selects "mapped" OR auto extracted 0 rows) */}
              {(importMode === 'mapped' || parsedPreview.records.length === 0) &&
                activeSource.matrix.length >= 2 && (
                  <div className="space-y-3 rounded-xl border border-slate-200 p-4 dark:border-slate-800">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-white">
                        <SlidersHorizontal className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
                        <span>ตั้งค่าแถวหัวตารางและจับคู่คอลัมน์</span>
                      </div>
                      <div className="flex items-center gap-2 text-xs">
                        <label
                          htmlFor="header-row-select"
                          className="text-slate-600 dark:text-slate-300"
                        >
                          หัวตารางอยู่ที่แถว:
                        </label>
                        <select
                          id="header-row-select"
                          value={headerRowIndex}
                          onChange={(e) => handleHeaderRowChange(Number(e.target.value))}
                          className="min-h-[34px] rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                        >
                          {activeSource.matrix.slice(0, 12).map((row, rIdx) => (
                            <option key={rIdx} value={rIdx}>
                              แถวที่ {rIdx + 1} ({row.filter(Boolean).slice(0, 3).join(', ') || 'ว่าง'})
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                      {IMPORT_FIELD_LABELS.map((field) => (
                        <div key={field.key}>
                          <label className="block text-[11px] font-medium text-slate-700 dark:text-slate-300">
                            {field.label}
                          </label>
                          <select
                            value={
                              columnMapping[field.key] !== undefined
                                ? String(columnMapping[field.key])
                                : ''
                            }
                            onChange={(e) => {
                              const val = e.target.value;
                              setColumnMapping((prev) => {
                                const next = { ...prev };
                                if (val === '') {
                                  delete next[field.key as ImportColumnField];
                                } else {
                                  next[field.key as ImportColumnField] = Number(val);
                                }
                                return next;
                              });
                            }}
                            className="mt-1 min-h-[34px] w-full rounded-lg border border-slate-300 bg-white px-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                          >
                            <option value="">-- ไม่ระบุ --</option>
                            {currentHeaders.map((hLabel, cIdx) => (
                              <option key={cIdx} value={cIdx}>
                                {hLabel}
                              </option>
                            ))}
                          </select>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

              {/* Import Strategy & Live Preview */}
              <div className="space-y-3 rounded-xl border border-slate-200 p-4 dark:border-slate-800">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-white">
                    <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                    <span>
                      พบโครงการที่พร้อมนำเข้า{' '}
                      <strong className="font-mono-num text-blue-700 dark:text-blue-300">
                        {parsedPreview.records.length} รายการ
                      </strong>{' '}
                      · งบตามแผน{' '}
                      <strong className="font-mono-num">
                        ฿{formatCurrencyTHB(previewStats.totalPlanned, true)}
                      </strong>{' '}
                      · เบิกจ่าย{' '}
                      <strong className="font-mono-num text-rose-600 dark:text-rose-300">
                        ฿{formatCurrencyTHB(previewStats.totalDisbursed, true)}
                      </strong>{' '}
                      · คงเหลือ{' '}
                      <strong className="font-mono-num text-emerald-700 dark:text-emerald-300">
                        ฿{formatCurrencyTHB(previewStats.totalRemaining, true)}
                      </strong>{' '}
                      · แล้วเสร็จ {previewStats.completedCount} รายการ
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-3 text-xs">
                    <label className="inline-flex cursor-pointer items-center gap-1.5 font-medium text-slate-800 dark:text-slate-200">
                      <input
                        type="radio"
                        name="import-strategy"
                        checked={strategy === 'replace'}
                        onChange={() => setStrategy('replace')}
                        className="text-blue-600"
                      />
                      แทนที่ข้อมูลปี พ.ศ. {fiscalYear}
                    </label>
                    <label className="inline-flex cursor-pointer items-center gap-1.5 font-medium text-slate-800 dark:text-slate-200">
                      <input
                        type="radio"
                        name="import-strategy"
                        checked={strategy === 'append'}
                        onChange={() => setStrategy('append')}
                        className="text-blue-600"
                      />
                      เพิ่มต่อท้ายรายการเดิม
                    </label>
                  </div>
                </div>

                {parsedPreview.records.length === 0 ? (
                  <p className="text-xs text-amber-700 dark:text-amber-300">
                    ยังไม่พบรายการโครงการที่ตรงเงื่อนไข ลองเลือกแถวหัวตารางหรือจับคู่คอลัมน์ด้านบนใหม่
                  </p>
                ) : (
                  <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800">
                    <table className="w-full border-collapse text-left text-xs">
                      <thead>
                        <tr className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600 dark:border-slate-800 dark:bg-slate-800/70 dark:text-slate-300">
                          <th className="px-3 py-2 whitespace-nowrap">ที่</th>
                          <th className="px-3 py-2 whitespace-nowrap">กลุ่มงาน</th>
                          <th className="px-3 py-2">โครงการ / กิจกรรม</th>
                          <th className="px-3 py-2 whitespace-nowrap">สถานะ / ขั้นตอนติดตาม</th>
                          <th className="px-3 py-2 whitespace-nowrap">วันที่ / ไตรมาส</th>
                          <th className="px-3 py-2 text-right whitespace-nowrap">งบแผน (฿)</th>
                          <th className="px-3 py-2 text-right whitespace-nowrap">เบิกจ่าย (฿)</th>
                          <th className="px-3 py-2 text-right whitespace-nowrap">คงเหลือ (฿)</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {parsedPreview.records.slice(0, 10).map((r) => (
                          <tr key={r.id}>
                            <td className="px-3 py-2 font-mono-num text-slate-700 dark:text-slate-300">
                              {r.itemNo || '-'}
                            </td>
                            <td className="px-3 py-2 text-slate-700 dark:text-slate-300">
                              {r.unitName}
                            </td>
                            <td className="px-3 py-2 font-medium text-slate-900 dark:text-white">
                              {r.title}
                            </td>
                            <td className="px-3 py-2 text-slate-700 dark:text-slate-300">
                              <div>{r.trackingStage || r.status}</div>
                              {r.approvalStatus && (
                                <div className="text-[10px] text-slate-500 dark:text-slate-400">
                                  {r.approvalStatus}
                                </div>
                              )}
                            </td>
                            <td className="px-3 py-2 font-mono-num text-slate-600 dark:text-slate-300 whitespace-nowrap">
                              {r.receivedDate || (r.targetQuarter ? `Q${r.targetQuarter}` : r.actionDate)}
                            </td>
                            <td className="px-3 py-2 text-right font-mono-num font-semibold text-blue-700 dark:text-blue-300 whitespace-nowrap">
                              {formatCurrencyTHB(r.plannedAmount, true)}
                            </td>
                            <td className="px-3 py-2 text-right font-mono-num font-medium text-rose-600 dark:text-rose-300 whitespace-nowrap">
                              {formatCurrencyTHB(r.disbursedAmount, true)}
                            </td>
                            <td className="px-3 py-2 text-right font-mono-num font-medium text-emerald-700 dark:text-emerald-300 whitespace-nowrap">
                              {formatCurrencyTHB(r.plannedAmount - r.disbursedAmount, true)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    {parsedPreview.records.length > 10 && (
                      <div className="border-t border-slate-100 bg-slate-50/70 px-3 py-1.5 text-[11px] text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">
                        ...และอีก {parsedPreview.records.length - 10} รายการ
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-200 px-5 py-3.5 dark:border-slate-800">
          <button
            type="button"
            disabled={isParsing}
            onClick={onClose}
            className="min-h-[40px] rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            ยกเลิก
          </button>
          <button
            type="button"
            disabled={isParsing || parsedPreview.records.length === 0}
            onClick={() => {
              if (!extracted || parsedPreview.records.length === 0) return;
              onConfirmImport({
                records: parsedPreview.records,
                ceilings: parsedPreview.ceilings,
                strategy,
                fileName: extracted.fileName,
                detectedFormat: extracted.detectedFormat,
              });
            }}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white shadow-xs hover:bg-blue-700 disabled:opacity-50"
          >
            <CheckCircle2 className="h-4 w-4" />
            ยืนยันนำเข้าข้อมูล ({parsedPreview.records.length} รายการ)
          </button>
        </div>
      </div>
    </div>
  );
};
