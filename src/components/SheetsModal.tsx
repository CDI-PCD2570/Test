import React, { useEffect, useState } from 'react';
import {
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  ExternalLink,
  FileSpreadsheet,
  Link2,
  Plus,
  Radio,
  RefreshCw,
  Unlink,
  UploadCloud,
  X,
} from 'lucide-react';
import { COPYABLE_APPS_SCRIPT_CODE, extractSheetReference } from '../lib/googleSheets';
import { SheetConnectionInfo } from '../types/budget';
import { formatThaiDateTime } from '../utils/formatters';

interface SheetsModalProps {
  isOpen: boolean;
  isSyncing: boolean;
  connection: SheetConnectionInfo | null;
  hasUnsyncedChanges: boolean;
  defaultExpandAppsScript?: boolean;
  onClose: () => void;
  onConnectSheetId: (params: {
    inputUrlOrId: string;
    tabName?: string;
    customTitle?: string;
    appsScriptUrl?: string;
    autoSyncEnabled: boolean;
    pollIntervalSec: number;
  }) => void;
  onUpdateSyncSettings: (patch: {
    autoSyncEnabled?: boolean;
    pollIntervalSec?: number;
    tabName?: string;
    appsScriptUrl?: string;
    spreadsheetTitle?: string;
  }) => void;
  onPullFromSheets: () => void;
  onPushToSheets: () => void;
  onDisconnectSheet: () => void;
  onLoadStarterTemplate: () => void;
}

const POLL_OPTIONS = [
  { value: 10, label: 'ทุก 10 วินาที (Real-time เร็ว)' },
  { value: 15, label: 'ทุก 15 วินาที (แนะนำ)' },
  { value: 30, label: 'ทุก 30 วินาที' },
  { value: 60, label: 'ทุก 1 นาที' },
];

