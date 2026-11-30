import React, { useEffect } from 'react';
import {
  Activity,
  Calendar,
  ChevronRight,
  ClipboardList,
  Link2,
  Moon,
  RefreshCw,
  Share2,
  Sheet,
  Sun,
  TrendingUp,
  X,
} from 'lucide-react';
import { FISCAL_YEARS, FiscalYear, GoogleSheetConnectionInfo } from '../types/budget';
import { formatThaiDateTime } from '../utils/formatters';

interface OffCanvasSidebarProps {
  isOpen: boolean;
  activeView: 'dashboard' | 'tracking';
  selectedYear: FiscalYear;
  filteredCount: number;
  sheetConnection: GoogleSheetConnectionInfo | null;
  isSyncingSheet: boolean;
  isDark: boolean;
  logoUrl: string;
  logoLoadError: boolean;
  onLogoError: () => void;
  onClose: () => void;
  onSelectView: (view: 'dashboard' | 'tracking') => void;
  onSelectYear: (year: FiscalYear) => void;
  onOpenSheetModal: () => void;
  onSyncSheetNow: () => void;
  onCopyShareUrl: () => void;
  onToggleTheme: () => void;
}

export const OffCanvasSidebar: React.FC<OffCanvasSidebarProps> = ({
  isOpen,
  activeView,
  selectedYear,
  filteredCount,
  sheetConnection,
  isSyncingSheet,
  isDark,
  logoUrl,
  logoLoadError,
  onLogoError,
  onClose,
  onSelectView,
  onSelectYear,
  onOpenSheetModal,
  onSyncSheetNow,
  onCopyShareUrl,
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

          {/* Group 2: Google Sheet ID Database */}
          <div>
            <div className="px-2.5 pb-1.5 text-[10px] font-semibold tracking-wider text-slate-400 uppercase dark:text-slate-500">
              ฐานข้อมูล Google Sheet ID
            </div>
            <div
              className={`rounded-lg border px-3 py-2.5 text-xs ${
                sheetConnection
                  ? 'border-emerald-200 bg-emerald-50/70 text-emerald-950 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-200'
                  : 'border-slate-200 bg-slate-50/70 text-slate-700 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-200'
              }`}
            >
              <div className="flex items-center gap-1.5 font-semibold">
                <Sheet
                  className={`h-3.5 w-3.5 shrink-0 ${
                    sheetConnection
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                />
                <span className="truncate">
                  {sheetConnection
                    ? sheetConnection.spreadsheetTitle || 'เชื่อมต่อ Google Sheet แล้ว'
                    : 'ยังไม่ได้เชื่อมต่อฐานข้อมูล'}
                </span>
              </div>

              {sheetConnection ? (
                <div className="mt-1 space-y-1 text-[10px] text-emerald-800/85 dark:text-emerald-300/85">
                  <div className="truncate font-mono">ID: {sheetConnection.sheetId}</div>
                  <div>
                    ซิงค์ล่าสุด: {formatThaiDateTime(sheetConnection.lastSyncedAt || null)}
                  </div>
                </div>
              ) : (
                <div className="mt-1 text-[10px] text-slate-500 dark:text-slate-400">
                  กดปุ่มด้านล่างเพื่อระบุ Google Sheet ID สำหรับดึงและอัปเดตข้อมูล
                </div>
              )}

              <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenSheetModal();
                  }}
                  className="inline-flex min-h-[30px] flex-1 items-center justify-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                >
                  <Link2 className="h-3 w-3" />
                  {sheetConnection ? 'ตั้งค่า Sheet ID' : 'เชื่อมต่อ Google Sheet ID'}
                </button>
                {sheetConnection && (
                  <>
                    <button
                      type="button"
                      onClick={onSyncSheetNow}
                      disabled={isSyncingSheet}
                      className="inline-flex min-h-[30px] shrink-0 items-center gap-1 rounded-md border border-emerald-300 bg-white px-2 py-1 text-[11px] font-medium text-emerald-700 hover:bg-emerald-50 disabled:opacity-50 dark:border-emerald-800 dark:bg-slate-800 dark:text-emerald-300"
                    >
                      <RefreshCw className={`h-3 w-3 ${isSyncingSheet ? 'animate-spin' : ''}`} />
                      ซิงค์
                    </button>
                    <button
                      type="button"
                      onClick={onCopyShareUrl}
                      className="inline-flex min-h-[30px] w-full items-center justify-center gap-1 rounded-md border border-blue-200 bg-blue-50 px-2.5 py-1 text-[11px] font-medium text-blue-700 hover:bg-blue-100 dark:border-blue-900 dark:bg-blue-950/50 dark:text-blue-300"
                    >
                      <Share2 className="h-3 w-3" />
                      คัดลอกลิงก์ส่งต่อให้ผู้อื่น
                    </button>
                  </>
                )}
              </div>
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
          <div className="flex items-center gap-1.5 text-emerald-700 dark:text-emerald-300">
            <Sheet className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">
              {sheetConnection
                ? `เชื่อมต่อ Google Sheet ID แล้ว`
                : 'รอเชื่อมต่อ Google Sheet ID'}
            </span>
          </div>
        </div>
      </aside>
    </>
  );
};
