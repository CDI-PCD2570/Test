import React, { useEffect, useState } from 'react';
import { User } from 'firebase/auth';
import {
  CheckCircle2,
  ExternalLink,
  FileSpreadsheet,
  Link2,
  LogOut,
  Plus,
  RefreshCw,
  UploadCloud,
  X,
} from 'lucide-react';
import { SheetConnectionInfo } from '../types/budget';
import { formatThaiDateTime } from '../utils/formatters';
import { GoogleSignInButton } from './GoogleSignInButton';

interface SheetsModalProps {
  isOpen: boolean;
  user: User | null;
  hasLiveToken: boolean;
  isLoggingIn: boolean;
  isSyncing: boolean;
  connection: SheetConnectionInfo | null;
  hasUnsyncedChanges: boolean;
  onClose: () => void;
  onLogin: () => void;
  onLogout: () => void;
  onCreateSpreadsheet: () => void;
  onConnectSpreadsheet: (inputUrlOrId: string) => void;
  onPullFromSheets: () => void;
  onPushToSheets: () => void;
  onDisconnectSheet: () => void;
  onLoadStarterTemplate: () => void;
}

export const SheetsModal: React.FC<SheetsModalProps> = ({
  isOpen,
  user,
  hasLiveToken,
  isLoggingIn,
  isSyncing,
  connection,
  hasUnsyncedChanges,
  onClose,
  onLogin,
  onLogout,
  onCreateSpreadsheet,
  onConnectSpreadsheet,
  onPullFromSheets,
  onPushToSheets,
  onDisconnectSheet,
  onLoadStarterTemplate,
}) => {
  const [urlInput, setUrlInput] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleConnectSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!urlInput.trim()) return;
    onConnectSpreadsheet(urlInput.trim());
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
        <div className="flex items-start justify-between gap-4 border-b border-slate-100 pb-4 dark:border-slate-800">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900/60 dark:bg-emerald-950/50 dark:text-emerald-400">
              <FileSpreadsheet className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                เชื่อมต่อและจัดเก็บข้อมูลบน Google Sheets จริง
              </h2>
              <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300">
                ระบบจะจดจำและเชื่อมต่อกับ Google Sheets ให้อัตโนมัติจนกว่าคุณจะกดออกจากระบบด้วยตนเอง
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
          {/* Account Row */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950">
            {!user ? (
              <>
                <div className="text-xs text-slate-600 dark:text-slate-300">
                  <div className="font-semibold text-slate-900 dark:text-slate-100">
                    ยังไม่ได้เชื่อมต่อบัญชี Google
                  </div>
                  <p className="mt-0.5">
                    กดเข้าสู่ระบบด้วย Google ครั้งเดียว ระบบจะสร้างหรือเชื่อมต่อชีตให้อัตโนมัติจนกว่าจะกดออก
                  </p>
                </div>
                <GoogleSignInButton
                  onClick={onLogin}
                  disabled={isLoggingIn}
                  label={isLoggingIn ? 'กำลังเข้าสู่ระบบ...' : 'เข้าสู่ระบบด้วย Google'}
                />
              </>
            ) : (
              <>
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-semibold text-slate-900 dark:text-white">
                      {user.displayName || 'บัญชี Google'}
                    </span>
                    <span className="text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
                      · เชื่อมต่ออัตโนมัติ (กดออก Manual เท่านั้น)
                    </span>
                  </div>
                  <div className="text-xs text-slate-600 dark:text-slate-300">
                    {user.email || 'เข้าสู่ระบบแล้ว'}
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {!hasLiveToken && (
                    <button
                      type="button"
                      onClick={onLogin}
                      disabled={isLoggingIn}
                      className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50"
                    >
                      <RefreshCw className={`h-3.5 w-3.5 ${isLoggingIn ? 'animate-spin' : ''}`} />
                      {isLoggingIn ? 'กำลังเชื่อมต่อ...' : 'ต่ออายุสิทธิ์ซิงค์'}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={onLogout}
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50/70 px-3 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-100 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300 dark:hover:bg-rose-950/70"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    ออกจากระบบ (Manual)
                  </button>
                </div>
              </>
            )}
          </div>

          {/* Connection Controls */}
          {user && !connection && (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="rounded-xl border border-slate-200 p-4 dark:border-slate-800">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                  สร้างสเปรดชีตใหม่ (พ.ศ. 2570)
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                  สร้างไฟล์ใหม่พร้อมแท็บ แผนงานและเบิกจ่าย, กรอบงบประมาณ และ หน่วยงาน อัตโนมัติ
                </p>
                <button
                  type="button"
                  onClick={onCreateSpreadsheet}
                  disabled={isSyncing}
                  className="mt-3 inline-flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50"
                >
                  <Plus className="h-4 w-4" />
                  {isSyncing ? 'กำลังสร้างไฟล์...' : 'สร้างสเปรดชีตใหม่'}
                </button>
              </div>

              <form
                onSubmit={handleConnectSubmit}
                className="rounded-xl border border-slate-200 p-4 dark:border-slate-800"
              >
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                  เชื่อมต่อสเปรดชีตที่มีอยู่
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                  วาง URL หรือ Spreadsheet ID เพื่ออ่านและซิงค์ข้อมูลจากไฟล์เดิม
                </p>
                <input
                  type="text"
                  value={urlInput}
                  onChange={(e) => setUrlInput(e.target.value)}
                  placeholder="https://docs.google.com/spreadsheets/d/..."
                  className="mt-2.5 min-h-[38px] w-full rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:placeholder:text-slate-400"
                />
                <button
                  type="submit"
                  disabled={isSyncing || !urlInput.trim()}
                  className="mt-2 inline-flex min-h-[38px] w-full items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                >
                  <Link2 className="h-3.5 w-3.5" />
                  เชื่อมต่อไฟล์นี้
                </button>
              </form>
            </div>
          )}

          {user && connection && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-4 dark:border-emerald-900/50 dark:bg-emerald-950/20">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-300">
                    <CheckCircle2 className="h-4 w-4" />
                    {hasLiveToken ? 'เชื่อมต่ออัตโนมัติพร้อมซิงค์แล้ว' : 'จดจำไฟล์เชื่อมต่อไว้แล้ว (กดซิงค์เพื่อต่อสิทธิ์)'}
                    {hasUnsyncedChanges && (
                      <span className="text-amber-600 dark:text-amber-300">
                        · มีรายการรอซิงค์
                      </span>
                    )}
                  </div>
                  <div className="mt-1 text-sm font-semibold text-slate-900 dark:text-white">
                    {connection.spreadsheetTitle}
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
                    className="min-h-[36px] rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                  >
                    ตัดการเชื่อมต่อไฟล์ (Manual)
                  </button>
                </div>
              </div>

              <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-emerald-200/70 pt-3 dark:border-emerald-900/50">
                <button
                  type="button"
                  onClick={onPullFromSheets}
                  disabled={isSyncing}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
                  อ่านข้อมูลจาก Google Sheets
                </button>
                <button
                  type="button"
                  onClick={onPushToSheets}
                  disabled={isSyncing}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50"
                >
                  <UploadCloud className="h-3.5 w-3.5" />
                  {isSyncing ? 'กำลังซิงค์...' : 'บันทึกข้อมูลขึ้น Google Sheets'}
                </button>
              </div>
            </div>
          )}

          {/* Starter Template Helper */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4 dark:border-slate-800">
            <div>
              <div className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                ชุดข้อมูลโครงสร้างตั้งต้น พ.ศ. 2570
              </div>
              <p className="text-[11px] text-slate-600 dark:text-slate-300">
                สร้างกรอบงบประมาณและรายการตัวอย่างเพื่อทดสอบระบบและส่งขึ้น Google Sheets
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
