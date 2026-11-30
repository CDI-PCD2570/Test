import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Coins,
  Filter,
  Menu,
  Moon,
  Radio,
  Receipt,
  RefreshCw,
  RotateCcw,
  Sun,
  TrendingUp,
  Wallet,
  X,
} from 'lucide-react';
import { BudgetCharts } from './components/BudgetCharts';
import { ConfirmDialog } from './components/ConfirmDialog';
import { ExecutiveReport } from './components/ExecutiveReport';
import { OffCanvasSidebar } from './components/OffCanvasSidebar';
import { ProjectTrackingBoard } from './components/ProjectTrackingBoard';
import {
  ATTACHED_DB_FILE_PATH,
  ATTACHED_DB_STREAM_PATH,
  readAttachedFileDatabase,
} from './lib/attachedFileDb';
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
} from './types/budget';
import {
  formatCurrencyTHB,
  formatPercent,
  formatThaiDateTime,
  matchesQuarterFilter,
} from './utils/formatters';
import { buildStarterTemplate2570 } from './utils/starterTemplate';

const STORAGE_STATE_KEY = 'thai_budget_2570_state_v3';
const STORAGE_ATTACHED_DB_HASH_KEY = 'thai_budget_2570_attached_db_hash';
const STORAGE_THEME_KEY = 'thai_budget_2570_theme';
const SYNC_CHANNEL_NAME = 'thai_budget_2570_realtime_sync';
const ATTACHED_DB_POLL_INTERVAL_MS = 1000;
const CDD_EMBLEM_URL =
  'https://upload.wikimedia.org/wikipedia/commons/f/fb/Emblem_of_the_Community_Development_Department.svg';

type ActiveWorkspaceView = 'dashboard' | 'tracking';

interface PersistedAppState {
  selectedYear: FiscalYear;
  units: DepartmentUnit[];
  ceilings: BudgetCeiling[];
  records: BudgetRecord[];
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
    try {
      localStorage.removeItem('thai_budget_2570_sheet_meta');
    } catch {
      // ignore storage errors
    }

    const saved = loadPersistedState();
    if (saved && saved.records.length > 0) {
      return saved;
    }

