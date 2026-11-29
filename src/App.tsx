import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Coins,
  FileSpreadsheet,
  Filter,
  Menu,
  Moon,
  Radio,
  Receipt,
  RefreshCw,
  RotateCcw,
  Sun,
  TrendingUp,
  Unlink,
  UploadCloud,
  Wallet,
  X,
} from 'lucide-react';
import { BudgetCharts } from './components/BudgetCharts';
import { ConfirmDialog } from './components/ConfirmDialog';
import { ExecutiveReport } from './components/ExecutiveReport';
import { ImportModal } from './components/ImportModal';
import { OffCanvasSidebar } from './components/OffCanvasSidebar';
import { ProjectTrackingBoard } from './components/ProjectTrackingBoard';
import { SheetsModal } from './components/SheetsModal';
import {
  ATTACHED_DB_FILE_PATH,
  readAttachedFileDatabase,
} from './lib/attachedFileDb';
import {
  extractSheetReference,
  pushViaAppsScript,
  readPublicSheetById,
} from './lib/googleSheets';
import {
  BudgetCeiling,
  BudgetRecord,
  ConfirmDialogState,
  DEFAULT_UNITS,
  DepartmentUnit,
  FISCAL_PERIODS,
  FISCAL_YEARS,
  FiscalPeriodFilter,
  FiscalYear,
  ProjectRiskLevel,
  ProjectTrackingStage,
  RecordStatus,
  SheetConnectionInfo,
} from './types/budget';
import {
  formatCurrencyTHB,
  formatPercent,
  formatThaiDateTime,
  matchesQuarterFilter,
} from './utils/formatters';
import { buildStarterTemplate2570 } from './utils/starterTemplate';

const STORAGE_STATE_KEY = 'thai_budget_2570_state_v3';
const STORAGE_SHEET_META_KEY = 'thai_budget_2570_sheet_meta';
const STORAGE_ATTACHED_DB_HASH_KEY = 'thai_budget_2570_attached_db_hash';
const STORAGE_THEME_KEY = 'thai_budget_2570_theme';
const SYNC_CHANNEL_NAME = 'thai_budget_2570_realtime_sync';
const ATTACHED_DB_POLL_INTERVAL_MS = 3000;
const CDD_EMBLEM_URL =
  'https://upload.wikimedia.org/wikipedia/commons/f/fb/Emblem_of_the_Community_Development_Department.svg';

type ActiveWorkspaceView = 'dashboard' | 'tracking';

interface PersistedAppState {
  selectedYear: FiscalYear;
  units: DepartmentUnit[];
  ceilings: BudgetCeiling[];
  records: BudgetRecord[];
  hasUnsyncedChanges: boolean;
  updatedAt: string;
}

function normalizeLegacyUnitNames(state: PersistedAppState): PersistedAppState {
  const renameIfLegacy = (name: string, unitId?: string) =>
    unitId === 'unit-07' || name === 'ฝ่ายบริหารทั่วไป' ? 'ฝ่ายอำนวยการ' : name;

  return {
    ...state,
    units: state.units.map((u) => ({
      ...u,
      name: renameIfLegacy(u.name, u.id),
    })),
    ceilings: state.ceilings.map((c) => ({
      ...c,
      unitName: renameIfLegacy(c.unitName, c.unitId),
    })),
    records: state.records.map((r) => ({
      ...r,
      unitName: renameIfLegacy(r.unitName, r.unitId),
    })),
  };
}