export const SheetsModal: React.FC<SheetsModalProps> = ({
  isOpen,
  isSyncing,
  connection,
  hasUnsyncedChanges,
  defaultExpandAppsScript = false,
  onClose,
  onConnectSheetId,
  onUpdateSyncSettings,
  onPullFromSheets,
  onPushToSheets,
  onDisconnectSheet,
  onLoadStarterTemplate,
}) => {
  const [urlInput, setUrlInput] = useState('');
  const [tabNameInput, setTabNameInput] = useState('');
  const [titleInput, setTitleInput] = useState('');
  const [appsScriptInput, setAppsScriptInput] = useState('');
  const [autoSyncEnabled, setAutoSyncEnabled] = useState(true);
  const [pollIntervalSec, setPollIntervalSec] = useState(15);
  const [showAppsScriptHelp, setShowAppsScriptHelp] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    if (defaultExpandAppsScript) {
      setShowAppsScriptHelp(true);
    }
    if (connection) {
      setUrlInput(connection.spreadsheetId);
      setTabNameInput(connection.tabName || 'Sheet1');
      setTitleInput(connection.spreadsheetTitle || '');
      setAppsScriptInput(connection.appsScriptUrl || '');
      setAutoSyncEnabled(connection.autoSyncEnabled ?? true);
      setPollIntervalSec(connection.pollIntervalSec ?? 15);
    } else {
      setUrlInput('');
      setTabNameInput('Sheet1');
      setTitleInput('');
      setAppsScriptInput('');
      setAutoSyncEnabled(true);
      setPollIntervalSec(15);
    }
  }, [connection, defaultExpandAppsScript, isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const detectedRef = extractSheetReference(urlInput);

  const handleConnectSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!urlInput.trim()) return;
    onConnectSheetId({
      inputUrlOrId: urlInput.trim(),
      tabName: tabNameInput.trim() || undefined,
      customTitle: titleInput.trim() || undefined,
      appsScriptUrl: appsScriptInput.trim() || undefined,
      autoSyncEnabled,
      pollIntervalSec,
    });
  };

  const handleSaveSettings = (e: React.FormEvent) => {
    e.preventDefault();
    onUpdateSyncSettings({
      spreadsheetTitle: titleInput.trim() || connection?.spreadsheetTitle,
      tabName: tabNameInput.trim() || undefined,
      appsScriptUrl: appsScriptInput.trim() || undefined,
      autoSyncEnabled,
      pollIntervalSec,
    });
  };

  const handleCopyScript = async () => {
    try {
      await navigator.clipboard.writeText(COPYABLE_APPS_SCRIPT_CODE);
      setCopiedCode(true);
      window.setTimeout(() => setCopiedCode(false), 2500);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 p-0 backdrop-blur-[1px] sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      onClick={onClose}
    >
      <div
        className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-t-2xl border border-slate-200 bg-white p-5 shadow-xl sm:rounded-xl sm:p-6 dark:border-slate-800 dark:bg-slate-900"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-slate-100 pb-4 dark:border-slate-800">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900/60 dark:bg-emerald-950/50 dark:text-emerald-400">
              <FileSpreadsheet className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                เชื่อม Google Sheet ID เฉพาะแบบ Real-Time (ไม่ต้อง Login)
              </h2>
              <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300">
                ไม่ต้องเข้าสู่ระบบบัญชี Google · ข้อมูลในเครื่องจะถูกบันทึกและคงอยู่ครบตลอด พร้อมซิงค์กับ Sheet อัตโนมัติ
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"
            aria-label="ปิดหน้าต่าง"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-5 space-y-5">
          {/* No-Login Explanation Banner */}
          <div className="rounded-xl border border-blue-200 bg-blue-50/70 p-3.5 text-xs leading-relaxed text-blue-900 dark:border-blue-900/60 dark:bg-blue-950/30 dark:text-blue-200">
            <div className="font-semibold">วิธีใช้งานแบบไม่ต้อง Login:</div>
            <p className="mt-1">
              1. เปิด Google Sheet ของหน่วยงาน แล้วกด <strong>แชร์ (Share)</strong> เลือกเป็น{' '}
              <strong>&ldquo;ทุกคนที่มีลิงก์สามารถดูได้ (Anyone with the link - Viewer)&rdquo;</strong>
              <br />
              2. นำ <strong>ลิงก์ URL หรือ Spreadsheet ID</strong> มาวางด้านล่าง ระบบจะซิงค์ข้อมูลแบบ Real-time อัตโนมัติและคงข้อมูลปัจจุบันไว้ครบตลอดเวลา
            </p>
          </div>

          {!connection ? (
            <form
              onSubmit={handleConnectSubmit}
              className="space-y-4 rounded-xl border border-slate-200 bg-slate-50/60 p-4 dark:border-slate-800 dark:bg-slate-950/50"
            >
              <div>
                <label
                  htmlFor="sheet-id-input"
                  className="block text-xs font-semibold text-slate-800 dark:text-slate-100"
                >
                  Google Sheet ID หรือ URL เต็มของ Google Sheets
                </label>
                <input
                  id="sheet-id-input"
                  type="text"
                  required
                  value={urlInput}
                  onChange={(e) => setUrlInput(e.target.value)}
                  placeholder="https://docs.google.com/spreadsheets/d/1BxiMVs0XRA.../edit หรือวางเฉพาะ Sheet ID"
                  className="mt-1.5 min-h-[40px] w-full rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:placeholder:text-slate-400"
                />
                {urlInput.trim() && (
                  <p className="mt-1 text-[11px] text-slate-600 dark:text-slate-300 font-mono-num">
                    {detectedRef
                      ? `ตรวจพบ Sheet ID: ${detectedRef.spreadsheetId}${
                          detectedRef.gid ? ` (GID: ${detectedRef.gid})` : ''
                        }`
                      : 'กรุณาวาง URL ของ Google Sheets หรือ Spreadsheet ID ที่ถูกต้อง'}
                  </p>
                )}
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="sheet-title-input"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-200"
                  >
                    ชื่อเรียกไฟล์ชีต (ไม่บังคับ)
                  </label>
                  <input
                    id="sheet-title-input"
                    type="text"
                    value={titleInput}
                    onChange={(e) => setTitleInput(e.target.value)}
                    placeholder="เช่น ติดตามโครงการ สพช. ปี 2570"
                    className="mt-1.5 min-h-[38px] w-full rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:placeholder:text-slate-400"
                  />
                </div>
                <div>
                  <label
                    htmlFor="sheet-tab-input"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-200"
                  >
                    ชื่อแท็บชีตที่ต้องการเชื่อม/แก้ไข (ค่าเริ่มต้น: Sheet1)
                  </label>
                  <input
                    id="sheet-tab-input"
                    type="text"
                    value={tabNameInput}
                    onChange={(e) => setTabNameInput(e.target.value)}
                    placeholder="เช่น Sheet1 หรือ sheet 1"
                    className="mt-1.5 min-h-[38px] w-full rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:placeholder:text-slate-400"
                  />
                  <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[10px]">
                    <span className="text-slate-500 dark:text-slate-400">เลือกด่วน:</span>
                    {['Sheet1', 'sheet 1', 'แผนงานและเบิกจ่าย'].map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setTabNameInput(preset)}
                        className={`rounded border px-2 py-0.5 font-medium transition-colors ${
                          tabNameInput === preset
                            ? 'border-blue-500 bg-blue-50 text-blue-700 dark:border-blue-600 dark:bg-blue-950/60 dark:text-blue-300'
                            : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                        }`}
                      >
                        {preset}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:items-end">
                <label className="flex cursor-pointer items-center justify-between rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
                  <span className="inline-flex items-center gap-1.5">
                    <Radio className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                    ซิงค์ข้อมูลแบบ Real-Time อัตโนมัติ
                  </span>
                  <input
                    type="checkbox"
                    checked={autoSyncEnabled}
                    onChange={(e) => setAutoSyncEnabled(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                  />
                </label>

                <div>
                  <label
                    htmlFor="poll-interval-new"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-200"
                  >
                    รอบการดึงข้อมูลอัตโนมัติ
                  </label>
                  <select
                    id="poll-interval-new"
                    value={pollIntervalSec}
                    onChange={(e) => setPollIntervalSec(Number(e.target.value))}
                    className="mt-1.5 min-h-[38px] w-full rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  >
                    {POLL_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label
                  htmlFor="apps-script-new"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-200"
                >
                  Google Apps Script Web App URL (เสริม — สำหรับบันทึกแก้ไขกลับขึ้น Sheet โดยไม่ต้อง Login)
                </label>
                <input
                  id="apps-script-new"
                  type="url"
                  value={appsScriptInput}
                  onChange={(e) => setAppsScriptInput(e.target.value)}
                  placeholder="https://script.google.com/macros/s/.../exec (เว้นว่างได้หากต้องการอ่านแบบ Real-Time อย่างเดียว)"
                  className="mt-1.5 min-h-[38px] w-full rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:placeholder:text-slate-400"
                />
              </div>

              <button
                type="submit"
                disabled={isSyncing || !detectedRef}
                className="inline-flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-blue-700 disabled:opacity-50 sm:text-sm"
              >
                <Link2 className="h-4 w-4" />
                {isSyncing ? 'กำลังเชื่อมและดึงข้อมูล...' : 'เชื่อมต่อ Google Sheet ID นี้ทันที'}
              </button>
            </form>
          ) : (
            <div className="space-y-4 rounded-xl border border-emerald-200 bg-emerald-50/40 p-4 dark:border-emerald-900/50 dark:bg-emerald-950/20">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                    <CheckCircle2 className="h-4 w-4 shrink-0" />
                    <span>
                      {connection.autoSyncEnabled
                        ? `เชื่อมต่อ Real-Time (ซิงค์ทุก ${connection.pollIntervalSec} วินาที)`
                        : 'เชื่อมต่อ Google Sheet ID แล้ว (โหมดซิงค์ด้วยตนเอง)'}
                    </span>
                    <span
                      className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                        connection.appsScriptUrl
                          ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/60 dark:text-emerald-200'
                          : 'bg-amber-100 text-amber-800 dark:bg-amber-900/60 dark:text-amber-200'
                      }`}
                    >
                      {connection.appsScriptUrl
                        ? 'พร้อมอัปเดตแก้ไขกลับ Sheet ทันที'
                        : 'โหมดอ่านอย่างเดียว (ยังไม่มี Apps Script URL)'}
                    </span>
                    {hasUnsyncedChanges && (
                      <span className="text-amber-700 dark:text-amber-300">
                        · มีการแก้ไขในเครื่องล่าสุด
                      </span>
                    )}
                  </div>
                  <div className="mt-1 text-sm font-bold text-slate-900 dark:text-white">
                    {connection.spreadsheetTitle}
                  </div>
                  <div className="mt-0.5 font-mono-num text-[11px] text-slate-600 dark:text-slate-300 break-all">
                    Sheet ID: {connection.spreadsheetId}
                    {connection.tabName ? ` · แท็บ: ${connection.tabName}` : ''}
                    {connection.gid ? ` · GID: ${connection.gid}` : ''}
                  </div>
                  <div className="mt-1 text-[11px] text-slate-600 dark:text-slate-300">
                    ซิงค์ล่าสุด: {formatThaiDateTime(connection.lastSyncedAt)}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <a
                    href={connection.spreadsheetUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    เปิดชีต
                  </a>
                  <button
                    type="button"
                    onClick={onDisconnectSheet}
                    className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50/80 px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-100 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300 dark:hover:bg-rose-950/70"
                  >
                    <Unlink className="h-3.5 w-3.5" />
                    ยกเลิกเชื่อม Google Sheet
                  </button>
                </div>
              </div>

              {/* Action Buttons */}
              <div className="flex flex-wrap items-center gap-2 border-t border-emerald-200/70 pt-3 dark:border-emerald-900/50">
                <button
                  type="button"
                  onClick={onPullFromSheets}
                  disabled={isSyncing}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
                  ดึงข้อมูลล่าสุดจาก Sheet
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const trimmedScript = appsScriptInput.trim();
                    if (
                      trimmedScript &&
                      trimmedScript !== (connection.appsScriptUrl || '')
                    ) {
                      onUpdateSyncSettings({
                        spreadsheetTitle: titleInput.trim() || connection.spreadsheetTitle,
                        tabName: tabNameInput.trim() || undefined,
                        appsScriptUrl: trimmedScript,
                        autoSyncEnabled,
                        pollIntervalSec,
                      });
                    }
                    onPushToSheets();
                  }}
                  disabled={isSyncing || !appsScriptInput.trim()}
                  title={
                    !appsScriptInput.trim()
                      ? 'กรุณาระบุ Apps Script Web App URL ด้านล่างเพื่อส่งข้อมูลกลับขึ้น Sheet โดยไม่ต้อง Login'
                      : undefined
                  }
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50"
                >
                  <UploadCloud className="h-3.5 w-3.5" />
                  {isSyncing ? 'กำลังส่งข้อมูล...' : 'บันทึกกลับขึ้น Sheet (Apps Script)'}
                </button>
              </div>

              {/* Real-Time Settings Form */}
              <form
                onSubmit={handleSaveSettings}
                className="space-y-3 border-t border-emerald-200/70 pt-3 dark:border-emerald-900/50"
              >
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="edit-sheet-title"
                      className="block text-[11px] font-medium text-slate-700 dark:text-slate-200"
                    >
                      ชื่อไฟล์ชีตที่แสดง
                    </label>
                    <input
                      id="edit-sheet-title"
                      type="text"
                      value={titleInput}
                      onChange={(e) => setTitleInput(e.target.value)}
                      className="mt-1 min-h-[36px] w-full rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="edit-sheet-tab"
                      className="block text-[11px] font-medium text-slate-700 dark:text-slate-200"
                    >
                      ชื่อแท็บ (Tab Name — รองรับ Sheet1 / sheet 1)
                    </label>
                    <input
                      id="edit-sheet-tab"
                      type="text"
                      value={tabNameInput}
                      onChange={(e) => setTabNameInput(e.target.value)}
                      placeholder="เช่น Sheet1 หรือ sheet 1"
                      className="mt-1 min-h-[36px] w-full rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:placeholder:text-slate-400"
                    />
                    <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[10px]">
                      {['Sheet1', 'sheet 1', 'แผนงานและเบิกจ่าย'].map((preset) => (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => setTabNameInput(preset)}
                          className={`rounded border px-2 py-0.5 font-medium transition-colors ${
                            tabNameInput === preset
                              ? 'border-blue-500 bg-blue-50 text-blue-700 dark:border-blue-600 dark:bg-blue-950/60 dark:text-blue-300'
                              : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                          }`}
                        >
                          {preset}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:items-end">
                  <label className="flex cursor-pointer items-center justify-between rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
                    <span className="inline-flex items-center gap-1.5">
                      <Radio className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                      ซิงค์ Real-Time อัตโนมัติ
                    </span>
                    <input
                      type="checkbox"
                      checked={autoSyncEnabled}
                      onChange={(e) => setAutoSyncEnabled(e.target.checked)}
                      className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                    />
                  </label>

                  <div>
                    <label
                      htmlFor="poll-interval-edit"
                      className="block text-[11px] font-medium text-slate-700 dark:text-slate-200"
                    >
                      รอบการอัปเดตอัตโนมัติ
                    </label>
                    <select
                      id="poll-interval-edit"
                      value={pollIntervalSec}
                      onChange={(e) => setPollIntervalSec(Number(e.target.value))}
                      className="mt-1 min-h-[36px] w-full rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                    >
                      {POLL_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="apps-script-edit"
                    className="block text-[11px] font-medium text-slate-700 dark:text-slate-200"
                  >
                    Google Apps Script Web App URL (สำหรับส่งข้อมูลแก้ไขกลับขึ้น Sheet Real-Time โดยไม่ต้อง Login)
                  </label>
                  <input
                    id="apps-script-edit"
                    type="url"
                    value={appsScriptInput}
                    onChange={(e) => setAppsScriptInput(e.target.value)}
                    placeholder="https://script.google.com/macros/s/.../exec"
                    className="mt-1 min-h-[36px] w-full rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:placeholder:text-slate-400"
                  />
                </div>

                <div className="flex justify-end">
                  <button
                    type="submit"
                    className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-emerald-300 bg-white px-3.5 py-1.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-50 dark:border-emerald-800 dark:bg-slate-800 dark:text-emerald-300 dark:hover:bg-slate-700"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    บันทึกการตั้งค่า Real-Time
                  </button>
                </div>
              </form>
            </div>
          )}

          {/* Collapsible Apps Script Two-Way Setup Guide */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={() => setShowAppsScriptHelp((v) => !v)}
              className="flex w-full items-center justify-between px-4 py-3 text-left text-xs font-semibold text-slate-800 hover:bg-slate-50 dark:text-slate-100 dark:hover:bg-slate-800/50"
            >
              <span>
                ตั้งค่า Apps Script (เสริม) — เพื่อให้แก้ไขข้อมูลในเว็บแล้วบันทึกลง Google Sheet อัตโนมัติโดยไม่ต้อง Login
              </span>
              {showAppsScriptHelp ? (
                <ChevronUp className="h-4 w-4 shrink-0" />
              ) : (
                <ChevronDown className="h-4 w-4 shrink-0" />
              )}
            </button>

            {showAppsScriptHelp && (
              <div className="space-y-3 border-t border-slate-200 p-4 text-xs text-slate-700 dark:border-slate-800 dark:text-slate-300">
                <p>
                  เปิด Google Sheet &gt; เมนู <strong>ส่วนขยาย (Extensions)</strong> &gt;{' '}
                  <strong>Apps Script</strong> วางโค้ดด้านล่าง แล้วกด <strong>Deploy &gt; Web App</strong>{' '}
                  ตั้งสิทธิ์ผู้เข้าถึงเป็น <strong>ทุกคน (Anyone)</strong> จากนั้นนำ Web App URL มาวางในช่องด้านบน
                </p>
                <div className="relative">
                  <pre className="max-h-48 overflow-auto rounded-lg border border-slate-200 bg-slate-900 p-3 font-mono text-[11px] leading-relaxed text-slate-100 dark:border-slate-700">
                    {COPYABLE_APPS_SCRIPT_CODE}
                  </pre>
                  <button
                    type="button"
                    onClick={handleCopyScript}
                    className="absolute top-2 right-2 inline-flex items-center gap-1 rounded-md border border-slate-600 bg-slate-800 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-slate-700"
                  >
                    {copiedCode ? (
                      <>
                        <Check className="h-3 w-3 text-emerald-400" />
                        คัดลอกแล้ว
                      </>
                    ) : (
                      <>
                        <Copy className="h-3 w-3" />
                        คัดลอกโค้ด
                      </>
                    )}
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Starter Template Helper */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4 dark:border-slate-800">
            <div>
              <div className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                ชุดข้อมูลโครงสร้างตั้งต้น พ.ศ. 2570
              </div>
              <p className="text-[11px] text-slate-600 dark:text-slate-300">
                สร้างกรอบงบประมาณและรายการตัวอย่างเพื่อใช้งานและทดสอบการติดตามผู้บริหาร
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                onLoadStarterTemplate();
                onClose();
              }}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              <Plus className="h-3.5 w-3.5" />
              โหลดชุดข้อมูลตั้งต้น
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
