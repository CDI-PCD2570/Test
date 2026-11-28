import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertCircle,
  Calendar,
  CheckCircle2,
  ClipboardList,
  Coins,
  Download,
  FileSpreadsheet,
  Filter,
  Info,
  Moon,
  Radio,
  Receipt,
  RefreshCw,
  Save,
  Sun,
  TrendingUp,
  Upload,
  UploadCloud,
  Wallet,
  X,
} from 'lucide-react';
import { BudgetCharts } from './components/BudgetCharts';
import { ConfirmDialog } from './components/ConfirmDialog';
import { ExecutiveReport } from './components/ExecutiveReport';
import { ImportModal } from './components/ImportModal';
import { ProjectTrackingBoard } from './components/ProjectTrackingBoard';
import { SheetsModal } from './components/SheetsModal';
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
  exportRecordsToCSV,
  formatCurrencyTHB,
  formatPercent,
  formatThaiDateTime,
  generateId,
  matchesQuarterFilter,
} from './utils/formatters';
import { buildStarterTemplate2570 } from './utils/starterTemplate';

const STORAGE_STATE_KEY = 'thai_budget_2570_state_v3';
const STORAGE_SHEET_META_KEY = 'thai_budget_2570_sheet_meta';
const STORAGE_THEME_KEY = 'thai_budget_2570_theme';
const SYNC_CHANNEL_NAME = 'thai_budget_2570_realtime_sync';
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

