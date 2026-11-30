import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  Link2,
  RefreshCw,
  Share2,
  Sheet,
  Unlink,
  X,
} from 'lucide-react';
import { buildGoogleSheetShareUrl, parseGoogleSheetInput } from '../lib/googleSheets';
import { GoogleSheetConnectionInfo } from '../types/budget';

interface GoogleSheetModalProps {
  isOpen: boolean;
  connection: GoogleSheetConnectionInfo | null;
  isConnecting: boolean;
  onClose: () => void;
  onConnect: (input: {
    sheetId: string;
    sheetName?: string;
    gid?: string;
    autoSyncSeconds: number;
  }) => Promise<void>;
  onDisconnect: () => void;
}

const SYNC_INTERVAL_OPTIONS = [
  { value: 3, label: 'ทุก 3 วินาที (อัปเดตทันที)' },
  { value: 5, label: 'ทุก 5 วินาที (แนะนำ)' },
  { value: 10, label: 'ทุก 10 วินาที' },
  { value: 30, label: 'ทุก 30 วินาที' },
  { value: 0, label: 'อัปเดตด้วยตนเองเท่านั้น' },
];

export const GoogleSheetModal: React.FC<GoogleSheetModalProps> = ({
  isOpen,
  connection,
  isConnecting,
  onClose,
  onConnect,
  onDisconnect,
}) => {
  const [sheetInput, setSheetInput] = useState('');
  const [sheetName, setSheetName] = useState('');
  const [autoSyncSeconds, setAutoSyncSeconds] = useState<number>(5);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setSheetInput(connection?.sheetId || '');
    setSheetName(connection?.sheetName || '');
    setAutoSyncSeconds(connection?.autoSyncSeconds ?? 5);
    setErrorMsg(null);
    setCopiedLink(false);
  }, [connection, isOpen]);

  if (!isOpen) return null;

  const shareUrl = connection ? buildGoogleSheetShareUrl(connection) : '';

  const handleCopyShareUrl = async () => {
    if (!shareUrl) return;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 2500);
    } catch {
      setErrorMsg('ไม่สามารถคัดลอกอัตโนมัติได้ กรุณาคัดลอกลิงก์จากช่องด้านบนด้วยตนเอง');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    try {
      const parsed = parseGoogleSheetInput(sheetInput);
      await onConnect({
        sheetId: parsed.sheetId,
        sheetName: sheetName.trim() || undefined,
        gid: parsed.gid,
        autoSyncSeconds,
      });
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'ไม่สามารถเชื่อมต่อ Google Sheet ID ได้'
      );
    }
  };

  return (
    <div
      className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="google-sheet-modal-title"
      onClick={onClose}
    >
      <div
        className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-slate-200 bg-white shadow-xl dark:border-slate-700 dark:bg-slate-900"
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
                id="google-sheet-modal-title"
                className="text-base font-bold text-slate-900 dark:text-white"
              >
                เชื่อมต่อฐานข้อมูล Google Sheet ID
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-300">
                วาง Google Sheet ID หรือ URL ของ Google Sheets เพื่อซิงค์ข้อมูลอัตโนมัติ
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
          {/* Primary Input: Google Sheet ID or URL */}
          <div>
            <label
              htmlFor="gsheet-id-input"
              className="mb-1.5 block font-semibold text-slate-800 dark:text-slate-100"
            >
              Google Sheet ID หรือ ลิงก์ Google Sheets <span className="text-rose-500">*</span>
            </label>
            <input
              id="gsheet-id-input"
              type="text"
              value={sheetInput}
              onChange={(e) => setSheetInput(e.target.value)}
              placeholder="เช่น 1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms หรือวาง URL เต็ม"
              required
              className="min-h-[40px] w-full rounded-xl border border-slate-300 bg-white px-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            />
            <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
              รองรับทั้งรหัส Sheet ID (หลัง <code className="font-mono">/d/</code>), ลิงก์แชร์ปกติ หรือลิงก์เผยแพร่บนเว็บ (<code className="font-mono">/d/e/...</code>)
            </p>
          </div>

          {/* Sheet Tab Name & Sync Frequency */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="gsheet-tab-input"
                className="mb-1.5 block font-semibold text-slate-800 dark:text-slate-100"
              >
                ชื่อแท็บชีต (ถ้ามีหลายแท็บ)
              </label>
              {connection?.availableSheets && connection.availableSheets.length > 0 ? (
                <select
                  id="gsheet-tab-input"
                  value={sheetName}
                  onChange={(e) => setSheetName(e.target.value)}
                  className="min-h-[38px] w-full rounded-xl border border-slate-300 bg-white px-3 text-xs text-slate-900 focus:border-emerald-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                >
                  <option value="">แท็บแรกอัตโนมัติ</option>
                  {connection.availableSheets.map((s) => (
                    <option key={s.sheetId} value={s.title}>
                      {s.title}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  id="gsheet-tab-input"
                  type="text"
                  value={sheetName}
                  onChange={(e) => setSheetName(e.target.value)}
                  placeholder="เว้นว่าง = อ่านแท็บแรกอัตโนมัติ"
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

          {/* Quick Share Guide */}
          <div className="rounded-xl border border-blue-200/80 bg-blue-50/60 px-3.5 py-2.5 text-[11px] leading-relaxed text-blue-950 dark:border-blue-900/60 dark:bg-blue-950/30 dark:text-blue-200">
            <strong>วิธีตั้งค่า Google Sheet ให้เชื่อมต่อได้ทันที:</strong> ในไฟล์ Google Sheets กดปุ่ม{' '}
            <strong>แชร์ (Share)</strong> → เปลี่ยนการเข้าถึงเป็น{' '}
            <strong>"ทุกคนที่มีลิงก์" (Anyone with the link)</strong> → สิทธิ์{' '}
            <strong>ผู้มีสิทธิ์อ่าน</strong> (หรือใช้{' '}
            <strong>ไฟล์ → แชร์ → เผยแพร่ไปยังเว็บ</strong>) แล้ววาง Sheet ID หรือ URL ได้เลย
          </div>

          {connection && (
            <div className="space-y-2.5">
              <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50/70 px-3 py-2 text-[11px] text-emerald-900 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-200">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                <span className="truncate">
                  จดจำการเชื่อมต่อ Sheet ID: <strong className="font-mono">{connection.sheetId}</strong> แล้ว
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
                  ผู้รับลิงก์เปิดเว็บแล้วระบบจะเชื่อมต่อและแสดงข้อมูลจาก Google Sheet นี้ทันทีโดยไม่ต้องกรอก Sheet ID ใหม่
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
                ยกเลิก
              </button>
              <button
                type="submit"
                disabled={isConnecting || !sheetInput.trim()}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
              >
                {isConnecting ? (
                  <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Link2 className="h-3.5 w-3.5" />
                )}
                {isConnecting ? 'กำลังดึงข้อมูล...' : 'เชื่อมต่อและโหลดข้อมูล'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
