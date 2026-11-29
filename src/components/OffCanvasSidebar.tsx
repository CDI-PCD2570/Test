import React, { useEffect } from 'react';
import {
  Activity,
  Calendar,
  ChevronRight,
  ClipboardList,
  FileSpreadsheet,
  Moon,
  Radio,
  RefreshCw,
  Sun,
  TrendingUp,
  Unlink,
  Upload,
  UploadCloud,
  X,
} from 'lucide-react';
import { FISCAL_YEARS, FiscalYear, SheetConnectionInfo } from '../types/budget';
import { formatThaiDateTime } from '../utils/formatters';

interface OffCanvasSidebarProps {
  isOpen: boolean;
  activeView: 'dashboard' | 'tracking';
  selectedYear: FiscalYear;
  filteredCount: number;
  connection: SheetConnectionInfo | null;
  attachedDbSyncedAt?: string | null;
  hasUnsyncedChanges: boolean;
  isSyncing: boolean;
  isDark: boolean;
  logoUrl: string;
  logoLoadError: boolean;
  onLogoError: () => void;
  onClose: () => void;
  onSelectView: (view: 'dashboard' | 'tracking') => void;
  onSelectYear: (year: FiscalYear) => void;
  onOpenImportModal: () => void;
  onOpenSheetsModal: () => void;
  onPullFromSheets: () => void;
  onPushToSheets: () => void;
  onDisconnectSheet: () => void;
  onRefreshAttachedDb?: () => void;
  onToggleTheme: () => void;
}

