import React, { useCallback, useEffect, useState } from 'react';
import { User } from 'firebase/auth';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  FileSpreadsheet,
  Link2,
  LogOut,
  RefreshCw,
  Search,
  Share2,
  Sheet,
  Unlink,
  X,
} from 'lucide-react';
import {
  buildGoogleSheetShareUrl,
  fetchSpreadsheetTabs,
  GoogleDriveSpreadsheetFile,
  listUserGoogleSpreadsheets,
} from '../lib/googleSheets';
import { GoogleSheetConnectionInfo } from '../types/budget';
import { formatThaiDateTime } from '../utils/formatters';

interface GoogleSheetPickerModalProps {
  isOpen: boolean;
  connection: GoogleSheetConnectionInfo | null;
  googleUser: User | null;
  googleAccessToken: string | null;
  savedSheets: GoogleSheetConnectionInfo[];
  isConnecting: boolean;
  isSigningInGoogle: boolean;
  onClose: () => void;
  onConnect: (input: {
    sheetId: string;
    spreadsheetTitle?: string;
    sheetName?: string;
    gid?: string;
    autoSyncSeconds: number;
  }) => Promise<void>;
  onDisconnect: () => void;
  onDeleteSavedSheet?: (sheetId: string) => Promise<void> | void;
  onSignInGoogle: () => Promise<void>;
  onSignOutGoogle: () => Promise<void>;
}

const SYNC_INTERVAL_OPTIONS = [
  { value: 3, label: 'ทุก 3 วินาที (อัปเดตทันที)' },
  { value: 5, label: 'ทุก 5 วินาที (แนะนำ)' },
  { value: 10, label: 'ทุก 10 วินาที' },
  { value: 30, label: 'ทุก 30 วินาที' },
  { value: 0, label: 'อัปเดตด้วยตนเองเท่านั้น' },
];