    const starter = buildStarterTemplate2570('2570');
    return {
      selectedYear: '2570' as FiscalYear,
      units: saved?.units && saved.units.length > 0 ? saved.units : DEFAULT_UNITS,
      ceilings: starter.ceilings,
      records: starter.records,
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

  // Core Budget Data
  const [units, setUnits] = useState<DepartmentUnit[]>(initialState?.units || DEFAULT_UNITS);
  const [ceilings, setCeilings] = useState<BudgetCeiling[]>(initialState?.ceilings || []);
  const [records, setRecords] = useState<BudgetRecord[]>(initialState?.records || []);

  // Live Connected S01 Database State
  const [logoLoadError, setLogoLoadError] = useState(false);
  const [isRefreshingAttachedDb, setIsRefreshingAttachedDb] = useState(false);
  const [attachedDbSyncedAt, setAttachedDbSyncedAt] = useState<string | null>(null);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [systemRefreshKey, setSystemRefreshKey] = useState(0);
  const [dbSyncVersion, setDbSyncVersion] = useState(0);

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
  const isFetchingAttachedRef = useRef(false);
  const pendingAttachedSyncRef = useRef<{
    mode: 'init' | 'poll' | 'manual' | 'reset';
    forceOverwrite?: boolean;
  } | null>(null);
  const recordsRef = useRef(records);
  recordsRef.current = records;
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
        ch.postMessage({
          sender: tabIdRef.current,
          state: payload,
          dbHash: lastAttachedHashRef.current,
        });
        ch.close();
      } catch {
        // ignore BroadcastChannel errors
      }
    }
  }, [ceilings, records, selectedYear, units]);

  // Listen for live updates from other browser tabs
  useEffect(() => {
    const applyIncoming = (incoming: PersistedAppState, incomingHash?: string | null) => {
      isApplyingExternalSyncRef.current = true;
      if (incomingHash) {
        lastAttachedHashRef.current = incomingHash;
      }
      setSelectedYear(incoming.selectedYear);
      setUnits(incoming.units);
      setCeilings(incoming.ceilings);
      setRecords(incoming.records);
    };

    let ch: BroadcastChannel | null = null;
    if (typeof BroadcastChannel !== 'undefined') {
      try {
        ch = new BroadcastChannel(SYNC_CHANNEL_NAME);
        ch.onmessage = (
          evt: MessageEvent<{
            sender?: string;
            type?: 'db_reset';
            state?: PersistedAppState;
            dbHash?: string | null;
          }>
        ) => {
          if (evt.data?.sender === tabIdRef.current) return;
          if (evt.data?.type === 'db_reset') {
            lastAttachedHashRef.current = evt.data.dbHash ?? null;
            setSidebarOpen(false);
            setActiveView('dashboard');
            setSelectedPeriod('ALL');
            setSelectedUnitId('ALL');
            setSystemRefreshKey((k) => k + 1);
          }
          if (evt.data?.state) {
            applyIncoming(evt.data.state, evt.data.dbHash);
          }
        };
      } catch {
        ch = null;
      }
    }

    const onStorage = (e: StorageEvent) => {
      if (e.key === STORAGE_ATTACHED_DB_HASH_KEY) {
        lastAttachedHashRef.current = e.newValue;
      } else if (e.key === STORAGE_STATE_KEY && e.newValue) {
        try {
          const parsed = JSON.parse(e.newValue) as PersistedAppState;
          applyIncoming(parsed);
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

  // Always-on connected database sync (/assets/aistudio/S1_c298de46)
  const syncFromAttachedFileDatabase = useCallback(
    async (opts: { mode: 'init' | 'poll' | 'manual' | 'reset'; forceOverwrite?: boolean }) => {
      if (isFetchingAttachedRef.current) {
        const currentPending = pendingAttachedSyncRef.current;
        const isIncomingPriority = opts.mode === 'manual' || opts.mode === 'reset';
        const isPendingPriority =
          currentPending?.mode === 'manual' || currentPending?.mode === 'reset';
        if (isIncomingPriority || !isPendingPriority) {
          pendingAttachedSyncRef.current = opts;
        }
        return;
      }

      isFetchingAttachedRef.current = true;
      const showSpinner = opts.mode === 'manual' || opts.mode === 'reset';
      if (showSpinner) {
        setIsRefreshingAttachedDb(true);
      }

      try {
        const snapshot = await readAttachedFileDatabase('2570', unitsRef.current);
        const targetYear = snapshot.fiscalYear;
        const prevHash = lastAttachedHashRef.current;
        const hashChanged = !prevHash || prevHash !== snapshot.hash;
        const currentYearRecords = recordsRef.current.filter((r) => r.fiscalYear === targetYear);
        const needsInitialPopulate =
          currentYearRecords.length === 0 && snapshot.records.length > 0;
        const shouldApplyRecords =
          Boolean(opts.forceOverwrite) ||
          opts.mode === 'reset' ||
          needsInitialPopulate ||
          hashChanged;

        setAttachedDbSyncedAt(snapshot.fetchedAt);

        if (shouldApplyRecords) {
          lastAttachedHashRef.current = snapshot.hash;
          try {
            localStorage.setItem(STORAGE_ATTACHED_DB_HASH_KEY, snapshot.hash);
          } catch {
            // ignore storage errors
          }

          if (opts.mode === 'reset' || opts.forceOverwrite) {
            setRecords(snapshot.records);
            setCeilings(snapshot.ceilings);
          } else {
            setRecords((prev) => [
              ...snapshot.records,
              ...prev.filter((r) => r.fiscalYear !== targetYear),
            ]);
            setCeilings((prev) => {
              const otherYears = prev.filter((c) => c.fiscalYear !== targetYear);
              return [...snapshot.ceilings, ...otherYears];
            });
          }

          if (
            (hashChanged || opts.forceOverwrite || opts.mode === 'reset') &&
            snapshot.records.length > 0
          ) {
            setSelectedYear(targetYear);
          }

          setDbSyncVersion((v) => v + 1);
        }

        if (opts.mode === 'manual') {
          showNotice(
            'success',
            `อัปเดตข้อมูลล่าสุดจากฐานข้อมูล S1 สำเร็จ (${snapshot.records.length} รายการ)`
          );
        } else if (opts.mode === 'poll' && prevHash && hashChanged) {
          showNotice(
            'info',
            `ตรวจพบการแก้ไขในฐานข้อมูล S1 และอัปเดตข้อมูลบนหน้าเว็บทันทีเรียบร้อยแล้ว (${snapshot.records.length} รายการ)`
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
        const pending = pendingAttachedSyncRef.current;
        if (pending) {
          pendingAttachedSyncRef.current = null;
          void syncFromAttachedFileDatabase(pending);
        }
      }
    },
    [showNotice]
  );

  // Real-time SSE stream + 1-second polling + immediate focus/visibility/online refresh
  useEffect(() => {
    void syncFromAttachedFileDatabase({ mode: 'init' });

    let eventSource: EventSource | null = null;
    if (typeof EventSource !== 'undefined') {
      try {
        eventSource = new EventSource(ATTACHED_DB_STREAM_PATH);
        eventSource.addEventListener('db-update', () => {
          void syncFromAttachedFileDatabase({ mode: 'poll' });
        });
      } catch {
        eventSource = null;
      }
    }

    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void syncFromAttachedFileDatabase({ mode: 'poll' });
      }
    }, ATTACHED_DB_POLL_INTERVAL_MS);

    const onImmediateCheck = () => {
      if (document.visibilityState === 'visible') {
        void syncFromAttachedFileDatabase({ mode: 'poll' });
      }
    };

    document.addEventListener('visibilitychange', onImmediateCheck);
    window.addEventListener('focus', onImmediateCheck);
    window.addEventListener('online', onImmediateCheck);

    return () => {
      if (eventSource) {
        eventSource.close();
      }
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onImmediateCheck);
      window.removeEventListener('focus', onImmediateCheck);
      window.removeEventListener('online', onImmediateCheck);
    };
  }, [syncFromAttachedFileDatabase]);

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
    showNotice('success', 'อัปเดตสถานะการติดตามโครงการเรียบร้อยแล้ว');
  };

  const handleDeleteRecord = (rec: BudgetRecord) => {
    setConfirmDialog({
      isOpen: true,
      title: 'ยืนยันการลบรายการ?',
      description: `ต้องการลบรายการ "${rec.title}" ออกจากหน้าจอหรือไม่`,
      details: [`หน่วยงาน: ${rec.unitName}`, `ประเภท: ${rec.recordType}`],
      confirmLabel: 'ลบรายการ',
      tone: 'danger',
      onConfirm: () => {
        setRecords((prev) => prev.filter((r) => r.id !== rec.id));
        setConfirmDialog((prev) => ({ ...prev, isOpen: false }));
        showNotice('info', `ลบรายการ "${rec.title}" แล้ว`);
      },
    });
  };

  const executeFullReset = useCallback(
    (noticeMessage: string) => {
      try {
        localStorage.removeItem('thai_budget_2570_sheet_meta');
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
            type: 'db_reset',
            state: resetPayload,
            dbHash: null,
          });
          ch.close();
        } catch {
          // ignore BroadcastChannel errors
        }
      }

      lastAttachedHashRef.current = null;
      isApplyingExternalSyncRef.current = false;
      setUnits(DEFAULT_UNITS);
      setCeilings(starter.ceilings);
      setRecords(starter.records);
      setSelectedYear('2570');
      setActiveView('dashboard');
      setSidebarOpen(false);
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
        'ค่าที่ปรับแก้ในเครื่องและตัวกรองทั้งหมดจะถูกล้าง แล้วโหลดข้อมูลล่าสุดจากฐานข้อมูล S1 ใหม่ทั้งหมด',
      details: [
        `รายการปัจจุบันในระบบ: ${records.length} รายการ`,
        'ล้างแคชในเครื่องและโหลดข้อมูลล่าสุดจากฐานข้อมูล S1 ทันที',
        'รีเซ็ตมุมมองกลับเป็นค่าเริ่มต้น (ปีงบประมาณ พ.ศ. 2570)',
      ],
      confirmLabel: 'ยืนยันรีเซ็ตทั้งหมด',
      cancelLabel: 'ยกเลิก',
      tone: 'danger',
      onConfirm: () => {
        setConfirmBusy(true);
        executeFullReset('รีเซ็ตข้อมูลและโหลดข้อมูลล่าสุดจากฐานข้อมูล S1 เรียบร้อยแล้ว');
      },
    });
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
    showNotice(
      'success',
      nextDone
        ? `บันทึก "${rec.title}" เป็นดำเนินการเรียบร้อยแล้ว`
        : `ปรับ "${rec.title}" กลับเป็นยังไม่แล้วเสร็จ`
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
        attachedDbSyncedAt={attachedDbSyncedAt}
        isRefreshingDb={isRefreshingAttachedDb}
        isDark={isDark}
        logoUrl={CDD_EMBLEM_URL}
        logoLoadError={logoLoadError}
        onLogoError={() => setLogoLoadError(true)}
        onClose={() => setSidebarOpen(false)}
        onSelectView={(view) => setActiveView(view)}
        onSelectYear={(year) => setSelectedYear(year)}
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
        {/* Always-On Connected S1 Database Strip */}
        <div className="no-print flex flex-wrap items-center justify-between gap-3 rounded-xl border border-blue-200 bg-blue-50/70 px-4 py-2 text-xs text-blue-900 dark:border-blue-900/60 dark:bg-blue-950/30 dark:text-blue-200">
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <Radio className="h-3.5 w-3.5 shrink-0 text-blue-600 dark:text-blue-400" />
            <span>
              เชื่อมต่อฐานข้อมูล <strong>S1</strong> ตลอดเวลา · อัปเดตอัตโนมัติเมื่อข้อมูลเปลี่ยน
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

        {/* Streamlined Global Filter Strip */}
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
                disabled={records.length === 0 && ceilings.length === 0}
                className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-1.5 text-xs font-medium text-slate-600 transition-colors hover:border-rose-300 hover:bg-rose-50 hover:text-rose-700 disabled:opacity-40 whitespace-nowrap shrink-0 dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-300 dark:hover:border-rose-800 dark:hover:bg-rose-950/40 dark:hover:text-rose-300"
                title="ล้างค่าที่ปรับแก้ในเครื่องและโหลดข้อมูลล่าสุดจากฐานข้อมูล S1 ใหม่"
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
              dbSyncVersion={dbSyncVersion}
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
            dbSyncVersion={dbSyncVersion}
            onUpdateProjectTracking={handleUpdateProjectTracking}
            onToggleCompleted={handleToggleRecordCompleted}
            onDelete={handleDeleteRecord}
            onLoadStarterTemplate={() => {
              void syncFromAttachedFileDatabase({ mode: 'manual', forceOverwrite: true });
            }}
          />
        )}
      </main>

      {/* Bottom Copyright Banner */}
      <footer className="print-footer mt-8 border-t border-slate-200 bg-white/90 px-4 py-4 text-center text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-900/90 dark:text-slate-300">
        <div className="mx-auto max-w-[1440px]">
          © 2026 สถาบันการพัฒนาชุมชน กลุ่มงานประสานแผนและยุทธศาสตร์ - All Rights Reserved.
        </div>
      </footer>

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