export const OffCanvasSidebar: React.FC<OffCanvasSidebarProps> = ({
  isOpen,
  activeView,
  selectedYear,
  filteredCount,
  connection,
  attachedDbSyncedAt,
  hasUnsyncedChanges,
  isSyncing,
  isDark,
  logoUrl,
  logoLoadError,
  onLogoError,
  onClose,
  onSelectView,
  onSelectYear,
  onOpenImportModal,
  onOpenSheetsModal,
  onPullFromSheets,
  onPushToSheets,
  onDisconnectSheet,
  onRefreshAttachedDb,
  onToggleTheme,
}) => {
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  return (
    <>
      {/* Backdrop */}
      <div
        onClick={onClose}
        aria-hidden={!isOpen}
        className={`no-print fixed inset-0 z-40 bg-slate-950/50 backdrop-blur-[1px] transition-opacity duration-300 ${
          isOpen ? 'pointer-events-auto opacity-100' : 'pointer-events-none opacity-0'
        }`}
      />

      {/* Off-Canvas Left Sidebar */}
      <aside
        id="off-canvas-sidebar"
        aria-label="เมนูหลักด้านข้าง"
        aria-hidden={!isOpen}
        className={`no-print fixed inset-y-0 left-0 z-50 flex w-[288px] max-w-[85vw] flex-col border-r border-slate-200/90 bg-white shadow-xl transition-transform duration-300 ease-out dark:border-slate-800 dark:bg-slate-900 ${
          isOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        {/* Minimal Brand Header */}
        <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-4 py-4 dark:border-slate-800/80">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-slate-200 bg-slate-50 p-1 dark:border-slate-700 dark:bg-slate-800">
              {logoLoadError ? (
                <TrendingUp className="h-4 w-4 text-blue-600 dark:text-blue-400" />
              ) : (
                <img
                  src={logoUrl}
                  alt="ตราสัญลักษณ์กรมการพัฒนาชุมชน"
                  referrerPolicy="no-referrer"
                  onError={onLogoError}
                  className="h-full w-full object-contain"
                />
              )}
            </div>
            <div className="min-w-0">
              <div className="truncate text-xs font-semibold tracking-tight text-slate-900 dark:text-white">
                สถาบันการพัฒนาชุมชน
              </div>
              <div className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                ปีงบประมาณ พ.ศ. {selectedYear}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="ปิดเมนูด้านข้าง"
            className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Scrollable Minimal Navigation Body */}
        <nav aria-label="หมวดหมู่เมนูหลัก" className="flex-1 space-y-6 overflow-y-auto px-3 py-4">
          {/* Group 1: Primary Workspace Views */}
          <div>
            <div className="px-2.5 pb-1.5 text-[10px] font-semibold tracking-wider text-slate-400 uppercase dark:text-slate-500">
              มุมมองหลัก
            </div>
            <div className="space-y-1">
              <button
                type="button"
                onClick={() => {
                  onSelectView('dashboard');
                  onClose();
                }}
                className={`group relative flex min-h-[40px] w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-xs font-medium transition-colors ${
                  activeView === 'dashboard'
                    ? 'bg-blue-50 text-blue-700 font-semibold dark:bg-blue-950/60 dark:text-blue-300'
                    : 'text-slate-700 hover:bg-slate-100/80 dark:text-slate-200 dark:hover:bg-slate-800/70'
                }`}
              >
                {activeView === 'dashboard' && (
                  <span className="absolute left-0 top-2 bottom-2 w-0.5 rounded-r bg-blue-600 dark:bg-blue-400" />
                )}
                <span className="flex items-center gap-2.5">
                  <ClipboardList
                    className={`h-4 w-4 shrink-0 ${
                      activeView === 'dashboard'
                        ? 'text-blue-600 dark:text-blue-400'
                        : 'text-slate-400 group-hover:text-slate-600 dark:text-slate-400'
                    }`}
                  />
                  <span>รายงานผู้บริหาร (Dashboard)</span>
                </span>
                <ChevronRight
                  className={`h-3.5 w-3.5 shrink-0 transition-transform ${
                    activeView === 'dashboard'
                      ? 'text-blue-500 dark:text-blue-400'
                      : 'text-slate-300 group-hover:translate-x-0.5 dark:text-slate-600'
                  }`}
                />
              </button>

              <button
                type="button"
                onClick={() => {
                  onSelectView('tracking');
                  onClose();
                }}
                className={`group relative flex min-h-[40px] w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-xs font-medium transition-colors ${
                  activeView === 'tracking'
                    ? 'bg-blue-50 text-blue-700 font-semibold dark:bg-blue-950/60 dark:text-blue-300'
                    : 'text-slate-700 hover:bg-slate-100/80 dark:text-slate-200 dark:hover:bg-slate-800/70'
                }`}
              >
                {activeView === 'tracking' && (
                  <span className="absolute left-0 top-2 bottom-2 w-0.5 rounded-r bg-blue-600 dark:bg-blue-400" />
                )}
                <span className="flex items-center gap-2.5">
                  <Activity
                    className={`h-4 w-4 shrink-0 ${
                      activeView === 'tracking'
                        ? 'text-blue-600 dark:text-blue-400'
                        : 'text-slate-400 group-hover:text-slate-600 dark:text-slate-400'
                    }`}
                  />
                  <span>สถานะการติดตามโครงการ</span>
                </span>
                <span
                  className={`font-mono-num text-[11px] ${
                    activeView === 'tracking'
                      ? 'text-blue-600 dark:text-blue-300'
                      : 'text-slate-400 dark:text-slate-500'
                  }`}
                >
                  {filteredCount}
                </span>
              </button>
            </div>
          </div>

          <div className="border-t border-slate-100 dark:border-slate-800/80" />

          {/* Group 2: Data Sources */}
          <div>
            <div className="px-2.5 pb-1.5 text-[10px] font-semibold tracking-wider text-slate-400 uppercase dark:text-slate-500">
              ข้อมูลและแหล่งซิงค์
            </div>
            <div className="space-y-1.5">
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenImportModal();
                }}
                className="flex min-h-[40px] w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100/80 dark:text-slate-200 dark:hover:bg-slate-800/70"
              >
                <Upload className="h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400" />
                <span>นำเข้าไฟล์ (ทุกประเภท)</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenSheetsModal();
                }}
                className={`flex min-h-[42px] w-full items-start gap-2.5 rounded-lg border px-3 py-2.5 text-left text-xs transition-colors ${
                  connection
                    ? 'border-emerald-200 bg-emerald-50/50 text-emerald-900 hover:bg-emerald-50 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-200'
                    : 'border-slate-200/80 bg-slate-50/50 text-slate-800 hover:bg-slate-100/80 dark:border-slate-800 dark:bg-slate-800/40 dark:text-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                {connection ? (
                  <Radio className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                ) : (
                  <FileSpreadsheet className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                )}
                <div className="min-w-0 flex-1">
                  <div className="truncate font-medium">
                    {connection
                      ? connection.spreadsheetTitle
                      : 'เชื่อม Google Sheet ID (Real-time)'}
                  </div>
                  <div className="mt-0.5 text-[10px] text-slate-500 dark:text-slate-400">
                    {connection
                      ? `${
                          connection.autoSyncEnabled
                            ? `ซิงค์ทุก ${connection.pollIntervalSec} วินาที`
                            : 'โหมดซิงค์ด้วยตนเอง'
                        } · ${formatThaiDateTime(connection.lastSyncedAt)}`
                      : 'เชื่อมตรงด้วย Sheet ID ไม่ต้อง Login'}
                  </div>
                </div>
              </button>

              {!connection && onRefreshAttachedDb && (
                <div className="rounded-lg border border-blue-200 bg-blue-50/60 px-3 py-2.5 text-xs text-blue-900 dark:border-blue-900/60 dark:bg-blue-950/30 dark:text-blue-200">
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 font-semibold">
                        <Radio className="h-3.5 w-3.5 shrink-0 text-blue-600 dark:text-blue-400" />
                        <span className="truncate">ฐานข้อมูลไฟล์ S01</span>
                      </div>
                      <div className="mt-0.5 text-[10px] text-blue-700/80 dark:text-blue-300/80">
                        เชื่อมต่ออัปเดตทันที · {formatThaiDateTime(attachedDbSyncedAt ?? null)}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={onRefreshAttachedDb}
                      disabled={isSyncing}
                      className="inline-flex min-h-[30px] shrink-0 items-center gap-1 rounded-md border border-blue-300 bg-white px-2 py-1 text-[11px] font-medium text-blue-700 hover:bg-blue-50 disabled:opacity-50 dark:border-blue-800 dark:bg-slate-800 dark:text-blue-300"
                    >
                      <RefreshCw className={`h-3 w-3 ${isSyncing ? 'animate-spin' : ''}`} />
                      อัปเดต
                    </button>
                  </div>
                </div>
              )}

              {connection && (
                <div className="space-y-1.5 pt-1">
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={onPullFromSheets}
                      disabled={isSyncing}
                      className="inline-flex min-h-[34px] flex-1 items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                    >
                      <RefreshCw className={`h-3 w-3 ${isSyncing ? 'animate-spin' : ''}`} />
                      ซิงค์ทันที
                    </button>
                    {connection.appsScriptUrl && (
                      <button
                        type="button"
                        onClick={onPushToSheets}
                        disabled={isSyncing}
                        className="inline-flex min-h-[34px] flex-1 items-center justify-center gap-1.5 rounded-lg bg-blue-600 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-blue-700 disabled:opacity-50"
                      >
                        <UploadCloud className="h-3 w-3" />
                        {hasUnsyncedChanges ? 'ส่งขึ้น*' : 'ส่งขึ้น Sheet'}
                      </button>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onDisconnectSheet();
                    }}
                    className="flex min-h-[34px] w-full items-center justify-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50/70 px-3 py-1.5 text-[11px] font-medium text-rose-700 transition-colors hover:bg-rose-100 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300 dark:hover:bg-rose-950/70"
                  >
                    <Unlink className="h-3.5 w-3.5" />
                    ยกเลิกเชื่อม Google Sheet
                  </button>
                </div>
              )}
            </div>
          </div>

          <div className="border-t border-slate-100 dark:border-slate-800/80" />

          {/* Group 3: Preferences */}
          <div>
            <div className="px-2.5 pb-1.5 text-[10px] font-semibold tracking-wider text-slate-400 uppercase dark:text-slate-500">
              ตั้งค่าการแสดงผล
            </div>
            <div className="space-y-2 px-1">
              <div>
                <label
                  htmlFor="sidebar-fiscal-year"
                  className="mb-1 flex items-center gap-1.5 px-1 text-[11px] font-medium text-slate-600 dark:text-slate-300"
                >
                  <Calendar className="h-3.5 w-3.5 text-slate-400" />
                  ปีงบประมาณ
                </label>
                <select
                  id="sidebar-fiscal-year"
                  value={selectedYear}
                  onChange={(e) => onSelectYear(e.target.value as FiscalYear)}
                  className="min-h-[36px] w-full rounded-lg border border-slate-200 bg-slate-50/60 px-2.5 text-xs font-medium text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                >
                  {FISCAL_YEARS.map((fy) => (
                    <option key={fy.value} value={fy.value}>
                      ปีงบประมาณ พ.ศ. {fy.label}
                    </option>
                  ))}
                </select>
              </div>

              <button
                type="button"
                onClick={onToggleTheme}
                className="flex min-h-[38px] w-full items-center justify-between rounded-lg px-2.5 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100/80 dark:text-slate-200 dark:hover:bg-slate-800/70"
              >
                <span className="flex items-center gap-2.5">
                  {isDark ? (
                    <Sun className="h-4 w-4 text-amber-400" />
                  ) : (
                    <Moon className="h-4 w-4 text-slate-500 dark:text-slate-400" />
                  )}
                  <span>{isDark ? 'โหมดสว่าง' : 'โหมดมืด'}</span>
                </span>
                <span className="text-[11px] text-slate-400 dark:text-slate-500">
                  {isDark ? 'Dark' : 'Light'}
                </span>
              </button>
            </div>
          </div>
        </nav>

        {/* Minimal Status Footer */}
        <div className="border-t border-slate-100 px-4 py-3 text-[11px] text-slate-500 dark:border-slate-800/80 dark:text-slate-400">
          {connection ? (
            <div className="flex items-center gap-1.5 text-emerald-700 dark:text-emerald-300">
              <Radio className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">เชื่อมต่อ Real-Time อยู่</span>
            </div>
          ) : (
            <div className="flex items-center gap-1.5 text-blue-700 dark:text-blue-300">
              <Radio className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">เชื่อมต่อฐานข้อมูลไฟล์ S01 ตลอดเวลา</span>
            </div>
          )}
        </div>
      </aside>
    </>
  );
};