export const GoogleSheetPickerModal: React.FC<GoogleSheetPickerModalProps> = ({
  isOpen,
  connection,
  googleUser,
  googleAccessToken,
  savedSheets,
  isConnecting,
  isSigningInGoogle,
  onClose,
  onConnect,
  onDisconnect,
  onDeleteSavedSheet,
  onSignInGoogle,
  onSignOutGoogle,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [driveFiles, setDriveFiles] = useState<GoogleDriveSpreadsheetFile[]>([]);
  const [loadingFiles, setLoadingFiles] = useState(false);
  const [selectedFileId, setSelectedFileId] = useState('');
  const [selectedFileTitle, setSelectedFileTitle] = useState('');
  const [availableTabs, setAvailableTabs] = useState<Array<{ sheetId: number; title: string }>>([]);
  const [loadingTabs, setLoadingTabs] = useState(false);
  const [selectedTabName, setSelectedTabName] = useState('');
  const [autoSyncSeconds, setAutoSyncSeconds] = useState<number>(5);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);

  const loadDriveFiles = useCallback(
    async (queryText: string) => {
      if (!googleAccessToken) return;
      setLoadingFiles(true);
      setErrorMsg(null);
      try {
        const files = await listUserGoogleSpreadsheets(googleAccessToken, queryText);
        setDriveFiles(files);
      } catch (err) {
        setErrorMsg(
          err instanceof Error ? err.message : 'ไม่สามารถดึงรายการไฟล์ Google Sheets ได้'
        );
      } finally {
        setLoadingFiles(false);
      }
    },
    [googleAccessToken]
  );

  const loadTabsForSpreadsheet = useCallback(
    async (fileId: string, preferredTitle?: string, preferredTab?: string) => {
      setSelectedFileId(fileId);
      setSelectedFileTitle(preferredTitle || '');
      setSelectedTabName(preferredTab || '');
      setAvailableTabs([]);

      if (!googleAccessToken) return;
      setLoadingTabs(true);
      setErrorMsg(null);
      try {
        const meta = await fetchSpreadsheetTabs(fileId, googleAccessToken);
        setSelectedFileTitle(meta.spreadsheetTitle || preferredTitle || 'Google Sheet');
        setAvailableTabs(meta.sheets);
        if (preferredTab && meta.sheets.some((s) => s.title === preferredTab)) {
          setSelectedTabName(preferredTab);
        } else if (meta.sheets.length > 0 && !preferredTab) {
          setSelectedTabName(meta.sheets[0].title);
        }
      } catch (err) {
        setErrorMsg(
          err instanceof Error ? err.message : 'ไม่สามารถอ่านแท็บในไฟล์ Google Sheet นี้ได้'
        );
      } finally {
        setLoadingTabs(false);
      }
    },
    [googleAccessToken]
  );

  useEffect(() => {
    if (!isOpen) return;
    setErrorMsg(null);
    setCopiedLink(false);
    setSearchQuery('');
    setAutoSyncSeconds(connection?.autoSyncSeconds ?? 5);

    if (connection?.sheetId) {
      setSelectedFileId(connection.sheetId);
      setSelectedFileTitle(connection.spreadsheetTitle || '');
      setSelectedTabName(connection.sheetName || '');
      setAvailableTabs(connection.availableSheets || []);
    } else {
      setSelectedFileId('');
      setSelectedFileTitle('');
      setSelectedTabName('');
      setAvailableTabs([]);
    }

    if (googleAccessToken) {
      void loadDriveFiles('');
      if (connection?.sheetId) {
        void loadTabsForSpreadsheet(
          connection.sheetId,
          connection.spreadsheetTitle,
          connection.sheetName
        );
      }
    }
  }, [connection, googleAccessToken, isOpen, loadDriveFiles, loadTabsForSpreadsheet]);

  if (!isOpen) return null;

  const shareUrl = connection ? buildGoogleSheetShareUrl(connection) : '';

  const handleCopyShareUrl = async () => {
    if (!shareUrl) return;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 2500);
    } catch {
      setErrorMsg('ไม่สามารถคัดลอกลิงก์อัตโนมัติได้ กรุณาคัดลอกลิงก์จากช่องด้านบนด้วยตนเอง');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFileId) {
      setErrorMsg('กรุณาเลือกไฟล์ Google Sheet ที่ต้องการเชื่อมต่อ');
      return;
    }
    setErrorMsg(null);
    try {
      const matchedTab = availableTabs.find((t) => t.title === selectedTabName);
      await onConnect({
        sheetId: selectedFileId,
        spreadsheetTitle: selectedFileTitle || undefined,
        sheetName: selectedTabName.trim() || undefined,
        gid: matchedTab ? String(matchedTab.sheetId) : undefined,
        autoSyncSeconds,
      });
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'ไม่สามารถเชื่อมต่อ Google Sheet ที่เลือกได้'
      );
    }
  };

  return (
    <div
      className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="google-sheet-picker-title"
      onClick={onClose}
    >
      <div
        className="max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-2xl border border-slate-200 bg-white shadow-xl dark:border-slate-700 dark:bg-slate-900"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 px-5 py-4 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300">
              <Sheet className="h-5 w-5" />
            </div>
            <div>
              <h2
                id="google-sheet-picker-title"
                className="text-base font-bold text-slate-900 dark:text-white"
              >
                เลือกชีตจากบัญชี Google
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-300">
                เชื่อมต่อกับ Google แล้วเลือกไฟล์และแท็บ Google Sheet เพื่อแสดงข้อมูลและซิงค์อัตโนมัติ
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="ปิดหน้าต่าง"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 p-5 text-xs">
          {/* Google Account Connection Card */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-950/50">
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex min-w-0 flex-1 items-center gap-2.5">
                {googleUser?.photoURL && (
                  <img
                    src={googleUser.photoURL}
                    alt={googleUser.displayName || 'Google Avatar'}
                    referrerPolicy="no-referrer"
                    className="h-8 w-8 shrink-0 rounded-full border border-slate-200 object-cover dark:border-slate-700"
                  />
                )}
                <div className="min-w-0 flex-1">
                  <div className="font-semibold text-slate-900 dark:text-white">
                    {googleUser
                      ? `บัญชี Google: ${googleUser.displayName || googleUser.email}`
                      : 'เชื่อมต่อบัญชี Google'}
                  </div>
                  <div className="mt-0.5 truncate text-[11px] text-slate-600 dark:text-slate-300">
                    {googleUser && googleAccessToken
                      ? `${googleUser.email} · พร้อมเลือกไฟล์ชีตจาก Google`
                      : googleUser
                        ? `${googleUser.email} · กรุณากดยืนยันสิทธิ์เพื่อโหลดรายการชีตล่าสุด`
                        : 'กรุณาเข้าสู่ระบบด้วยบัญชี Google เพื่อดูรายการไฟล์ Google Sheets ของคุณ'}
                  </div>
                </div>
              </div>

              {googleUser && googleAccessToken ? (
                <button
                  type="button"
                  onClick={() => void onSignOutGoogle()}
                  className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-[11px] font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  ออกจากระบบ
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => void onSignInGoogle()}
                  disabled={isSigningInGoogle}
                  className="gsi-material-button"
                >
                  <div className="gsi-material-button-state" />
                  <div className="gsi-material-button-content-wrapper">
                    <div className="gsi-material-button-icon">
                      <svg
                        version="1.1"
                        xmlns="http://www.w3.org/2000/svg"
                        viewBox="0 0 48 48"
                        style={{ display: 'block' }}
                      >
                        <path
                          fill="#EA4335"
                          d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                        />
                        <path
                          fill="#4285F4"
                          d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                        />
                        <path
                          fill="#FBBC05"
                          d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                        />
                        <path
                          fill="#34A853"
                          d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                        />
                        <path fill="none" d="M0 0h48v48H0z" />
                      </svg>
                    </div>
                    <span className="gsi-material-button-contents">
                      {isSigningInGoogle
                        ? 'กำลังเชื่อมต่อ...'
                        : googleUser
                          ? 'เชื่อมต่อสิทธิ์ Google Drive/Sheets'
                          : 'Sign in with Google'}
                    </span>
                  </div>
                </button>
              )}
            </div>

            {googleUser && savedSheets.length > 0 && (
              <div className="mt-2.5 border-t border-slate-200 pt-2.5 dark:border-slate-800">
                <div className="mb-1.5 text-[11px] font-medium text-slate-600 dark:text-slate-300">
                  ชีตที่เคยเชื่อมต่อไว้ในบัญชีของคุณ:
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {savedSheets.map((item) => (
                    <div
                      key={`${item.sheetId}-${item.sheetName || ''}`}
                      className={`inline-flex items-center rounded-lg border text-[11px] font-medium transition-colors ${
                        selectedFileId === item.sheetId
                          ? 'border-emerald-500 bg-emerald-50 text-emerald-800 dark:border-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-200'
                          : 'border-slate-300 bg-white text-slate-700 hover:border-emerald-400 hover:bg-emerald-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setAutoSyncSeconds(item.autoSyncSeconds ?? 5);
                          void loadTabsForSpreadsheet(
                            item.sheetId,
                            item.spreadsheetTitle,
                            item.sheetName
                          );
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-left"
                      >
                        <Sheet className="h-3 w-3 text-emerald-600 dark:text-emerald-400" />
                        <span className="max-w-[180px] truncate">
                          {item.spreadsheetTitle || 'Google Sheet'}
                          {item.sheetName ? ` (${item.sheetName})` : ''}
                        </span>
                      </button>
                      {onDeleteSavedSheet && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            void onDeleteSavedSheet(item.sheetId);
                          }}
                          title="ลบการเชื่อมต่อนี้ออกจากบัญชี"
                          aria-label={`ลบ ${item.spreadsheetTitle || 'Google Sheet'}`}
                          className="mr-1 rounded p-0.5 text-slate-400 hover:bg-rose-100 hover:text-rose-600 dark:hover:bg-rose-950/60 dark:hover:text-rose-300"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Google Sheets Browser (when connected with Drive/Sheets token) */}
          {googleAccessToken && (
            <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold text-slate-800 dark:text-slate-100">
                  รายการไฟล์ Google Sheets ในบัญชี Google
                </span>
                <button
                  type="button"
                  onClick={() => void loadDriveFiles(searchQuery)}
                  disabled={loadingFiles}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  <RefreshCw className={`h-3 w-3 ${loadingFiles ? 'animate-spin' : ''}`} />
                  รีเฟรชรายการ
                </button>
              </div>

              <div className="flex gap-2">
                <div className="relative flex-1">
                  <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        void loadDriveFiles(searchQuery);
                      }
                    }}
                    placeholder="ค้นหาชื่อไฟล์ Google Sheet..."
                    className="min-h-[36px] w-full rounded-lg border border-slate-300 bg-white pr-3 pl-8 text-xs text-slate-900 placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => void loadDriveFiles(searchQuery)}
                  disabled={loadingFiles}
                  className="min-h-[36px] rounded-lg border border-slate-300 bg-slate-50 px-3 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  ค้นหา
                </button>
              </div>

              <div className="max-h-52 space-y-1.5 overflow-y-auto pr-1">
                {loadingFiles ? (
                  <div className="flex items-center justify-center gap-2 py-8 text-slate-500 dark:text-slate-400">
                    <RefreshCw className="h-4 w-4 animate-spin" />
                    กำลังโหลดรายการ Google Sheets...
                  </div>
                ) : driveFiles.length === 0 ? (
                  <div className="rounded-lg border border-dashed border-slate-200 py-6 text-center text-slate-500 dark:border-slate-800 dark:text-slate-400">
                    ไม่พบไฟล์ Google Sheets ที่ตรงกับคำค้นหา
                  </div>
                ) : (
                  driveFiles.map((file) => {
                    const isSelected = selectedFileId === file.id;
                    return (
                      <button
                        key={file.id}
                        type="button"
                        onClick={() => void loadTabsForSpreadsheet(file.id, file.name)}
                        className={`flex w-full items-center justify-between gap-3 rounded-xl border px-3 py-2 text-left transition-colors ${
                          isSelected
                            ? 'border-emerald-500 bg-emerald-50/80 text-emerald-950 dark:border-emerald-600 dark:bg-emerald-950/50 dark:text-emerald-100'
                            : 'border-slate-200 bg-slate-50/50 text-slate-800 hover:border-emerald-300 hover:bg-emerald-50/30 dark:border-slate-800 dark:bg-slate-800/50 dark:text-slate-100'
                        }`}
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          <FileSpreadsheet
                            className={`h-4 w-4 shrink-0 ${
                              isSelected
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : 'text-slate-400'
                            }`}
                          />
                          <div className="min-w-0">
                            <div className="truncate font-semibold">{file.name}</div>
                            <div className="truncate text-[10px] text-slate-500 dark:text-slate-400">
                              {file.ownerName ? `${file.ownerName} · ` : ''}
                              {file.modifiedTime
                                ? `แก้ไขล่าสุด ${formatThaiDateTime(file.modifiedTime)}`
                                : 'Google Sheets'}
                            </div>
                          </div>
                        </div>
                        {isSelected && (
                          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                        )}
                      </button>
                    );
                  })
                )}
              </div>
            </div>
          )}

          {/* Selected Sheet Tab & Auto-Sync Frequency */}
          {selectedFileId && (
            <div className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 sm:grid-cols-2 dark:border-slate-800 dark:bg-slate-950/40">
              <div className="sm:col-span-2 flex items-center gap-2 text-emerald-800 dark:text-emerald-300">
                <FileSpreadsheet className="h-4 w-4 shrink-0" />
                <span className="truncate font-semibold">
                  ไฟล์ที่เลือก: {selectedFileTitle || 'Google Sheet'}
                </span>
              </div>

              <div>
                <label
                  htmlFor="gsheet-tab-select"
                  className="mb-1.5 block font-semibold text-slate-800 dark:text-slate-100"
                >
                  เลือกแท็บข้อมูล (Sheet Tab)
                </label>
                {loadingTabs ? (
                  <div className="flex min-h-[38px] items-center gap-2 rounded-xl border border-slate-300 bg-white px-3 text-slate-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
                    <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                    กำลังโหลดแท็บ...
                  </div>
                ) : availableTabs.length > 0 ? (
                  <select
                    id="gsheet-tab-select"
                    value={selectedTabName}
                    onChange={(e) => setSelectedTabName(e.target.value)}
                    className="min-h-[38px] w-full rounded-xl border border-slate-300 bg-white px-3 text-xs text-slate-900 focus:border-emerald-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  >
                    {availableTabs.map((tab) => (
                      <option key={tab.sheetId} value={tab.title}>
                        {tab.title}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    id="gsheet-tab-select"
                    type="text"
                    value={selectedTabName}
                    onChange={(e) => setSelectedTabName(e.target.value)}
                    placeholder="แท็บแรกอัตโนมัติ"
                    className="min-h-[38px] w-full rounded-xl border border-slate-300 bg-white px-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  />
                )}
              </div>

              <div>
                <label
                  htmlFor="gsheet-sync-interval"
                  className="mb-1.5 block font-semibold text-slate-800 dark:text-slate-100"
                >
                  ความถี่อัปเดตข้อมูลอัตโนมัติ
                </label>
                <select
                  id="gsheet-sync-interval"
                  value={autoSyncSeconds}
                  onChange={(e) => setAutoSyncSeconds(Number(e.target.value))}
                  className="min-h-[38px] w-full rounded-xl border border-slate-300 bg-white px-3 text-xs text-slate-900 focus:border-emerald-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                >
                  {SYNC_INTERVAL_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}

          {connection && (
            <div className="space-y-2.5">
              <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50/70 px-3 py-2 text-[11px] text-emerald-900 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-200">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                <span className="truncate">
                  จดจำการเชื่อมต่อ:{' '}
                  <strong>{connection.spreadsheetTitle || 'Google Sheet'}</strong>
                  {connection.sheetName ? ` · แท็บ "${connection.sheetName}"` : ''}
                </span>
              </div>

              <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-3 dark:border-slate-800 dark:bg-slate-950/50">
                <div className="mb-1.5 flex items-center gap-1.5 font-semibold text-slate-800 dark:text-slate-100">
                  <Share2 className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
                  <span>ลิงก์ส่งต่อให้ผู้อื่นใช้งานทันที</span>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    readOnly
                    value={shareUrl}
                    onFocus={(e) => e.currentTarget.select()}
                    aria-label="ลิงก์ส่งต่อเว็บแอป"
                    className="min-h-[34px] flex-1 rounded-lg border border-slate-300 bg-white px-2.5 font-mono text-[11px] text-slate-700 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                  />
                  <button
                    type="button"
                    onClick={() => void handleCopyShareUrl()}
                    className="inline-flex min-h-[34px] shrink-0 items-center gap-1 rounded-lg bg-blue-600 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-blue-700"
                  >
                    {copiedLink ? (
                      <>
                        <Check className="h-3.5 w-3.5" />
                        คัดลอกแล้ว
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" />
                        คัดลอกลิงก์
                      </>
                    )}
                  </button>
                </div>
                <p className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                  ผู้รับลิงก์เปิดเว็บแล้วระบบจะเชื่อมต่อและแสดงข้อมูลจากชีตนี้ทันที (หากไฟล์ไม่ได้เปิดแชร์สาธารณะ ผู้รับเพียงกดเชื่อมต่อ Google ของตนเอง)
                </p>
              </div>
            </div>
          )}

          {errorMsg && (
            <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-[11px] text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/50 dark:text-rose-200">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
              <span className="leading-relaxed">{errorMsg}</span>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-4 dark:border-slate-800">
            <div>
              {connection && (
                <button
                  type="button"
                  onClick={onDisconnect}
                  disabled={isConnecting}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700 hover:bg-rose-100 disabled:opacity-50 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300"
                >
                  <Unlink className="h-3.5 w-3.5" />
                  ตัดการเชื่อมต่อ
                </button>
              )}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="min-h-[38px] rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                ปิด
              </button>
              <button
                type="submit"
                disabled={isConnecting || !selectedFileId}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
              >
                {isConnecting ? (
                  <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Link2 className="h-3.5 w-3.5" />
                )}
                {isConnecting ? 'กำลังดึงข้อมูล...' : 'เชื่อมต่อและแสดงข้อมูล'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