function loadPersistedState(): PersistedAppState | null {
  try {
    const raw = localStorage.getItem(STORAGE_STATE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PersistedAppState>;
    if (!parsed || typeof parsed !== 'object') return null;
    return {
      selectedYear:
        parsed.selectedYear && ['2568', '2569', '2570', '2571'].includes(parsed.selectedYear)
          ? parsed.selectedYear
          : '2570',
      units: Array.isArray(parsed.units) && parsed.units.length > 0 ? parsed.units : DEFAULT_UNITS,
      ceilings: Array.isArray(parsed.ceilings) ? parsed.ceilings : [],
      records: Array.isArray(parsed.records) ? parsed.records : [],
      hasUnsyncedChanges: Boolean(parsed.hasUnsyncedChanges),
      updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : new Date().toISOString(),
    };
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
    if (saved) return saved;
    const starter = buildStarterTemplate2570('2570');
    return {
      selectedYear: '2570' as FiscalYear,
      units: DEFAULT_UNITS,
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

  // Ceiling Input
  const [ceilingInput, setCeilingInput] = useState<string>('');
  const [logoLoadError, setLogoLoadError] = useState(false);

  // Login-Free Google Sheet ID & Real-Time Sync State
  const [isSyncing, setIsSyncing] = useState(false);
  const [sheetsModalOpen, setSheetsModalOpen] = useState(false);
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [remoteUpdatePending, setRemoteUpdatePending] = useState(false);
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
        ch.onmessage = (evt: MessageEvent<{ sender?: string; state?: PersistedAppState }>) => {
          if (evt.data?.sender === tabIdRef.current || !evt.data?.state) return;
          applyIncoming(evt.data.state);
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
          setConnection(e.newValue ? (JSON.parse(e.newValue) as SheetConnectionInfo) : null);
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
          if (!hashChanged) {
            setConnection((prev) =>
              prev ? { ...prev, lastSyncedAt: nextConnection.lastSyncedAt } : nextConnection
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

  // Debounced real-time push when Apps Script URL + autoSyncEnabled are configured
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
    if (!connection) return;
    const updated: SheetConnectionInfo = {
      ...connection,
      ...patch,
    };
    setConnection(updated);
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
    setConfirmDialog({
      isOpen: true,
      title: 'ยืนยันการตัดการเชื่อมต่อ Google Sheet ID?',
      description: `ต้องการยกเลิกการซิงค์กับ "${connection.spreadsheetTitle}" หรือไม่ (ข้อมูลทั้งหมดในเครื่องยังคงอยู่ครบไม่สูญหาย)`,
      confirmLabel: 'ตัดการเชื่อมต่อ',
      tone: 'danger',
      onConfirm: () => {
        setConnection(null);
        setRemoteUpdatePending(false);
        setConfirmDialog((prev) => ({ ...prev, isOpen: false }));
        showNotice('info', 'ตัดการเชื่อมต่อ Google Sheet ID แล้ว โดยข้อมูลปัจจุบันยังคงอยู่ครบถ้วน');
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

  // Sync ceilingInput with existing base ceiling when year changes
  useEffect(() => {
    const base = ceilings.find(
      (c) =>
        c.fiscalYear === selectedYear &&
        c.unitId === (selectedUnitId === 'ALL' ? 'ALL' : selectedUnitId)
    );
    setCeilingInput(base && base.allocatedAmount > 0 ? String(base.allocatedAmount) : '');
  }, [selectedYear, selectedUnitId, ceilings]);

  const handleSaveCeiling = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = parseFloat(ceilingInput.replace(/,/g, ''));
    if (Number.isNaN(parsed) || parsed < 0) {
      showNotice('error', 'กรุณาระบุวงเงินงบประมาณที่ถูกต้อง');
      return;
    }

    const targetUnitId = selectedUnitId === 'ALL' ? 'ALL' : selectedUnitId;
    const unitObj = units.find((u) => u.id === targetUnitId);
    const targetUnitName = unitObj ? unitObj.name : 'กรอบงบประมาณตั้งต้นรวม';
    const now = new Date().toISOString();

    const existing = ceilings.find(
      (c) => c.fiscalYear === selectedYear && c.unitId === targetUnitId
    );

    if (existing) {
      setCeilings((prev) =>
        prev.map((c) =>
          c.id === existing.id
            ? { ...c, allocatedAmount: parsed, updatedAt: now }
            : c
        )
      );
    } else {
      setCeilings((prev) => [
        {
          id: generateId('ceil'),
          fiscalYear: selectedYear,
          unitId: targetUnitId,
          unitName: targetUnitName,
          category: 'กรอบงบประมาณตั้งต้น',
          allocatedAmount: parsed,
          note: `กรอบงบประมาณปี พ.ศ. ${selectedYear}`,
          updatedAt: now,
        },
        ...prev,
      ]);
    }

    setHasUnsyncedChanges(true);
    showNotice(
      'success',
      `บันทึกกรอบงบประมาณปี พ.ศ. ${selectedYear} (${formatCurrencyTHB(parsed, true)} บาท) เรียบร้อย`
    );
  };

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
          if (patch.trackingStage === 'ดำเนินการและเบิกจ่ายเสร็จสิ้น') {
            nextStatus = 'ดำเนินการเรียบร้อยแล้ว';
            nextCompleted = true;
            nextDisbursed = r.disbursedAmount || r.plannedAmount;
            nextType = 'เบิกจ่ายจริง';
          } else if (patch.trackingStage === 'ชะลอ / ยกเลิก') {
            nextStatus = 'ชะลอ/ยกเลิก';
            nextCompleted = false;
          } else if (patch.trackingStage === 'ยังไม่เริ่ม / รอจัดทำโครงการ') {
            nextStatus = 'วางแผน / รอดำเนินการ';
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

  const handleClearAllRecords = () => {
    setConfirmDialog({
      isOpen: true,
      title: `ล้างข้อมูลทั้งหมดในปี พ.ศ. ${selectedYear}?`,
      description: `รายการแผนงานและรายการเบิกจ่ายทั้งหมดในปีงบประมาณ พ.ศ. ${selectedYear} จะถูกล้างออกจากหน้าจอ`,
      details: [
        `จำนวนที่จะลบ: ${filteredRecords.length} รายการ`,
        connection?.appsScriptUrl
          ? 'อย่าลืมกด "ส่งขึ้น Sheet" หากต้องการอัปเดตบน Google Sheet ด้วย'
          : '',
      ].filter(Boolean),
      confirmLabel: 'ล้างข้อมูลทั้งหมด',
      tone: 'danger',
      onConfirm: () => {
        setRecords((prev) => prev.filter((r) => r.fiscalYear !== selectedYear));
        setHasUnsyncedChanges(true);
        setConfirmDialog((prev) => ({ ...prev, isOpen: false }));
        showNotice('info', `ล้างข้อมูลรายการปี พ.ศ. ${selectedYear} เรียบร้อย`);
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
    const nextStatus = nextDone
      ? 'ดำเนินการเรียบร้อยแล้ว'
      : rec.sentFromPlanDate || rec.approvalStatus
        ? 'อยู่ระหว่างดำเนินการ'
        : 'วางแผน / รอดำเนินการ';
    const nextDisbursed = nextDone ? rec.plannedAmount || rec.disbursedAmount : 0;
    const nextType = nextDone ? 'เบิกจ่ายจริง' : 'งบจัดสรร / แผนงบ';
    const nextStage: ProjectTrackingStage = nextDone
      ? 'ดำเนินการและเบิกจ่ายเสร็จสิ้น'
      : 'อยู่ระหว่างดำเนินกิจกรรม / สรุปผล';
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
    <div className="min-h-screen bg-slate-50 text-slate-900 transition-colors dark:bg-slate-950 dark:text-slate-100">
      {/* Compact Brand Header */}
      <header className="border-b border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="mx-auto flex max-w-[1440px] items-center justify-between gap-4 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-slate-200 bg-white p-1 sm:h-11 sm:w-11 dark:border-slate-700 dark:bg-slate-800">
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
                สถาบันการพัฒนาชุมชน · ช่วงงบประมาณ {selectedFiscalInfo?.period}
                {filteredRecords.find((r) => r.dataAsOf)?.dataAsOf
                  ? ` · ${filteredRecords.find((r) => r.dataAsOf)?.dataAsOf}`
                  : ''}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setIsDark((d) => !d)}
            className="no-print inline-flex h-[38px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 whitespace-nowrap shrink-0 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            aria-label={isDark ? 'สลับเป็นโหมดสว่าง' : 'สลับเป็นโหมดมืด'}
            title={isDark ? 'โหมดสว่าง' : 'โหมดมืด'}
          >
            {isDark ? <Sun className="h-4 w-4 text-amber-400" /> : <Moon className="h-4 w-4" />}
            <span className="hidden sm:inline">{isDark ? 'โหมดสว่าง' : 'โหมดมืด'}</span>
          </button>
        </div>

        {/* Dedicated Main Navbar with the 5 Key Controls */}
        <nav
          aria-label="เมนูหลัก"
          className="no-print border-t border-slate-100 bg-slate-50/80 dark:border-slate-800 dark:bg-slate-950/60"
        >
          <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-2 px-4 py-2 sm:px-6">
            {/* Left Primary Navigation Tabs */}
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setActiveView('dashboard')}
                className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  activeView === 'dashboard'
                    ? 'bg-blue-600 text-white shadow-xs'
                    : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700'
                }`}
              >
                <ClipboardList className="h-3.5 w-3.5 shrink-0" />
                รายงานผู้บริหาร (Dashboard)
              </button>

              <button
                type="button"
                onClick={() => setActiveView('tracking')}
                className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  activeView === 'tracking'
                    ? 'bg-blue-600 text-white shadow-xs'
                    : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700'
                }`}
              >
                <Activity className="h-3.5 w-3.5 shrink-0" />
                <span>สถานะการติดตามโครงการ</span>
                <span
                  className={`font-mono-num text-[11px] ${
                    activeView === 'tracking'
                      ? 'text-blue-100'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  ({filteredRecords.length})
                </span>
              </button>
            </div>

            {/* Right Utility & Data Connection Controls */}
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setImportModalOpen(true)}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-blue-300 bg-blue-50/80 px-3 py-1.5 text-xs font-medium text-blue-700 transition-colors hover:bg-blue-100 whitespace-nowrap shrink-0 dark:border-blue-800 dark:bg-blue-950/50 dark:text-blue-300"
              >
                <Upload className="h-3.5 w-3.5 shrink-0" />
                นำเข้าไฟล์ (ทุกประเภท)
              </button>

              <button
                type="button"
                onClick={() => setSheetsModalOpen(true)}
                className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  connection
                    ? 'border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300'
                    : 'border-slate-300 bg-white text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700'
                }`}
                title={
                  connection
                    ? `Sheet ID: ${connection.spreadsheetId} · อัปเดตล่าสุด: ${formatThaiDateTime(connection.lastSyncedAt)}`
                    : 'เชื่อม Google Sheet ID เฉพาะแบบ Real-Time โดยไม่ต้อง Login'
                }
              >
                {connection ? (
                  <Radio
                    className={`h-3.5 w-3.5 shrink-0 ${
                      connection.autoSyncEnabled
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-slate-500'
                    }`}
                  />
                ) : (
                  <FileSpreadsheet className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                )}
                <span className="max-w-[200px] truncate">
                  {connection
                    ? `${connection.spreadsheetTitle}${
                        connection.autoSyncEnabled ? ` (${connection.pollIntervalSec}วิ)` : ''
                      }`
                    : 'เชื่อม Google Sheet ID (Real-time)'}
                </span>
                {hasUnsyncedChanges && connection && (
                  <span className="text-amber-700 dark:text-amber-300">*</span>
                )}
              </button>

              <div className="relative flex items-center">
                <Calendar className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
                <select
                  value={selectedYear}
                  onChange={(e) => setSelectedYear(e.target.value as FiscalYear)}
                  aria-label="เลือกปีงบประมาณ"
                  className="min-h-[38px] rounded-lg border border-blue-200 bg-blue-50/70 pl-8 pr-3 text-xs font-semibold text-blue-700 focus:border-blue-600 focus:outline-none dark:border-blue-900 dark:bg-blue-950/50 dark:text-blue-300"
                >
                  {FISCAL_YEARS.map((fy) => (
                    <option key={fy.value} value={fy.value}>
                      ปีงบประมาณ {fy.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>
        </nav>
      </header>

      {/* Main Content Container */}
      <main className="mx-auto max-w-[1440px] space-y-5 px-4 py-5 sm:px-6">
        {/* Real-Time Sheet Status Strip when connected */}
        {connection && (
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

            <div className="flex items-center gap-2">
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
                onClick={() =>
                  exportRecordsToCSV(
                    filteredRecords,
                    yearCeilings,
                    `แผนปฏิบัติงานและงบประมาณ_พศ_${selectedYear}`
                  )
                }
                disabled={filteredRecords.length === 0 && yearCeilings.length === 0}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50/70 px-3 py-1.5 text-xs font-medium text-emerald-700 transition-colors hover:bg-emerald-100 disabled:opacity-50 whitespace-nowrap shrink-0 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300"
              >
                <Download className="h-3.5 w-3.5" />
                ส่งออก CSV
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
              <div className="rounded-2xl bg-gradient-to-br from-blue-600 to-indigo-600 p-5 text-white shadow-sm">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="text-xs font-medium text-blue-100">
                      งบประมาณรวม พ.ศ. {selectedYear}
                    </div>
                    <div className="mt-2 font-mono-num text-2xl font-bold tracking-tight sm:text-3xl">
                      ฿{formatCurrencyTHB(summary.totalBudget, true)}
                    </div>
                  </div>
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/15">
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

              <div className="rounded-2xl bg-gradient-to-br from-rose-500 to-pink-600 p-5 text-white shadow-sm">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="text-xs font-medium text-rose-100">เบิกจ่ายงบประมาณแล้ว</div>
                    <div className="mt-2 font-mono-num text-2xl font-bold tracking-tight sm:text-3xl">
                      ฿{formatCurrencyTHB(summary.totalDisbursed, true)}
                    </div>
                  </div>
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/15">
                    <Receipt className="h-5 w-5 text-white" />
                  </div>
                </div>
                <div className="mt-4 flex items-center gap-1.5 text-xs text-rose-100">
                  <span>{summary.disbursedCount} รายการเบิกจ่าย</span>
                </div>
              </div>

              <div className="rounded-2xl bg-gradient-to-br from-emerald-500 to-teal-600 p-5 text-white shadow-sm">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="text-xs font-medium text-emerald-100">งบประมาณคงเหลือ</div>
                    <div className="mt-2 font-mono-num text-2xl font-bold tracking-tight sm:text-3xl">
                      ฿{formatCurrencyTHB(summary.remainingBudget, true)}
                    </div>
                  </div>
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/15">
                    <Coins className="h-5 w-5 text-white" />
                  </div>
                </div>
                <div className="mt-4 flex items-center gap-1.5 text-xs text-emerald-100">
                  <span>อัตราการเบิกจ่าย {formatPercent(summary.disbursementPct)}</span>
                </div>
              </div>
            </section>

            {/* Budget Ceiling Input & Progress Bar Card */}
            <section className="no-print rounded-xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
              <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-center">
                <form onSubmit={handleSaveCeiling} className="space-y-2.5 lg:col-span-5">
                  <div className="flex items-center gap-2.5">
                    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600 dark:bg-indigo-950/60 dark:text-indigo-400">
                      <Coins className="h-4 w-4" />
                    </div>
                    <h2 className="text-sm font-semibold text-slate-900 sm:text-base dark:text-white">
                      กำหนดกรอบงบประมาณ พ.ศ. {selectedYear}
                    </h2>
                  </div>

                  <div className="flex flex-col gap-2 sm:flex-row">
                    <div className="relative flex-1">
                      <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 font-mono-num text-sm text-slate-500 dark:text-slate-300">
                        ฿
                      </span>
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        value={ceilingInput}
                        onChange={(e) => setCeilingInput(e.target.value)}
                        placeholder="ระบุวงเงินงบประมาณตั้งต้น..."
                        className="min-h-[40px] w-full rounded-lg border border-slate-300 bg-white pl-8 pr-3 font-mono-num text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:placeholder:text-slate-400"
                      />
                    </div>
                    <button
                      type="submit"
                      className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-indigo-700 whitespace-nowrap shrink-0 sm:text-sm"
                    >
                      <Save className="h-4 w-4" />
                      บันทึกกรอบ
                    </button>
                  </div>
                </form>

                <div className="space-y-2.5 border-t border-slate-100 pt-4 lg:col-span-7 lg:border-t-0 lg:border-l lg:pt-0 lg:pl-6 dark:border-slate-800">
                  <div className="flex flex-wrap items-baseline justify-between gap-2 text-xs sm:text-sm">
                    <div>
                      <span className="text-slate-600 dark:text-slate-300">งบประมาณรวมทั้งหมด: </span>
                      <strong className="font-mono-num text-indigo-700 dark:text-indigo-300">
                        ฿{formatCurrencyTHB(summary.totalBudget, true)}
                      </strong>
                    </div>
                    <div>
                      <span className="text-slate-600 dark:text-slate-300">
                        เบิกจ่ายสะสม (ช่วงที่เลือก):{' '}
                      </span>
                      <strong className="font-mono-num text-slate-900 dark:text-white">
                        ฿{formatCurrencyTHB(summary.totalDisbursed, true)}
                      </strong>
                    </div>
                  </div>

                  <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${
                        summary.disbursementPct > 100
                          ? 'bg-red-600'
                          : summary.disbursementPct >= 80
                            ? 'bg-amber-500'
                            : 'bg-indigo-600'
                      }`}
                      style={{ width: `${Math.min(100, Math.max(0, summary.disbursementPct))}%` }}
                    />
                  </div>

                  <div className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs dark:border-slate-800 dark:bg-slate-950">
                    <div className="flex items-center gap-2 text-slate-700 dark:text-slate-200">
                      <Info className="h-4 w-4 shrink-0 text-slate-500 dark:text-slate-300" />
                      <span>
                        {summary.totalBudget <= 0
                          ? `ยังไม่ได้กำหนดกรอบงบประมาณปี พ.ศ. ${selectedYear} (หรือนำเข้าไฟล์ / เชื่อม Google Sheet ID)`
                          : summary.remainingBudget < 0
                            ? 'คำเตือน: ยอดเบิกจ่ายสะสมเกินกรอบงบประมาณรวมแล้ว'
                            : `คงเหลือกรอบงบประมาณให้เบิกจ่ายอีก ฿${formatCurrencyTHB(summary.remainingBudget, true)}`}
                      </span>
                    </div>
                    <span className="font-mono-num font-semibold text-slate-800 shrink-0 dark:text-white">
                      {formatPercent(summary.disbursementPct)}
                    </span>
                  </div>
                </div>
              </div>
            </section>

            {/* Full-Width 2-Column Charts */}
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
            yearCeilings={yearCeilings}
            units={units}
            fiscalYear={selectedYear}
            onUpdateProjectTracking={handleUpdateProjectTracking}
            onToggleCompleted={handleToggleRecordCompleted}
            onDelete={handleDeleteRecord}
            onClearAll={handleClearAllRecords}
            onOpenImportModal={() => setImportModalOpen(true)}
            onOpenSheetsModal={() => setSheetsModalOpen(true)}
            onLoadStarterTemplate={handleLoadStarterTemplate}
          />
        )}
      </main>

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