function loadPersistedState(): PersistedAppState | null {
  try {
    const raw = localStorage.getItem(STORAGE_STATE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PersistedAppState>;
    if (!parsed || typeof parsed !== 'object') return null;
    return normalizeLegacyUnitNames({
      selectedYear:
        parsed.selectedYear && ['2568', '2569', '2570', '2571'].includes(parsed.selectedYear)
          ? parsed.selectedYear
          : '2570',
      units: Array.isArray(parsed.units) && parsed.units.length > 0 ? parsed.units : DEFAULT_UNITS,
      ceilings: Array.isArray(parsed.ceilings) ? parsed.ceilings : [],
      records: Array.isArray(parsed.records) ? parsed.records : [],
      hasUnsyncedChanges: Boolean(parsed.hasUnsyncedChanges),
      updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : new Date().toISOString(),
    });
  } catch {
    return null;
  }
}

interface NoticeBanner {
  type: 'success' | 'error' | 'info';
  message: string;
}

export default function App() {
  const initialState = useMemo(() => {
    const saved = loadPersistedState();
    let hasSheetConnection = false;
    try {
      const sheetMeta = localStorage.getItem(STORAGE_SHEET_META_KEY);
      if (sheetMeta) {
        const parsedMeta = JSON.parse(sheetMeta) as Partial<SheetConnectionInfo>;
        hasSheetConnection = Boolean(parsedMeta?.spreadsheetId);
      }
    } catch {
      hasSheetConnection = false;
    }

    if (saved && (hasSheetConnection || saved.records.length > 0)) {
      return saved;
    }

    const starter = buildStarterTemplate2570('2570');
    return {
      selectedYear: '2570' as FiscalYear,
      units: saved?.units && saved.units.length > 0 ? saved.units : DEFAULT_UNITS,
      ceilings: starter.ceilings,
      records: starter.records,
      hasUnsyncedChanges: false,
      updatedAt: new Date().toISOString(),
    };
  }, []);

  // Theme state (properly wired with @custom-variant dark in index.css)
  const [isDark, setIsDark] = useState<boolean>(() => {
    try {
      return localStorage.getItem(STORAGE_THEME_KEY) === 'dark';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    const root = document.documentElement;
    if (isDark) {
      root.classList.add('dark');
      localStorage.setItem(STORAGE_THEME_KEY, 'dark');
    } else {
      root.classList.remove('dark');
      localStorage.setItem(STORAGE_THEME_KEY, 'light');
    }
  }, [isDark]);

  // Workspace Navigation View
  const [activeView, setActiveView] = useState<ActiveWorkspaceView>('dashboard');

  // Filters
  const [selectedYear, setSelectedYear] = useState<FiscalYear>(
    initialState?.selectedYear || '2570'
  );
  const [selectedPeriod, setSelectedPeriod] = useState<FiscalPeriodFilter>('ALL');
  const [selectedUnitId, setSelectedUnitId] = useState<string>('ALL');

  // Core Budget Data (always persisted in localStorage)
  const [units, setUnits] = useState<DepartmentUnit[]>(initialState?.units || DEFAULT_UNITS);
  const [ceilings, setCeilings] = useState<BudgetCeiling[]>(initialState?.ceilings || []);
  const [records, setRecords] = useState<BudgetRecord[]>(initialState?.records || []);
  const [hasUnsyncedChanges, setHasUnsyncedChanges] = useState<boolean>(
    initialState?.hasUnsyncedChanges || false
  );

  // Login-Free Google Sheet ID & Real-Time Sync State
  const [logoLoadError, setLogoLoadError] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const [isRefreshingAttachedDb, setIsRefreshingAttachedDb] = useState(false);
  const [attachedDbSyncedAt, setAttachedDbSyncedAt] = useState<string | null>(null);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [sheetsModalOpen, setSheetsModalOpen] = useState(false);
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [remoteUpdatePending, setRemoteUpdatePending] = useState(false);
  const [systemRefreshKey, setSystemRefreshKey] = useState(0);
  const [connection, setConnection] = useState<SheetConnectionInfo | null>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_SHEET_META_KEY);
      if (!saved) return null;
      const parsed = JSON.parse(saved) as Partial<SheetConnectionInfo>;
      if (!parsed.spreadsheetId) return null;
      return {
        spreadsheetId: parsed.spreadsheetId,
        gid: parsed.gid,
        tabName: parsed.tabName,
        spreadsheetTitle:
          parsed.spreadsheetTitle || `Google Sheet (${parsed.spreadsheetId.slice(0, 8)}...)`,
        spreadsheetUrl:
          parsed.spreadsheetUrl ||
          `https://docs.google.com/spreadsheets/d/${parsed.spreadsheetId}/edit`,
        sheetNames: Array.isArray(parsed.sheetNames) ? parsed.sheetNames : ['Sheet1'],
        appsScriptUrl: parsed.appsScriptUrl,
        autoSyncEnabled: parsed.autoSyncEnabled ?? true,
        pollIntervalSec: parsed.pollIntervalSec ?? 15,
        lastSyncedAt: parsed.lastSyncedAt ?? null,
        lastRemoteHash: parsed.lastRemoteHash,
      };
    } catch {
      return null;
    }
  });

  // Feedback & Confirm Dialog
  const [notice, setNotice] = useState<NoticeBanner | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);
  const [confirmDialog, setConfirmDialog] = useState<ConfirmDialogState>({
    isOpen: false,
    title: '',
    description: '',
    confirmLabel: 'ยืนยัน',
    onConfirm: () => {},
  });

  const tabIdRef = useRef(`tab-${Math.random().toString(36).slice(2, 8)}`);
  const isApplyingExternalSyncRef = useRef(false);
  const hasUnsyncedRef = useRef(hasUnsyncedChanges);
  hasUnsyncedRef.current = hasUnsyncedChanges;
  const connectionRef = useRef(connection);
  connectionRef.current = connection;
  const isSyncingRef = useRef(isSyncing);
  isSyncingRef.current = isSyncing;
  const isFetchingAttachedRef = useRef(false);
  const recordsRef = useRef(records);
  recordsRef.current = records;
  const ceilingsRef = useRef(ceilings);
  ceilingsRef.current = ceilings;
  const unitsRef = useRef(units);
  unitsRef.current = units;
  const lastAttachedHashRef = useRef<string | null>(
    (() => {
      try {
        return localStorage.getItem(STORAGE_ATTACHED_DB_HASH_KEY);
      } catch {
        return null;
      }
    })()
  );

  const showNotice = useCallback((type: NoticeBanner['type'], message: string) => {
    setNotice({ type, message });
  }, []);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(null), 6000);
    return () => window.clearTimeout(timer);
  }, [notice]);

  // Real-time localStorage persistence + BroadcastChannel cross-tab sync
  useEffect(() => {
    if (isApplyingExternalSyncRef.current) {
      isApplyingExternalSyncRef.current = false;
      return;
    }

    const payload: PersistedAppState = {
      selectedYear,
      units,
      ceilings,
      records,
      hasUnsyncedChanges,
      updatedAt: new Date().toISOString(),
    };

    try {
      localStorage.setItem(STORAGE_STATE_KEY, JSON.stringify(payload));
    } catch {
      // ignore storage quota errors
    }

    if (typeof BroadcastChannel !== 'undefined') {
      try {
        const ch = new BroadcastChannel(SYNC_CHANNEL_NAME);
        ch.postMessage({ sender: tabIdRef.current, state: payload });
        ch.close();
      } catch {
        // ignore BroadcastChannel errors
      }
    }
  }, [ceilings, hasUnsyncedChanges, records, selectedYear, units]);

  useEffect(() => {
    try {
      if (connection) {
        localStorage.setItem(STORAGE_SHEET_META_KEY, JSON.stringify(connection));
      } else {
        localStorage.removeItem(STORAGE_SHEET_META_KEY);
      }
    } catch {
      // ignore storage errors
    }
  }, [connection]);

  // Listen for live updates from other browser tabs
  useEffect(() => {
    const applyIncoming = (incoming: PersistedAppState) => {
      isApplyingExternalSyncRef.current = true;
      setSelectedYear(incoming.selectedYear);
      setUnits(incoming.units);
      setCeilings(incoming.ceilings);
      setRecords(incoming.records);
      setHasUnsyncedChanges(incoming.hasUnsyncedChanges);
    };

    let ch: BroadcastChannel | null = null;
    if (typeof BroadcastChannel !== 'undefined') {
      try {
        ch = new BroadcastChannel(SYNC_CHANNEL_NAME);
        ch.onmessage = (
          evt: MessageEvent<{
            sender?: string;
            type?: 'sheet_disconnected';
            state?: PersistedAppState;
          }>
        ) => {
          if (evt.data?.sender === tabIdRef.current) return;
          if (evt.data?.type === 'sheet_disconnected') {
            setConnection(null);
            setRemoteUpdatePending(false);
            setSidebarOpen(false);
            setSheetsModalOpen(false);
            setIsSyncing(false);
            setActiveView('dashboard');
            setSelectedPeriod('ALL');
            setSelectedUnitId('ALL');
            setSystemRefreshKey((k) => k + 1);
          }
          if (evt.data?.state) {
            applyIncoming(evt.data.state);
          }
        };
      } catch {
        ch = null;
      }
    }

    const onStorage = (e: StorageEvent) => {
      if (e.key === STORAGE_STATE_KEY && e.newValue) {
        try {
          const parsed = JSON.parse(e.newValue) as PersistedAppState;
          applyIncoming(parsed);
        } catch {
          // ignore
        }
      } else if (e.key === STORAGE_SHEET_META_KEY) {
        try {
          const nextConn = e.newValue ? (JSON.parse(e.newValue) as SheetConnectionInfo) : null;
          setConnection(nextConn);
          if (!nextConn) {
            setRemoteUpdatePending(false);
            setSheetsModalOpen(false);
            setSystemRefreshKey((k) => k + 1);
          }
        } catch {
          // ignore
        }
      }
    };

    window.addEventListener('storage', onStorage);
    return () => {
      if (ch) ch.close();
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  const performReadFromPublicSheet = useCallback(
    async (opts: {
      spreadsheetId: string;
      gid?: string;
      tabName?: string;
      customTitle?: string;
      appsScriptUrl?: string;
      autoSyncEnabled?: boolean;
      pollIntervalSec?: number;
      mode: 'manual' | 'background';
      forceOverwrite?: boolean;
    }) => {
      if (isSyncingRef.current) return;
      setIsSyncing(true);
      try {
        const result = await readPublicSheetById({
          spreadsheetId: opts.spreadsheetId,
          gid: opts.gid,
          tabName: opts.tabName,
          fiscalYear: selectedYear,
          units,
          existingConnection: connectionRef.current,
        });

        const nextConnection: SheetConnectionInfo = {
          ...result.info,
          spreadsheetTitle:
            opts.customTitle ||
            connectionRef.current?.spreadsheetTitle ||
            result.info.spreadsheetTitle,
          appsScriptUrl:
            opts.appsScriptUrl !== undefined
              ? opts.appsScriptUrl
              : connectionRef.current?.appsScriptUrl,
          autoSyncEnabled:
            opts.autoSyncEnabled !== undefined
              ? opts.autoSyncEnabled
              : connectionRef.current?.autoSyncEnabled ?? true,
          pollIntervalSec:
            opts.pollIntervalSec !== undefined
              ? opts.pollIntervalSec
              : connectionRef.current?.pollIntervalSec ?? 15,
        };

        const prevHash = connectionRef.current?.lastRemoteHash;
        const hashChanged = !prevHash || prevHash !== result.remoteHash;

        if (opts.mode === 'background') {
          if (!connectionRef.current) return;
          if (!hashChanged) {
            setConnection((prev) =>
              prev ? { ...prev, lastSyncedAt: nextConnection.lastSyncedAt } : null
            );
            return;
          }
          if (hasUnsyncedRef.current && !opts.forceOverwrite) {
            setRemoteUpdatePending(true);
            setConnection((prev) =>
              prev ? { ...prev, lastSyncedAt: nextConnection.lastSyncedAt } : nextConnection
            );
            return;
          }
        }

        if (
          result.records.length === 0 &&
          result.ceilings.length === 0 &&
          records.length > 0 &&
          !opts.forceOverwrite
        ) {
          setConnection(nextConnection);
          setHasUnsyncedChanges(true);
          if (opts.mode === 'manual') {
            showNotice(
              'info',
              `เชื่อมต่อ "${nextConnection.spreadsheetTitle}" สำเร็จ (ชีตยังไม่มีข้อมูล ระบบยังคงข้อมูลปัจจุบันในเครื่องไว้ครบ)`
            );
          }
          return;
        }

        setRecords(result.records);
        if (result.ceilings.length > 0) {
          setCeilings(result.ceilings);
        }
        if (result.units.length > 0) {
          setUnits(result.units);
        }
        setConnection(nextConnection);
        setHasUnsyncedChanges(false);
        setRemoteUpdatePending(false);

        if (opts.mode === 'manual') {
          showNotice(
            'success',
            `ซิงค์ข้อมูลจาก Google Sheet "${nextConnection.spreadsheetTitle}" สำเร็จ (${result.records.length} รายการ)`
          );
        }
      } catch (err) {
        if (opts.mode === 'manual') {
          const msg =
            err instanceof Error ? err.message : 'ไม่สามารถอ่านข้อมูลจาก Google Sheet ID นี้ได้';
          showNotice('error', msg);
        }
      } finally {
        setIsSyncing(false);
      }
    },
    [records.length, selectedYear, showNotice, units]
  );

  // Real-time background polling for linked Google Sheet ID + tab visibility resume sync
  useEffect(() => {
    if (!connection?.spreadsheetId || !connection.autoSyncEnabled) return;

    const intervalMs = Math.max(10, connection.pollIntervalSec || 15) * 1000;
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        performReadFromPublicSheet({
          spreadsheetId: connection.spreadsheetId,
          gid: connection.gid,
          tabName: connection.tabName,
          mode: 'background',
        });
      }
    }, intervalMs);

    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        performReadFromPublicSheet({
          spreadsheetId: connection.spreadsheetId,
          gid: connection.gid,
          tabName: connection.tabName,
          mode: 'background',
        });
      }
    };
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [
    connection?.autoSyncEnabled,
    connection?.gid,
    connection?.pollIntervalSec,
    connection?.spreadsheetId,
    connection?.tabName,
    performReadFromPublicSheet,
  ]);

  // Always-on attached file database sync (/assets/aistudio/S01_4f084111)
  const syncFromAttachedFileDatabase = useCallback(
    async (opts: { mode: 'init' | 'poll' | 'manual' | 'reset'; forceOverwrite?: boolean }) => {
      if (connectionRef.current && opts.mode !== 'reset') return;
      if (isFetchingAttachedRef.current) return;

      isFetchingAttachedRef.current = true;
      const showSpinner = opts.mode === 'manual' || opts.mode === 'reset';
      if (showSpinner) {
        setIsRefreshingAttachedDb(true);
      }

      try {
        const snapshot = await readAttachedFileDatabase('2570', unitsRef.current);
        if (connectionRef.current && opts.mode !== 'reset') return;

        const prevHash = lastAttachedHashRef.current;
        const hashChanged = !prevHash || prevHash !== snapshot.hash;
        const current2570Records = recordsRef.current.filter((r) => r.fiscalYear === '2570');
        const hasNo2570Records = current2570Records.length === 0;
        const shouldApplyRecords =
          Boolean(opts.forceOverwrite) ||
          opts.mode === 'reset' ||
          hasNo2570Records ||
          hashChanged;

        setAttachedDbSyncedAt(snapshot.fetchedAt);

        if (shouldApplyRecords && snapshot.records.length > 0) {
          if (opts.mode === 'reset' || opts.forceOverwrite) {
            setRecords(snapshot.records);
            setCeilings(snapshot.ceilings);
          } else {
            setRecords((prev) => [
              ...snapshot.records,
              ...prev.filter((r) => r.fiscalYear !== '2570'),
            ]);
            setCeilings((prev) => {
              const otherYears = prev.filter((c) => c.fiscalYear !== '2570');
              return [...snapshot.ceilings, ...otherYears];
            });
          }
          setHasUnsyncedChanges(false);
        }

        lastAttachedHashRef.current = snapshot.hash;
        try {
          localStorage.setItem(STORAGE_ATTACHED_DB_HASH_KEY, snapshot.hash);
        } catch {
          // ignore storage errors
        }

        if (opts.mode === 'manual') {
          showNotice(
            'success',
            `อัปเดตข้อมูลล่าสุดจากฐานข้อมูลไฟล์ S01 สำเร็จ (${snapshot.records.length} รายการ)`
          );
        } else if (opts.mode === 'poll' && prevHash && hashChanged) {
          showNotice(
            'info',
            `ตรวจพบการเปลี่ยนแปลงในฐานข้อมูลไฟล์ S01 และอัปเดตทันทีแล้ว (${snapshot.records.length} รายการ)`
          );
        }
      } catch (err) {
        if (opts.mode === 'manual') {
          const msg =
            err instanceof Error
              ? err.message
              : `ไม่สามารถโหลดข้อมูลล่าสุดจาก ${ATTACHED_DB_FILE_PATH} ได้`;
          showNotice('error', msg);
        }
      } finally {
        isFetchingAttachedRef.current = false;
        if (showSpinner) {
          setIsRefreshingAttachedDb(false);
        }
      }
    },
    [showNotice]
  );

  // Continuous live polling + immediate focus/visibility refresh when connected to S01 file
  useEffect(() => {
    if (connection?.spreadsheetId) return;

    void syncFromAttachedFileDatabase({ mode: 'init' });

    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void syncFromAttachedFileDatabase({ mode: 'poll' });
      }
    }, ATTACHED_DB_POLL_INTERVAL_MS);

    const onVisibilityOrFocus = () => {
      if (document.visibilityState === 'visible') {
        void syncFromAttachedFileDatabase({ mode: 'poll' });
      }
    };

    document.addEventListener('visibilitychange', onVisibilityOrFocus);
    window.addEventListener('focus', onVisibilityOrFocus);

    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibilityOrFocus);
      window.removeEventListener('focus', onVisibilityOrFocus);
    };
  }, [connection?.spreadsheetId, syncFromAttachedFileDatabase]);

  // Auto two-way push when Apps Script Web App URL + autoSyncEnabled are configured
  useEffect(() => {
    if (!hasUnsyncedChanges || !connection?.appsScriptUrl || !connection.autoSyncEnabled) {
      return;
    }

    const timer = window.setTimeout(async () => {
      try {
        const res = await pushViaAppsScript(connection.appsScriptUrl!, {
          spreadsheetId: connection.spreadsheetId,
          ceilings,
          records,
          units,
        });
        setHasUnsyncedChanges(false);
        setConnection((prev) =>
          prev
            ? {
                ...prev,
                spreadsheetTitle: res.title || prev.spreadsheetTitle,
                lastSyncedAt: res.updatedAt,
              }
            : prev
        );
      } catch {
        // Keep hasUnsyncedChanges=true so user can retry manually
      }
    }, 1200);

    return () => window.clearTimeout(timer);
  }, [
    ceilings,
    connection?.appsScriptUrl,
    connection?.autoSyncEnabled,
    connection?.spreadsheetId,
    hasUnsyncedChanges,
    records,
    units,
  ]);

  const handleConnectSheetId = async (params: {
    inputUrlOrId: string;
    tabName?: string;
    customTitle?: string;
    appsScriptUrl?: string;
    autoSyncEnabled: boolean;
    pollIntervalSec: number;
  }) => {
    const ref = extractSheetReference(params.inputUrlOrId);
    if (!ref) {
      showNotice('error', 'รูปแบบ Google Sheet URL หรือ Sheet ID ไม่ถูกต้อง');
      return;
    }

    await performReadFromPublicSheet({
      spreadsheetId: ref.spreadsheetId,
      gid: ref.gid,
      tabName: params.tabName,
      customTitle: params.customTitle,
      appsScriptUrl: params.appsScriptUrl,
      autoSyncEnabled: params.autoSyncEnabled,
      pollIntervalSec: params.pollIntervalSec,
      mode: 'manual',
      forceOverwrite: true,
    });
    setSheetsModalOpen(false);
  };

  const handleUpdateSyncSettings = (patch: {
    autoSyncEnabled?: boolean;
    pollIntervalSec?: number;
    tabName?: string;
    appsScriptUrl?: string;
    spreadsheetTitle?: string;
  }) => {
    setConnection((prev) => (prev ? { ...prev, ...patch } : null));
    showNotice('success', 'บันทึกการตั้งค่าการซิงค์ Real-Time เรียบร้อยแล้ว');
  };

  const handlePullFromSheets = async () => {
    if (!connection) {
      setSheetsModalOpen(true);
      return;
    }

    if (hasUnsyncedChanges) {
      setConfirmDialog({
        isOpen: true,
        title: 'ยืนยันการดึงข้อมูลล่าสุดจาก Google Sheet?',
        description: `พบการแก้ไขในเครื่องที่ยังไม่ได้ส่งกลับขึ้น "${connection.spreadsheetTitle}" ต้องการโหลดข้อมูลล่าสุดจาก Sheet มาทับหรือไม่`,
        confirmLabel: 'ดึงข้อมูลล่าสุดจาก Sheet',
        tone: 'primary',
        onConfirm: async () => {
          setConfirmBusy(true);
          await performReadFromPublicSheet({
            spreadsheetId: connection.spreadsheetId,
            gid: connection.gid,
            tabName: connection.tabName,
            mode: 'manual',
            forceOverwrite: true,
          });
          setConfirmBusy(false);
          setConfirmDialog((prev) => ({ ...prev, isOpen: false }));
        },
      });
      return;
    }

    await performReadFromPublicSheet({
      spreadsheetId: connection.spreadsheetId,
      gid: connection.gid,
      tabName: connection.tabName,
      mode: 'manual',
      forceOverwrite: true,
    });
  };

  const handlePushToSheets = async () => {
    if (!connection) {
      setSheetsModalOpen(true);
      return;
    }
    if (!connection.appsScriptUrl) {
      showNotice(
        'info',
        'กรุณาเพิ่ม Google Apps Script Web App URL ในหน้าตั้งค่า Google Sheet ID เพื่อเปิดใช้งานการเขียนข้อมูลกลับขึ้น Sheet โดยไม่ต้อง Login'
      );
      setSheetsModalOpen(true);
      return;
    }

    setIsSyncing(true);
    try {
      const res = await pushViaAppsScript(connection.appsScriptUrl, {
        spreadsheetId: connection.spreadsheetId,
        ceilings,
        records,
        units,
      });
      setHasUnsyncedChanges(false);
      setConnection((prev) =>
        prev
          ? {
              ...prev,
              spreadsheetTitle: res.title || prev.spreadsheetTitle,
              lastSyncedAt: res.updatedAt,
            }
          : prev
      );
      showNotice('success', `บันทึกข้อมูลกลับขึ้น Google Sheet "${connection.spreadsheetTitle}" สำเร็จ`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'ส่งข้อมูลขึ้น Google Sheet ไม่สำเร็จ';
      showNotice('error', msg);
    } finally {
      setIsSyncing(false);
    }
  };

  const handleDisconnectSheet = () => {
    if (!connection) return;
    const targetSheet = connection;
    setConfirmDialog({
      isOpen: true,
      title: 'ยืนยันยกเลิกการเชื่อมต่อ Google Sheet?',
      description: `ต้องการยกเลิกการเชื่อมต่อกับ "${targetSheet.spreadsheetTitle}" และกลับไปใช้ฐานข้อมูลหลักไฟล์ S01 ตลอดเวลาหรือไม่`,
      details: [
        `Sheet ID: ${targetSheet.spreadsheetId}`,
        'หยุดการซิงค์กับ Google Sheet นี้ทันที',
        'เชื่อมต่อและแสดงข้อมูลจากไฟล์ฐานข้อมูล S01 ตลอดเวลาทันที',
      ],
      confirmLabel: 'ยืนยันยกเลิกและเชื่อมไฟล์ S01',
      cancelLabel: 'กลับไปก่อน',
      tone: 'danger',
      onConfirm: () => {
        setConfirmBusy(true);
        try {
          localStorage.removeItem(STORAGE_SHEET_META_KEY);
          localStorage.removeItem(STORAGE_ATTACHED_DB_HASH_KEY);
          localStorage.removeItem('thai_budget_2570_state_v1');
          localStorage.removeItem('thai_budget_2570_state_v2');
        } catch {
          // ignore storage errors
        }

        const starter = buildStarterTemplate2570('2570');
        const resetPayload: PersistedAppState = {
          selectedYear: '2570',
          units: DEFAULT_UNITS,
          ceilings: starter.ceilings,
          records: starter.records,
          hasUnsyncedChanges: false,
          updatedAt: new Date().toISOString(),
        };

        try {
          localStorage.setItem(STORAGE_STATE_KEY, JSON.stringify(resetPayload));
        } catch {
          // ignore storage quota errors
        }

        if (typeof BroadcastChannel !== 'undefined') {
          try {
            const ch = new BroadcastChannel(SYNC_CHANNEL_NAME);
            ch.postMessage({
              sender: tabIdRef.current,
              type: 'sheet_disconnected',
              state: resetPayload,
            });
            ch.close();
          } catch {
            // ignore BroadcastChannel errors
          }
        }

        connectionRef.current = null;
        lastAttachedHashRef.current = null;
        hasUnsyncedRef.current = false;
        isApplyingExternalSyncRef.current = false;
        setConnection(null);
        setUnits(DEFAULT_UNITS);
        setCeilings(starter.ceilings);
        setRecords(starter.records);
        setSelectedYear('2570');
        setActiveView('dashboard');
        setIsSyncing(false);
        setRemoteUpdatePending(false);
        setHasUnsyncedChanges(false);
        setSidebarOpen(false);
        setSheetsModalOpen(false);
        setImportModalOpen(false);
        setSelectedPeriod('ALL');
        setSelectedUnitId('ALL');
        setSystemRefreshKey((k) => k + 1);
        setConfirmBusy(false);
        setConfirmDialog((prev) => ({ ...prev, isOpen: false }));
        void syncFromAttachedFileDatabase({ mode: 'reset', forceOverwrite: true });
        showNotice(
          'success',
          'ยกเลิกการเชื่อมต่อ Google Sheet และกลับมาเชื่อมต่อฐานข้อมูลไฟล์ S01 ตลอดเวลาเรียบร้อยแล้ว'
        );
      },
    });
  };

  // Filtered Data by Fiscal Year, Period (Quarter), and Unit
  const yearCeilings = useMemo(() => {
    return ceilings.filter((c) => {
      if (c.fiscalYear !== selectedYear) return false;
      if (selectedUnitId !== 'ALL' && c.unitId !== 'ALL' && c.unitId !== selectedUnitId) {
        return false;
      }
      return true;
    });
  }, [ceilings, selectedYear, selectedUnitId]);

  const filteredRecords = useMemo(() => {
    return records.filter((r) => {
      if (r.fiscalYear !== selectedYear) return false;
      if (selectedUnitId !== 'ALL' && r.unitId !== selectedUnitId) return false;
      if (!matchesQuarterFilter(r, selectedPeriod)) {
        return false;
      }
      return true;
    });
  }, [records, selectedYear, selectedUnitId, selectedPeriod]);

  // Executive Datasets (across all 7 units for comparative reporting)
  const yearCeilingsAllUnits = useMemo(
    () => ceilings.filter((c) => c.fiscalYear === selectedYear),
    [ceilings, selectedYear]
  );

  const yearRecordsForExecutive = useMemo(() => {
    return records.filter((r) => {
      if (r.fiscalYear !== selectedYear) return false;
      if (!matchesQuarterFilter(r, selectedPeriod)) {
        return false;
      }
      return true;
    });
  }, [records, selectedYear, selectedPeriod]);

  const selectedPeriodLabel = useMemo(() => {
    if (selectedPeriod === 'ALL') {
      return `ทั้งปีงบประมาณ พ.ศ. ${selectedYear} (ต.ค. – ก.ย.)`;
    }
    return FISCAL_PERIODS.find((p) => p.value === selectedPeriod)?.label || selectedPeriod;
  }, [selectedPeriod, selectedYear]);

  // Budget Totals matching the 3 KPI Cards + Ceiling Bar
  const summary = useMemo(() => {
    const baseCeiling = yearCeilings.reduce((s, c) => s + c.allocatedAmount, 0);
    const activeRecords = filteredRecords.filter((r) => r.status !== 'ชะลอ/ยกเลิก');
    const allocatedPlans = activeRecords.reduce((s, r) => s + r.plannedAmount, 0);
    const disbursedList = activeRecords.filter(
      (r) => r.disbursedAmount > 0 || r.isCompleted || r.recordType === 'เบิกจ่ายจริง'
    );
    const totalDisbursed = activeRecords.reduce((s, r) => s + r.disbursedAmount, 0);
    const totalBudget = baseCeiling + allocatedPlans;
    const remainingBudget = totalBudget - totalDisbursed;
    const disbursementPct = totalBudget > 0 ? (totalDisbursed / totalBudget) * 100 : 0;

    return {
      baseCeiling,
      allocatedPlans,
      totalBudget,
      totalDisbursed,
      disbursedCount: disbursedList.length,
      remainingBudget,
      disbursementPct,
    };
  }, [yearCeilings, filteredRecords]);

  const handleUpdateProjectTracking = (
    recordId: string,
    patch: {
      trackingStage?: ProjectTrackingStage;
      progressPct?: number;
      riskLevel?: ProjectRiskLevel;
      executiveNote?: string;
    }
  ) => {
    const now = new Date().toISOString();
    setRecords((prev) =>
      prev.map((r) => {
        if (r.id !== recordId) return r;
        const nextStage = patch.trackingStage ?? r.trackingStage;
        let nextStatus: RecordStatus = r.status;
        let nextCompleted = Boolean(r.isCompleted);
        let nextDisbursed = r.disbursedAmount;
        let nextType = r.recordType;

        if (patch.trackingStage) {
          if (patch.trackingStage === 'เสร็จสมบูรณ์') {
            nextStatus = 'ดำเนินการเรียบร้อยแล้ว';
            nextCompleted = true;
            nextDisbursed = r.disbursedAmount || r.plannedAmount;
            nextType = 'เบิกจ่ายจริง';
          } else if (patch.trackingStage === 'ชะลอ/ยกเลิก') {
            nextStatus = 'ชะลอ/ยกเลิก';
            nextCompleted = false;
          } else {
            nextStatus = 'อยู่ระหว่างดำเนินการ';
            nextCompleted = false;
          }
        }

        return {
          ...r,
          trackingStage: nextStage,
          progressPct: patch.progressPct ?? r.progressPct,
          riskLevel: patch.riskLevel ?? r.riskLevel,
          executiveNote: patch.executiveNote !== undefined ? patch.executiveNote : r.executiveNote,
          status: nextStatus,
          isCompleted: nextCompleted,
          disbursedAmount: nextDisbursed,
          recordType: nextType,
          updatedAt: now,
        };
      })
    );
    setHasUnsyncedChanges(true);
    showNotice('success', 'อัปเดตสถานะการติดตามโครงการเรียบร้อยแล้ว');
  };

  const handleDeleteRecord = (rec: BudgetRecord) => {
    setConfirmDialog({
      isOpen: true,
      title: 'ยืนยันการลบรายการ?',
      description: `ต้องการลบรายการ "${rec.title}" ออกจากระบบหรือไม่`,
      details: [`หน่วยงาน: ${rec.unitName}`, `ประเภท: ${rec.recordType}`],
      confirmLabel: 'ลบรายการ',
      tone: 'danger',
      onConfirm: () => {
        setRecords((prev) => prev.filter((r) => r.id !== rec.id));
        setHasUnsyncedChanges(true);
        setConfirmDialog((prev) => ({ ...prev, isOpen: false }));
        showNotice('info', `ลบรายการ "${rec.title}" แล้ว`);
      },
    });
  };

  const executeFullReset = useCallback(
    (noticeMessage: string) => {
      try {
        localStorage.removeItem(STORAGE_SHEET_META_KEY);
        localStorage.removeItem(STORAGE_ATTACHED_DB_HASH_KEY);
        localStorage.removeItem('thai_budget_2570_state_v1');
        localStorage.removeItem('thai_budget_2570_state_v2');
      } catch {
        // ignore storage errors
      }

      const starter = buildStarterTemplate2570('2570');
      const resetPayload: PersistedAppState = {
        selectedYear: '2570',
        units: DEFAULT_UNITS,
        ceilings: starter.ceilings,
        records: starter.records,
        hasUnsyncedChanges: false,
        updatedAt: new Date().toISOString(),
      };

      try {
        localStorage.setItem(STORAGE_STATE_KEY, JSON.stringify(resetPayload));
      } catch {
        // ignore storage quota errors
      }

      if (typeof BroadcastChannel !== 'undefined') {
        try {
          const ch = new BroadcastChannel(SYNC_CHANNEL_NAME);
          ch.postMessage({
            sender: tabIdRef.current,
            type: 'sheet_disconnected',
            state: resetPayload,
          });
          ch.close();
        } catch {
          // ignore BroadcastChannel errors
        }
      }

      connectionRef.current = null;
      lastAttachedHashRef.current = null;
      hasUnsyncedRef.current = false;
      isApplyingExternalSyncRef.current = false;
      setConnection(null);
      setUnits(DEFAULT_UNITS);
      setCeilings(starter.ceilings);
      setRecords(starter.records);
      setSelectedYear('2570');
      setActiveView('dashboard');
      setIsSyncing(false);
      setRemoteUpdatePending(false);
      setHasUnsyncedChanges(false);
      setSidebarOpen(false);
      setSheetsModalOpen(false);
      setImportModalOpen(false);
      setSelectedPeriod('ALL');
      setSelectedUnitId('ALL');
      setSystemRefreshKey((k) => k + 1);
      setConfirmBusy(false);
      setConfirmDialog((prev) => ({ ...prev, isOpen: false }));
      void syncFromAttachedFileDatabase({ mode: 'reset', forceOverwrite: true });
      showNotice('success', noticeMessage);
    },
    [showNotice, syncFromAttachedFileDatabase]
  );

  const handleResetAllData = () => {
    setConfirmDialog({
      isOpen: true,
      title: 'ยืนยันรีเซ็ตข้อมูลทั้งหมด?',
      description:
        'ค่าที่ปรับแก้ในเครื่องและการเชื่อมต่อ Google Sheet จะถูกล้าง แล้วโหลดข้อมูลล่าสุดจากฐานข้อมูลไฟล์ S01 ใหม่ทั้งหมด',
      details: [
        `รายการปัจจุบันในระบบ: ${records.length} รายการ`,
        connection
          ? `ยกเลิกการเชื่อมต่อ Google Sheet "${connection.spreadsheetTitle}"`
          : 'ล้างแคชข้อมูลและโหลดข้อมูลจากไฟล์ S01 ล่าสุด',
        'รีเซ็ตมุมมองกลับเป็นค่าเริ่มต้น (ปีงบประมาณ พ.ศ. 2570)',
      ],
      confirmLabel: 'ยืนยันรีเซ็ตทั้งหมด',
      cancelLabel: 'ยกเลิก',
      tone: 'danger',
      onConfirm: () => {
        setConfirmBusy(true);
        executeFullReset('รีเซ็ตข้อมูลและโหลดข้อมูลล่าสุดจากฐานข้อมูลไฟล์ S01 เรียบร้อยแล้ว');
      },
    });
  };

  const handleLoadStarterTemplate = () => {
    const apply = () => {
      const tpl = buildStarterTemplate2570(selectedYear);
      setCeilings(tpl.ceilings);
      setRecords(tpl.records);
      setHasUnsyncedChanges(true);
      showNotice(
        'success',
        `โหลดชุดข้อมูลตั้งต้น พ.ศ. ${selectedYear} สำเร็จ (${tpl.records.length} รายการ)`
      );
    };

    if (records.length > 0 || ceilings.length > 0) {
      setConfirmDialog({
        isOpen: true,
        title: `โหลดชุดข้อมูลตั้งต้น พ.ศ. ${selectedYear}?`,
        description: 'การโหลดชุดข้อมูลตั้งต้นจะแทนที่ข้อมูลในหน้าจอปัจจุบัน',
        confirmLabel: 'โหลดชุดข้อมูล',
        tone: 'primary',
        onConfirm: () => {
          apply();
          setConfirmDialog((prev) => ({ ...prev, isOpen: false }));
        },
      });
    } else {
      apply();
    }
  };

  const handleToggleRecordCompleted = (rec: BudgetRecord) => {
    const currentlyDone = Boolean(
      rec.isCompleted ||
        rec.status === 'ดำเนินการเรียบร้อยแล้ว' ||
        rec.status === 'เบิกจ่ายแล้ว'
    );
    const nextDone = !currentlyDone;
    const nextStatus: RecordStatus = nextDone
      ? 'ดำเนินการเรียบร้อยแล้ว'
      : rec.sentFromPlanDate || rec.approvalStatus
        ? 'อยู่ระหว่างดำเนินการ'
        : 'วางแผน / รอดำเนินการ';
    const nextDisbursed = nextDone ? rec.plannedAmount || rec.disbursedAmount : 0;
    const nextType = nextDone ? 'เบิกจ่ายจริง' : 'งบจัดสรร / แผนงบ';
    const nextStage: ProjectTrackingStage = nextDone
      ? 'เสร็จสมบูรณ์'
      : 'อยู่ระหว่างดำเนินโครงการ';
    const nextPct = nextDone ? 100 : 80;
    const now = new Date().toISOString();

    setRecords((prev) =>
      prev.map((r) =>
        r.id === rec.id
          ? {
              ...r,
              isCompleted: nextDone,
              status: nextStatus,
              disbursedAmount: nextDisbursed,
              recordType: nextType,
              trackingStage: nextStage,
              progressPct: nextPct,
              updatedAt: now,
            }
          : r
      )
    );
    setHasUnsyncedChanges(true);
    showNotice(
      'success',
      nextDone
        ? `บันทึก "${rec.title}" เป็นดำเนินการเรียบร้อยแล้ว`
        : `ปรับ "${rec.title}" กลับเป็นยังไม่แล้วเสร็จ`
    );
  };

  const handleConfirmUniversalImport = ({
    records: importedRecords,
    ceilings: importedCeilings,
    strategy,
    fileName,
    detectedFormat,
  }: {
    records: BudgetRecord[];
    ceilings: BudgetCeiling[];
    strategy: 'replace' | 'append';
    fileName: string;
    detectedFormat: string;
  }) => {
    const importedBudget = importedRecords.reduce((s, r) => s + r.plannedAmount, 0);

    if (strategy === 'replace') {
      setRecords((prev) => [
        ...importedRecords,
        ...prev.filter((r) => r.fiscalYear !== selectedYear),
      ]);
      if (importedCeilings.length > 0) {
        setCeilings((prev) => [
          ...importedCeilings.map((c) => ({ ...c, fiscalYear: selectedYear })),
          ...prev.filter((c) => c.fiscalYear !== selectedYear),
        ]);
      }
    } else {
      setRecords((prev) => [...importedRecords, ...prev]);
      if (importedCeilings.length > 0) {
        setCeilings((prev) => [
          ...importedCeilings.map((c) => ({ ...c, fiscalYear: selectedYear })),
          ...prev,
        ]);
      }
    }

    setHasUnsyncedChanges(true);
    setImportModalOpen(false);
    showNotice(
      'success',
      `นำเข้าข้อมูลจาก "${fileName}" (${detectedFormat}) สำเร็จ ${importedRecords.length} รายการ · งบรวม ฿${formatCurrencyTHB(importedBudget, true)}`
    );
  };

  const selectedFiscalInfo = FISCAL_YEARS.find((f) => f.value === selectedYear);

  return (
    <div className="flex min-h-screen flex-col bg-slate-50 text-slate-900 transition-colors dark:bg-slate-950 dark:text-slate-100">
      {/* Off-canvas Left Navigation Sidebar */}
      <OffCanvasSidebar
        isOpen={sidebarOpen}
        activeView={activeView}
        selectedYear={selectedYear}
        filteredCount={filteredRecords.length}
        connection={connection}
        attachedDbSyncedAt={attachedDbSyncedAt}
        hasUnsyncedChanges={hasUnsyncedChanges}
        isSyncing={isSyncing || isRefreshingAttachedDb}
        isDark={isDark}
        logoUrl={CDD_EMBLEM_URL}
        logoLoadError={logoLoadError}
        onLogoError={() => setLogoLoadError(true)}
        onClose={() => setSidebarOpen(false)}
        onSelectView={(view) => setActiveView(view)}
        onSelectYear={(year) => setSelectedYear(year)}
        onOpenImportModal={() => setImportModalOpen(true)}
        onOpenSheetsModal={() => setSheetsModalOpen(true)}
        onPullFromSheets={handlePullFromSheets}
        onPushToSheets={handlePushToSheets}
        onDisconnectSheet={handleDisconnectSheet}
        onRefreshAttachedDb={() => {
          void syncFromAttachedFileDatabase({ mode: 'manual', forceOverwrite: true });
        }}
        onToggleTheme={() => setIsDark((d) => !d)}
      />

      {/* Sticky Compact Top Header with Left Off-Canvas Trigger */}
      <header className="print-header sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur-xs dark:border-slate-800 dark:bg-slate-900/95">
        <div className="mx-auto flex max-w-[1440px] items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              aria-label="เปิดเมนูด้านข้าง"
              aria-expanded={sidebarOpen}
              aria-controls="off-canvas-sidebar"
              className="no-print inline-flex h-[40px] shrink-0 items-center gap-2 rounded-xl border border-slate-300 bg-slate-50 px-3 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700"
            >
              <Menu className="h-4 w-4 text-blue-600 dark:text-blue-400" />
              <span>เมนู</span>
            </button>

            <div className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-slate-200 bg-white p-1 sm:h-10 sm:w-10 dark:border-slate-700 dark:bg-slate-800">
              {logoLoadError ? (
                <TrendingUp className="h-5 w-5 text-blue-600 dark:text-blue-400" />
              ) : (
                <img
                  src={CDD_EMBLEM_URL}
                  alt="ตราสัญลักษณ์กรมการพัฒนาชุมชน"
                  referrerPolicy="no-referrer"
                  onError={() => setLogoLoadError(true)}
                  className="h-full w-full object-contain"
                />
              )}
            </div>

            <div className="min-w-0">
              <h1 className="truncate font-display text-sm font-bold tracking-tight text-slate-900 sm:text-base dark:text-white">
                ระบบติดตามแผนการปฏิบัติงานและงบประมาณ พ.ศ. {selectedYear}
              </h1>
              <p className="hidden truncate text-[11px] text-slate-600 sm:block dark:text-slate-300">
                สถาบันการพัฒนาชุมชน ·{' '}
                {activeView === 'dashboard'
                  ? 'รายงานผู้บริหาร (Dashboard)'
                  : `สถานะการติดตามโครงการ (${filteredRecords.length})`}
                {selectedFiscalInfo ? ` · ${selectedFiscalInfo.period}` : ''}
                {filteredRecords.find((r) => r.dataAsOf)?.dataAsOf
                  ? ` · ${filteredRecords.find((r) => r.dataAsOf)?.dataAsOf}`
                  : ''}
              </p>
            </div>
          </div>

          <div className="no-print flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={() => setSheetsModalOpen(true)}
              className={`hidden md:inline-flex h-[38px] items-center gap-1.5 rounded-lg border px-3 text-xs font-medium transition-colors whitespace-nowrap ${
                connection
                  ? 'border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700'
              }`}
              title={
                connection
                  ? `Sheet ID: ${connection.spreadsheetId} · อัปเดตล่าสุด: ${formatThaiDateTime(connection.lastSyncedAt)}`
                  : 'เชื่อม Google Sheet ID (Real-time)'
              }
            >
              {connection ? (
                <Radio className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
              ) : (
                <FileSpreadsheet className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
              )}
              <span className="max-w-[170px] truncate">
                {connection ? connection.spreadsheetTitle : 'เชื่อม Google Sheet ID'}
              </span>
            </button>

            {connection && (
              <button
                type="button"
                onClick={handleDisconnectSheet}
                className="inline-flex h-[38px] items-center gap-1.5 rounded-lg border border-rose-300 bg-rose-50/90 px-2.5 text-xs font-semibold text-rose-700 transition-colors hover:bg-rose-100 whitespace-nowrap dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-300 dark:hover:bg-rose-950/80"
                title="ยกเลิกการเชื่อมต่อ Google Sheet ทันที"
              >
                <Unlink className="h-3.5 w-3.5 shrink-0" />
                <span className="hidden sm:inline">ยกเลิกเชื่อม Sheet</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setIsDark((d) => !d)}
              className="inline-flex h-[38px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 whitespace-nowrap shrink-0 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
              aria-label={isDark ? 'สลับเป็นโหมดสว่าง' : 'สลับเป็นโหมดมืด'}
              title={isDark ? 'โหมดสว่าง' : 'โหมดมืด'}
            >
              {isDark ? <Sun className="h-4 w-4 text-amber-400" /> : <Moon className="h-4 w-4" />}
              <span className="hidden sm:inline">{isDark ? 'โหมดสว่าง' : 'โหมดมืด'}</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content Container */}
      <main key={systemRefreshKey} className="mx-auto w-full max-w-[1440px] flex-1 space-y-5 px-4 py-5 sm:px-6">
        {/* Live Database Status Strip (Google Sheet or Always-On S01 File Database) */}
        {connection ? (
          <div className="no-print flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50/70 px-4 py-2 text-xs text-emerald-900 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-200">
            <div className="flex flex-wrap items-center gap-2 min-w-0">
              <Radio className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
              <span>
                เชื่อมต่อ Sheet ID: <strong className="font-mono-num">{connection.spreadsheetId}</strong>
                {connection.autoSyncEnabled
                  ? ` · ซิงค์ Real-time ทุก ${connection.pollIntervalSec} วินาที`
                  : ' · โหมดซิงค์ด้วยตนเอง'}
                {' · '}อัปเดตล่าสุด: {formatThaiDateTime(connection.lastSyncedAt)}
              </span>
              {remoteUpdatePending && (
                <span className="font-semibold text-amber-800 dark:text-amber-300">
                  (พบข้อมูลใหม่บน Google Sheet)
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handlePullFromSheets}
                disabled={isSyncing}
                className="inline-flex min-h-[30px] items-center gap-1 rounded-md border border-emerald-300 bg-white px-2.5 py-1 text-[11px] font-medium text-emerald-800 hover:bg-emerald-50 disabled:opacity-50 dark:border-emerald-800 dark:bg-slate-800 dark:text-emerald-200"
              >
                <RefreshCw className={`h-3 w-3 ${isSyncing ? 'animate-spin' : ''}`} />
                {remoteUpdatePending ? 'โหลดข้อมูลใหม่จาก Sheet' : 'ซิงค์ทันที'}
              </button>
              {connection.appsScriptUrl && (
                <button
                  type="button"
                  onClick={handlePushToSheets}
                  disabled={isSyncing}
                  className="inline-flex min-h-[30px] items-center gap-1 rounded-md bg-blue-600 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-blue-700 disabled:opacity-50"
                >
                  <UploadCloud className="h-3 w-3" />
                  {hasUnsyncedChanges ? 'ส่งขึ้น Sheet*' : 'ส่งขึ้น Sheet'}
                </button>
              )}
              <button
                type="button"
                onClick={handleDisconnectSheet}
                className="inline-flex min-h-[30px] items-center gap-1 rounded-md border border-rose-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-rose-700 hover:bg-rose-50 dark:border-rose-800 dark:bg-slate-800 dark:text-rose-300 dark:hover:bg-rose-950/60"
              >
                <Unlink className="h-3 w-3" />
                ยกเลิกเชื่อม Google Sheet
              </button>
            </div>
          </div>
        ) : (
          <div className="no-print flex flex-wrap items-center justify-between gap-3 rounded-xl border border-blue-200 bg-blue-50/70 px-4 py-2 text-xs text-blue-900 dark:border-blue-900/60 dark:bg-blue-950/30 dark:text-blue-200">
            <div className="flex flex-wrap items-center gap-2 min-w-0">
              <Radio className="h-3.5 w-3.5 shrink-0 text-blue-600 dark:text-blue-400" />
              <span>
                เชื่อมต่อฐานข้อมูลไฟล์ <strong>S01</strong> ตลอดเวลา · อัปเดตทันที
                {attachedDbSyncedAt
                  ? ` · ตรวจสอบล่าสุด: ${formatThaiDateTime(attachedDbSyncedAt)}`
                  : ''}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  void syncFromAttachedFileDatabase({ mode: 'manual', forceOverwrite: true });
                }}
                disabled={isRefreshingAttachedDb}
                className="inline-flex min-h-[30px] items-center gap-1 rounded-md border border-blue-300 bg-white px-2.5 py-1 text-[11px] font-medium text-blue-800 hover:bg-blue-50 disabled:opacity-50 dark:border-blue-800 dark:bg-slate-800 dark:text-blue-200"
              >
                <RefreshCw className={`h-3 w-3 ${isRefreshingAttachedDb ? 'animate-spin' : ''}`} />
                อัปเดตทันที
              </button>
            </div>
          </div>
        )}

        {/* Notification Banner */}
        {notice && (
          <div
            role="status"
            className={`no-print flex items-start justify-between gap-3 rounded-xl border px-4 py-3 text-sm ${
              notice.type === 'success'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-900/60 dark:bg-emerald-950/50 dark:text-emerald-200'
                : notice.type === 'error'
                  ? 'border-red-200 bg-red-50 text-red-900 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-200'
                  : 'border-blue-200 bg-blue-50 text-blue-900 dark:border-blue-900/60 dark:bg-blue-950/50 dark:text-blue-200'
            }`}
          >
            <div className="flex items-start gap-2.5">
              {notice.type === 'success' ? (
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
              ) : (
                <AlertCircle
                  className={`mt-0.5 h-4 w-4 shrink-0 ${
                    notice.type === 'error'
                      ? 'text-red-600 dark:text-red-400'
                      : 'text-blue-600 dark:text-blue-400'
                  }`}
                />
              )}
              <span className="leading-relaxed">{notice.message}</span>
            </div>
            <button
              type="button"
              onClick={() => setNotice(null)}
              className="rounded p-1 opacity-70 hover:opacity-100"
              aria-label="ปิดการแจ้งเตือน"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {/* Streamlined Global Filter & Quick Export Strip */}
        <section className="no-print rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-center">
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200">
                <Filter className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                <span>ตัวกรองข้อมูล (พ.ศ. {selectedYear}):</span>
              </div>

              <select
                value={selectedPeriod}
                onChange={(e) => setSelectedPeriod(e.target.value as FiscalPeriodFilter)}
                aria-label="เลือกช่วงเวลาไตรมาส"
                className="min-h-[36px] rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium text-slate-800 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              >
                {FISCAL_PERIODS.map((p) => (
                  <option key={p.value} value={p.value}>
                    {p.value === 'ALL'
                      ? `ทั้งปีงบประมาณ พ.ศ. ${selectedYear} (ต.ค. – ก.ย.)`
                      : p.label}
                  </option>
                ))}
              </select>

              <select
                value={selectedUnitId}
                onChange={(e) => setSelectedUnitId(e.target.value)}
                aria-label="เลือกหน่วยงานหรือสังกัด"
                className="min-h-[36px] rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium text-slate-800 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              >
                <option value="ALL">ทุกหน่วยงาน / สังกัด (7 หน่วยงาน)</option>
                {units.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleResetAllData}
                disabled={records.length === 0 && ceilings.length === 0 && !connection}
                className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-1.5 text-xs font-medium text-slate-600 transition-colors hover:border-rose-300 hover:bg-rose-50 hover:text-rose-700 disabled:opacity-40 whitespace-nowrap shrink-0 dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-300 dark:hover:border-rose-800 dark:hover:bg-rose-950/40 dark:hover:text-rose-300"
                title="ล้างข้อมูลโครงการและการเชื่อมต่อทั้งหมดเพื่อเริ่มต้นใหม่"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                รีเซ็ตข้อมูลทั้งหมด
              </button>
            </div>
          </div>
        </section>

        {activeView === 'dashboard' ? (
          <>
            {/* 3-Column Gradient KPI Cards Row */}
            <section
              aria-label="สรุปวงเงินงบประมาณ"
              className="grid grid-cols-1 gap-4 md:grid-cols-3"
            >
              <div className="print-kpi-card print-kpi-blue rounded-2xl bg-gradient-to-br from-blue-600 to-indigo-600 p-5 text-white shadow-sm">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="text-xs font-medium text-blue-100">
                      งบประมาณรวม พ.ศ. {selectedYear}
                    </div>
                    <div className="mt-2 font-mono-num text-2xl font-bold tracking-tight sm:text-3xl">
                      ฿{formatCurrencyTHB(summary.totalBudget, true)}
                    </div>
                  </div>
                  <div className="print-kpi-icon flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/15">
                    <Wallet className="h-5 w-5 text-white" />
                  </div>
                </div>
                <div className="mt-4 flex items-center gap-1.5 text-xs text-blue-100">
                  <span>
                    กรอบงบเริ่มต้น ฿{formatCurrencyTHB(summary.baseCeiling, true)} + แผนงบจัดสรร ฿
                    {formatCurrencyTHB(summary.allocatedPlans, true)}
                  </span>
                </div>
              </div>

              <div className="print-kpi-card print-kpi-rose rounded-2xl bg-gradient-to-br from-rose-500 to-pink-600 p-5 text-white shadow-sm">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="text-xs font-medium text-rose-100">เบิกจ่าย</div>
                    <div className="mt-2 font-mono-num text-2xl font-bold tracking-tight sm:text-3xl">
                      ฿{formatCurrencyTHB(summary.totalDisbursed, true)}
                    </div>
                  </div>
                  <div className="print-kpi-icon flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/15">
                    <Receipt className="h-5 w-5 text-white" />
                  </div>
                </div>
                <div className="mt-4 flex items-center gap-1.5 text-xs text-rose-100">
                  <span>{summary.disbursedCount} รายการเบิกจ่าย</span>
                </div>
              </div>

              <div className="print-kpi-card print-kpi-emerald rounded-2xl bg-gradient-to-br from-emerald-500 to-teal-600 p-5 text-white shadow-sm">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="text-xs font-medium text-emerald-100">คงเหลือ</div>
                    <div className="mt-2 font-mono-num text-2xl font-bold tracking-tight sm:text-3xl">
                      ฿{formatCurrencyTHB(summary.remainingBudget, true)}
                    </div>
                  </div>
                  <div className="print-kpi-icon flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/15">
                    <Coins className="h-5 w-5 text-white" />
                  </div>
                </div>
                <div className="mt-4 flex items-center gap-1.5 text-xs text-emerald-100">
                  <span>อัตราการเบิกจ่าย {formatPercent(summary.disbursementPct)}</span>
                </div>
              </div>
            </section>

            {/* Full-Width Chart */}
            <div className="no-print">
              <BudgetCharts
                totalBudget={summary.totalBudget}
                totalDisbursed={summary.totalDisbursed}
                records={filteredRecords}
                fiscalYear={selectedYear}
              />
            </div>

            {/* Executive Reporting Dashboard */}
            <ExecutiveReport
              fiscalYear={selectedYear}
              periodLabel={selectedPeriodLabel}
              selectedUnitId={selectedUnitId}
              units={units}
              yearRecords={yearRecordsForExecutive}
              yearCeilings={yearCeilingsAllUnits}
              onSelectUnit={(unitId) => setSelectedUnitId(unitId)}
              onUpdateProjectTracking={handleUpdateProjectTracking}
              onOpenTrackingView={() => {
                setActiveView('tracking');
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
            />
          </>
        ) : (
          /* Categorized & Searchable Project Tracking Status Workspace */
          <ProjectTrackingBoard
            records={filteredRecords}
            units={units}
            fiscalYear={selectedYear}
            onUpdateProjectTracking={handleUpdateProjectTracking}
            onToggleCompleted={handleToggleRecordCompleted}
            onDelete={handleDeleteRecord}
            onOpenImportModal={() => setImportModalOpen(true)}
            onOpenSheetsModal={() => setSheetsModalOpen(true)}
            onLoadStarterTemplate={handleLoadStarterTemplate}
          />
        )}
      </main>

      {/* Bottom Copyright Banner */}
      <footer className="print-footer mt-8 border-t border-slate-200 bg-white/90 px-4 py-4 text-center text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-900/90 dark:text-slate-300">
        <div className="mx-auto max-w-[1440px]">
          © 2026 สถาบันการพัฒนาชุมชน กลุ่มงานประสานแผนและยุทธศาสตร์ - All Rights Reserved.
        </div>
      </footer>

      {/* Login-Free Google Sheet ID Management Modal */}
      <SheetsModal
        isOpen={sheetsModalOpen}
        isSyncing={isSyncing}
        connection={connection}
        hasUnsyncedChanges={hasUnsyncedChanges}
        onClose={() => setSheetsModalOpen(false)}
        onConnectSheetId={handleConnectSheetId}
        onUpdateSyncSettings={handleUpdateSyncSettings}
        onPullFromSheets={handlePullFromSheets}
        onPushToSheets={handlePushToSheets}
        onDisconnectSheet={handleDisconnectSheet}
        onLoadStarterTemplate={handleLoadStarterTemplate}
      />

      {/* Universal Multi-Format File Import Modal */}
      <ImportModal
        isOpen={importModalOpen}
        fiscalYear={selectedYear}
        units={units}
        existingYearCount={records.filter((r) => r.fiscalYear === selectedYear).length}
        onClose={() => setImportModalOpen(false)}
        onConfirmImport={handleConfirmUniversalImport}
      />

      {/* Explicit Confirmation Dialog */}
      <ConfirmDialog
        state={confirmDialog}
        isLoading={confirmBusy}
        onCancel={() => {
          if (!confirmBusy) {
            setConfirmDialog((prev) => ({ ...prev, isOpen: false }));
          }
        }}
      />
    </div>
  );
}
