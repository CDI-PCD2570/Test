import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { User } from 'firebase/auth';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Coins,
  Filter,
  Link2,
  LogOut,
  Menu,
  Moon,
  Receipt,
  RefreshCw,
  RotateCcw,
  Share2,
  Sheet,
  Sun,
  TrendingUp,
  Unlink,
  Wallet,
  X,
} from 'lucide-react';
import { BudgetCharts } from './components/BudgetCharts';
import { ConfirmDialog } from './components/ConfirmDialog';
import { ExecutiveReport } from './components/ExecutiveReport';
import { GoogleSheetPickerModal } from './components/GoogleSheetPickerModal';
import { OffCanvasSidebar } from './components/OffCanvasSidebar';
import { ProjectTrackingBoard } from './components/ProjectTrackingBoard';
import {
  clearFirestoreDefaultSheet,
  deleteFirestoreSavedSheet,
  initFirebaseAuth,
  listUserSavedSheets,
  loadFirestoreDefaultSheet,
  purgeRevokedLegacyConnectionFromFirestore,
  saveFirestoreSheetConnection,
  signInWithGoogle,
  signOutFromGoogle,
} from './lib/firebase';
import {
  buildGoogleSheetShareUrl,
  clearServerSheetConnection,
  fetchGoogleSheetSnapshot,
  loadServerSavedSheetConnection,
  readGoogleSheetConnectionFromUrl,
  saveServerSheetConnection,
  syncGoogleSheetUrlQuery,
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
  GoogleSheetConnectionInfo,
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

const STORAGE_STATE_KEY = 'thai_budget_2570_gsheet_state_v1';
const STORAGE_SHEET_META_KEY = 'thai_budget_2570_gsheet_meta_v1';
const STORAGE_THEME_KEY = 'thai_budget_2570_theme';
const STORAGE_PURGED_LEGACY_CONN_KEY = 'thai_budget_2570_purged_conn_1lsNw3_v1';
const STORAGE_PURGED_FS_CONN_KEY = 'thai_budget_2570_purged_fs_1lsNw3_v1';
const REVOKED_LEGACY_SHEET_ID = '1lsNw3XNzA1WW22NGGNJm6g6Uoyl-ahCeXyzVlGR_MDw';
const SYNC_CHANNEL_NAME = 'thai_budget_2570_gsheet_realtime_sync';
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

function loadSheetConnectionMeta(): GoogleSheetConnectionInfo | null {
  try {
    const raw = localStorage.getItem(STORAGE_SHEET_META_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<GoogleSheetConnectionInfo>;
    if (!parsed || typeof parsed.sheetId !== 'string' || !parsed.sheetId.trim()) {
      return null;
    }
    return {
      sheetId: parsed.sheetId.trim(),
      sheetName: typeof parsed.sheetName === 'string' ? parsed.sheetName : undefined,
      gid: typeof parsed.gid === 'string' ? parsed.gid : undefined,
      spreadsheetTitle:
        typeof parsed.spreadsheetTitle === 'string' ? parsed.spreadsheetTitle : undefined,
      availableSheets: Array.isArray(parsed.availableSheets) ? parsed.availableSheets : undefined,
      autoSyncSeconds:
        typeof parsed.autoSyncSeconds === 'number' && Number.isFinite(parsed.autoSyncSeconds)
          ? parsed.autoSyncSeconds
          : 5,
      lastSyncedAt: typeof parsed.lastSyncedAt === 'string' ? parsed.lastSyncedAt : undefined,
      lastHash: typeof parsed.lastHash === 'string' ? parsed.lastHash : undefined,
      connectedMode: parsed.connectedMode === 'api' ? 'api' : 'public-csv',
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
    // Purge legacy local-file database keys and the removed sheet connection once
    try {
      localStorage.removeItem('thai_budget_2570_state_v1');
      localStorage.removeItem('thai_budget_2570_state_v2');
      localStorage.removeItem('thai_budget_2570_state_v3');
      localStorage.removeItem('thai_budget_2570_attached_db_hash');
      localStorage.removeItem('thai_budget_2570_sheet_meta');

      if (!localStorage.getItem(STORAGE_PURGED_LEGACY_CONN_KEY)) {
        const meta = loadSheetConnectionMeta();
        if (meta?.sheetId === REVOKED_LEGACY_SHEET_ID) {
          localStorage.removeItem(STORAGE_SHEET_META_KEY);
          localStorage.removeItem(STORAGE_STATE_KEY);
        }
        const fromUrl = readGoogleSheetConnectionFromUrl();
        if (fromUrl?.sheetId === REVOKED_LEGACY_SHEET_ID) {
          syncGoogleSheetUrlQuery(null);
        }
        localStorage.setItem(STORAGE_PURGED_LEGACY_CONN_KEY, '1');
      }
    } catch {
      // ignore storage errors
    }

    const saved = loadPersistedState();
    if (saved) {
      return saved;
    }

    return {
      selectedYear: '2570' as FiscalYear,
      units: DEFAULT_UNITS,
      ceilings: [] as BudgetCeiling[],
      records: [] as BudgetRecord[],
      updatedAt: new Date().toISOString(),
    };
  }, []);

  // Theme state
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

  // Initial Google Sheet priority: URL ?sheetId=... -> localStorage -> server saved connection
  const initialSheetChoice = useMemo(() => {
    const fromUrl = readGoogleSheetConnectionFromUrl();
    const fromStorage = loadSheetConnectionMeta();
    if (fromUrl) {
      const sameSheet =
        fromStorage &&
        fromStorage.sheetId === fromUrl.sheetId &&
        (fromStorage.sheetName || '') === (fromUrl.sheetName || '') &&
        (fromStorage.gid || '') === (fromUrl.gid || '');
      return {
        connection: sameSheet ? { ...fromStorage, autoSyncSeconds: fromUrl.autoSyncSeconds } : fromUrl,
        fromUrlChangedSheet: Boolean(!sameSheet),
      };
    }
    return {
      connection: fromStorage,
      fromUrlChangedSheet: false,
    };
  }, []);

  // Filters
  const [selectedYear, setSelectedYear] = useState<FiscalYear>(
    initialState?.selectedYear || '2570'
  );
  const [selectedPeriod, setSelectedPeriod] = useState<FiscalPeriodFilter>('ALL');
  const [selectedUnitId, setSelectedUnitId] = useState<string>('ALL');

  // Core Budget Data
  const [units, setUnits] = useState<DepartmentUnit[]>(initialState?.units || DEFAULT_UNITS);
  const [ceilings, setCeilings] = useState<BudgetCeiling[]>(
    initialSheetChoice.fromUrlChangedSheet ? [] : initialState?.ceilings || []
  );
  const [records, setRecords] = useState<BudgetRecord[]>(
    initialSheetChoice.fromUrlChangedSheet ? [] : initialState?.records || []
  );

  // Google Account & Sheet Connection State
  const [googleUser, setGoogleUser] = useState<User | null>(null);
  const [googleAccessToken, setGoogleAccessToken] = useState<string | null>(null);
  const [isSigningInGoogle, setIsSigningInGoogle] = useState(false);
  const [savedSheets, setSavedSheets] = useState<GoogleSheetConnectionInfo[]>([]);
  const [sheetConnection, setSheetConnection] = useState<GoogleSheetConnectionInfo | null>(
    initialSheetChoice.connection
  );
  const [sheetModalOpen, setSheetModalOpen] = useState(false);
  const [isSyncingSheet, setIsSyncingSheet] = useState(false);
  const [copiedShareUrl, setCopiedShareUrl] = useState(false);

  // UI & Sync State
  const [logoLoadError, setLogoLoadError] = useState(false);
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
  const isFetchingSheetRef = useRef(false);
  const pendingSheetSyncRef = useRef<{
    target: GoogleSheetConnectionInfo;
    mode: 'init' | 'poll' | 'manual';
  } | null>(null);
  const unitsRef = useRef(units);
  unitsRef.current = units;
  const sheetConnectionRef = useRef(sheetConnection);
  sheetConnectionRef.current = sheetConnection;
  const googleUserRef = useRef(googleUser);
  googleUserRef.current = googleUser;

  const showNotice = useCallback((type: NoticeBanner['type'], message: string) => {
    setNotice({ type, message });
  }, []);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(null), 6000);
    return () => window.clearTimeout(timer);
  }, [notice]);

  // Monitor Google Sign-In state and sync saved sheets from Firestore
  useEffect(() => {
    const unsubscribe = initFirebaseAuth((user, accessToken) => {
      googleUserRef.current = user;
      setGoogleUser(user);
      setGoogleAccessToken(accessToken);
      if (user) {
        void (async () => {
          try {
            if (!localStorage.getItem(STORAGE_PURGED_FS_CONN_KEY)) {
              await purgeRevokedLegacyConnectionFromFirestore(user);
              localStorage.setItem(STORAGE_PURGED_FS_CONN_KEY, '1');
            }
          } catch {
            // ignore storage errors
          }
          const list = await listUserSavedSheets(user.uid).catch(() => []);
          setSavedSheets(list);
        })();
      } else {
        setSavedSheets([]);
      }
    });
    return () => unsubscribe();
  }, []);

  // Load remembered connection from backend or Firestore if user opened root URL in a fresh browser,
  // or sync existing local/URL connection to backend so others opening root URL get it too.
  useEffect(() => {
    let cancelled = false;
    if (sheetConnectionRef.current) {
      void saveServerSheetConnection(sheetConnectionRef.current);
      return;
    }
    void (async () => {
      const serverConn = await loadServerSavedSheetConnection();
      const remembered = serverConn || (await loadFirestoreDefaultSheet());
      if (cancelled || !remembered || sheetConnectionRef.current) return;
      sheetConnectionRef.current = remembered;
      setSheetConnection(remembered);
      void saveServerSheetConnection(remembered);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // Persist Google Sheet connection metadata locally and keep shareable URL query synchronized
  useEffect(() => {
    try {
      if (sheetConnection) {
        localStorage.setItem(STORAGE_SHEET_META_KEY, JSON.stringify(sheetConnection));
      } else {
        localStorage.removeItem(STORAGE_SHEET_META_KEY);
      }
    } catch {
      // ignore storage errors
    }
    syncGoogleSheetUrlQuery(sheetConnection);
  }, [sheetConnection]);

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
          sheetConnection: sheetConnectionRef.current,
        });
        ch.close();
      } catch {
        // ignore BroadcastChannel errors
      }
    }
  }, [ceilings, records, selectedYear, units]);

  // Listen for live updates from other browser tabs
  useEffect(() => {
    const applyIncoming = (
      incoming: PersistedAppState,
      incomingConn?: GoogleSheetConnectionInfo | null
    ) => {
      isApplyingExternalSyncRef.current = true;
      setSelectedYear(incoming.selectedYear);
      setUnits(incoming.units);
      setCeilings(incoming.ceilings);
      setRecords(incoming.records);
      if (incomingConn !== undefined) {
        setSheetConnection(incomingConn);
      }
      setDbSyncVersion((v) => v + 1);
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
            sheetConnection?: GoogleSheetConnectionInfo | null;
          }>
        ) => {
          if (evt.data?.sender === tabIdRef.current) return;
          if (evt.data?.type === 'db_reset') {
            setSidebarOpen(false);
            setActiveView('dashboard');
            setSelectedPeriod('ALL');
            setSelectedUnitId('ALL');
            setSystemRefreshKey((k) => k + 1);
          }
          if (evt.data?.state) {
            applyIncoming(evt.data.state, evt.data.sheetConnection);
          }
        };
      } catch {
        ch = null;
      }
    }

    const onStorage = (e: StorageEvent) => {
      if (e.key === STORAGE_SHEET_META_KEY) {
        setSheetConnection(loadSheetConnectionMeta());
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

  const lastManualConnectKeyRef = useRef<string | null>(null);

  // Sync live data from connected Google Sheet
  const syncFromGoogleSheet = useCallback(
    async (
      target: GoogleSheetConnectionInfo,
      mode: 'init' | 'poll' | 'manual',
      throwOnError = false
    ) => {
      if (isFetchingSheetRef.current) {
        pendingSheetSyncRef.current = { target, mode };
        return;
      }

      isFetchingSheetRef.current = true;
      if (mode === 'manual') {
        setIsSyncingSheet(true);
      }

      try {
        const snapshot = await fetchGoogleSheetSnapshot(target, unitsRef.current, '2570');
        const prevHash = target.lastHash;
        const hashChanged = !prevHash || prevHash !== snapshot.hash;

        const nextMeta: GoogleSheetConnectionInfo = {
          ...target,
          spreadsheetTitle: snapshot.spreadsheetTitle ?? target.spreadsheetTitle,
          sheetName: snapshot.sheetName ?? target.sheetName,
          availableSheets: snapshot.availableSheets ?? target.availableSheets,
          lastSyncedAt: snapshot.fetchedAt,
          lastHash: snapshot.hash,
          connectedMode: snapshot.connectedMode,
        };

        sheetConnectionRef.current = nextMeta;
        setSheetConnection(nextMeta);

        if (hashChanged || mode === 'manual') {
          setRecords(snapshot.records);
          setCeilings(snapshot.ceilings);
          if (snapshot.records.length > 0) {
            setSelectedYear(snapshot.fiscalYear);
          }
          setDbSyncVersion((v) => v + 1);
        }

        const displayTitle =
          snapshot.spreadsheetTitle || target.spreadsheetTitle || 'Google Sheet';

        if (mode === 'manual') {
          if (snapshot.records.length === 0) {
            showNotice(
              'info',
              `เชื่อมต่อ "${displayTitle}" แล้ว แต่ยังไม่พบแถวข้อมูลโครงการในแท็บที่เลือก`
            );
          } else {
            showNotice(
              'success',
              `ซิงค์ข้อมูลจาก "${displayTitle}" สำเร็จ (${snapshot.records.length} รายการ)`
            );
          }
        } else if (mode === 'poll' && prevHash && hashChanged) {
          showNotice(
            'info',
            `ตรวจพบการแก้ไขใน Google Sheet และอัปเดตข้อมูลบนหน้าเว็บทันทีแล้ว (${snapshot.records.length} รายการ)`
          );
        }
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : 'ไม่สามารถดึงข้อมูลล่าสุดจาก Google Sheet ได้';
        if (throwOnError) {
          throw err;
        }
        if (mode === 'manual') {
          showNotice('error', msg);
        }
      } finally {
        isFetchingSheetRef.current = false;
        if (mode === 'manual') {
          setIsSyncingSheet(false);
        }
        const pending = pendingSheetSyncRef.current;
        if (pending) {
          pendingSheetSyncRef.current = null;
          void syncFromGoogleSheet(pending.target, pending.mode);
        }
      }
    },
    [showNotice]
  );

  // Continuous live polling + immediate focus/visibility/online check when Google Sheet is connected
  useEffect(() => {
    if (!sheetConnection) return;

    const connKey = `${sheetConnection.sheetId}|${sheetConnection.sheetName || ''}|${sheetConnection.gid || ''}`;
    if (lastManualConnectKeyRef.current === connKey) {
      lastManualConnectKeyRef.current = null;
    } else {
      void syncFromGoogleSheet(sheetConnection, 'init');
    }

    const intervalSec = sheetConnection.autoSyncSeconds;
    let timer: number | null = null;
    if (intervalSec > 0) {
      timer = window.setInterval(() => {
        if (document.visibilityState === 'visible' && sheetConnectionRef.current) {
          void syncFromGoogleSheet(sheetConnectionRef.current, 'poll');
        }
      }, intervalSec * 1000);
    }

    const onImmediateCheck = () => {
      if (document.visibilityState === 'visible' && sheetConnectionRef.current) {
        void syncFromGoogleSheet(sheetConnectionRef.current, 'poll');
      }
    };

    document.addEventListener('visibilitychange', onImmediateCheck);
    window.addEventListener('focus', onImmediateCheck);
    window.addEventListener('online', onImmediateCheck);

    return () => {
      if (timer !== null) window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onImmediateCheck);
      window.removeEventListener('focus', onImmediateCheck);
      window.removeEventListener('online', onImmediateCheck);
    };
  }, [
    sheetConnection?.sheetId,
    sheetConnection?.sheetName,
    sheetConnection?.gid,
    sheetConnection?.autoSyncSeconds,
    syncFromGoogleSheet,
  ]);

  const handleSignInGoogle = useCallback(async () => {
    setIsSigningInGoogle(true);
    try {
      const { user, accessToken } = await signInWithGoogle();
      setGoogleAccessToken(accessToken);
      if (sheetConnectionRef.current) {
        await saveFirestoreSheetConnection(sheetConnectionRef.current, user).catch(() => {});
      }
      const list = await listUserSavedSheets(user.uid).catch(() => []);
      setSavedSheets(list);
      showNotice(
        'success',
        `เชื่อมต่อบัญชี Google สำเร็จ (${user.displayName || user.email})`
      );
      if (!sheetConnectionRef.current) {
        setSheetModalOpen(true);
      }
    } catch (err) {
      showNotice(
        'error',
        err instanceof Error ? err.message : 'ไม่สามารถเชื่อมต่อกับบัญชี Google ได้'
      );
    } finally {
      setIsSigningInGoogle(false);
    }
  }, [showNotice]);

  const handleSignOutGoogle = useCallback(async () => {
    try {
      await signOutFromGoogle();
      setGoogleAccessToken(null);
      showNotice('info', 'ออกจากระบบบัญชี Google แล้ว');
    } catch {
      // ignore
    }
  }, [showNotice]);

  const handleConnectGoogleSheet = async (input: {
    sheetId: string;
    spreadsheetTitle?: string;
    sheetName?: string;
    gid?: string;
    autoSyncSeconds: number;
  }) => {
    const candidate: GoogleSheetConnectionInfo = {
      sheetId: input.sheetId,
      spreadsheetTitle: input.spreadsheetTitle,
      sheetName: input.sheetName,
      gid: input.gid,
      autoSyncSeconds: input.autoSyncSeconds,
    };

    setIsSyncingSheet(true);
    try {
      await syncFromGoogleSheet(candidate, 'manual', true);
      const updated = sheetConnectionRef.current || candidate;
      await saveServerSheetConnection(updated);
      if (googleUserRef.current) {
        await saveFirestoreSheetConnection(updated, googleUserRef.current).catch(() => {});
        const list = await listUserSavedSheets(googleUserRef.current.uid).catch(() => []);
        setSavedSheets(list);
      }
      lastManualConnectKeyRef.current = `${updated.sheetId}|${updated.sheetName || ''}|${updated.gid || ''}`;
      setSheetModalOpen(false);
    } finally {
      setIsSyncingSheet(false);
    }
  };

  const handleCopyShareUrl = useCallback(async () => {
    const activeConn = sheetConnectionRef.current;
    if (!activeConn) return;
    const shareUrl = buildGoogleSheetShareUrl(activeConn);
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedShareUrl(true);
      window.setTimeout(() => setCopiedShareUrl(false), 2500);
      showNotice(
        'success',
        'คัดลอกลิงก์ส่งต่อเรียบร้อยแล้ว — ผู้รับเปิดลิงก์จะเชื่อมต่อ Google Sheet และเห็นข้อมูลล่าสุดทันที'
      );
    } catch {
      setSheetModalOpen(true);
      showNotice('info', 'กรุณาคัดลอกลิงก์ส่งต่อจากหน้าต่างตั้งค่า Google Sheet');
    }
  }, [showNotice]);

  const executeDisconnectGoogleSheet = useCallback(() => {
    const prevSheetId = sheetConnectionRef.current?.sheetId;
    sheetConnectionRef.current = null;

    try {
      localStorage.removeItem(STORAGE_SHEET_META_KEY);
      localStorage.removeItem(STORAGE_STATE_KEY);
    } catch {
      // ignore
    }

    void clearServerSheetConnection();
    void clearFirestoreDefaultSheet(googleUserRef.current).catch(() => {});
    if (prevSheetId && googleUserRef.current) {
      void deleteFirestoreSavedSheet(googleUserRef.current, prevSheetId).catch(() => {});
      setSavedSheets((prev) => prev.filter((item) => item.sheetId !== prevSheetId));
    }
    syncGoogleSheetUrlQuery(null);

    const emptyPayload: PersistedAppState = {
      selectedYear: '2570',
      units: DEFAULT_UNITS,
      ceilings: [],
      records: [],
      updatedAt: new Date().toISOString(),
    };

    if (typeof BroadcastChannel !== 'undefined') {
      try {
        const ch = new BroadcastChannel(SYNC_CHANNEL_NAME);
        ch.postMessage({
          sender: tabIdRef.current,
          type: 'db_reset',
          state: emptyPayload,
          sheetConnection: null,
        });
        ch.close();
      } catch {
        // ignore
      }
    }

    setSheetConnection(null);
    setRecords([]);
    setCeilings([]);
    setUnits(DEFAULT_UNITS);
    setSelectedYear('2570');
    setSelectedPeriod('ALL');
    setSelectedUnitId('ALL');
    setSheetModalOpen(false);
    setSystemRefreshKey((k) => k + 1);
    setConfirmBusy(false);
    setConfirmDialog((prev) => ({ ...prev, isOpen: false }));
    showNotice('info', 'ตัดการเชื่อมต่อ Google Sheet และล้างข้อมูลบนหน้าจอเรียบร้อยแล้ว');
  }, [showNotice]);

  const handleDeleteSavedSheet = useCallback(
    async (sheetId: string) => {
      if (googleUserRef.current) {
        await deleteFirestoreSavedSheet(googleUserRef.current, sheetId).catch(() => {});
      }
      setSavedSheets((prev) => prev.filter((item) => item.sheetId !== sheetId));
      if (sheetConnectionRef.current?.sheetId === sheetId) {
        executeDisconnectGoogleSheet();
      } else {
        showNotice('info', 'ลบการเชื่อมต่อ Google Sheet ที่บันทึกไว้ออกเรียบร้อยแล้ว');
      }
    },
    [executeDisconnectGoogleSheet, showNotice]
  );

  const handleDisconnectGoogleSheet = () => {
    setConfirmDialog({
      isOpen: true,
      title: 'ยืนยันการตัดการเชื่อมต่อ Google Sheet?',
      description:
        'ระบบจะยกเลิกการเชื่อมต่อกับ Google Sheet นี้และล้างข้อมูลที่แสดงบนหน้าจอทั้งหมด',
      details: sheetConnection
        ? [
            `ไฟล์: ${sheetConnection.spreadsheetTitle || 'Google Sheet'}${
              sheetConnection.sheetName ? ` · แท็บ "${sheetConnection.sheetName}"` : ''
            }`,
          ]
        : undefined,
      confirmLabel: 'ตัดการเชื่อมต่อ',
      cancelLabel: 'ยกเลิก',
      tone: 'danger',
      onConfirm: executeDisconnectGoogleSheet,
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

  // Executive Datasets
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

  // Budget Totals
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
    showNotice('success', 'อัปเดตสถานะการติดตามโครงการบนหน้าจอเรียบร้อยแล้ว');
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

  const handleResetAllData = () => {
    setConfirmDialog({
      isOpen: true,
      title: 'ยืนยันรีเซ็ตข้อมูลและซิงค์ใหม่?',
      description: sheetConnection
        ? 'ค่าที่ปรับแก้ในเครื่องและตัวกรองทั้งหมดจะถูกล้าง แล้วโหลดข้อมูลล่าสุดจาก Google Sheet ใหม่ทั้งหมด'
        : 'ตัวกรองและข้อมูลทั้งหมดในเครื่องจะถูกล้าง',
      details: [
        `รายการปัจจุบันในระบบ: ${records.length} รายการ`,
        sheetConnection
          ? `ซิงค์ใหม่จาก: ${sheetConnection.spreadsheetTitle || 'Google Sheet'}`
          : 'ยังไม่ได้เชื่อมต่อ Google Sheet',
      ],
      confirmLabel: 'ยืนยันรีเซ็ต',
      cancelLabel: 'ยกเลิก',
      tone: 'danger',
      onConfirm: () => {
        setSelectedPeriod('ALL');
        setSelectedUnitId('ALL');
        setConfirmDialog((prev) => ({ ...prev, isOpen: false }));
        if (sheetConnection) {
          void syncFromGoogleSheet({ ...sheetConnection, lastHash: undefined }, 'manual');
        } else {
          executeDisconnectGoogleSheet();
        }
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
        sheetConnection={sheetConnection}
        googleUser={googleUser}
        isSigningInGoogle={isSigningInGoogle}
        isSyncingSheet={isSyncingSheet}
        isDark={isDark}
        logoUrl={CDD_EMBLEM_URL}
        logoLoadError={logoLoadError}
        onLogoError={() => setLogoLoadError(true)}
        onClose={() => setSidebarOpen(false)}
        onSelectView={(view) => setActiveView(view)}
        onSelectYear={(year) => setSelectedYear(year)}
        onOpenSheetModal={() => setSheetModalOpen(true)}
        onSyncSheetNow={() => {
          if (sheetConnection) {
            void syncFromGoogleSheet(sheetConnection, 'manual');
          } else {
            setSheetModalOpen(true);
          }
        }}
        onCopyShareUrl={() => {
          void handleCopyShareUrl();
        }}
        onSignInGoogle={() => {
          void handleSignInGoogle();
        }}
        onSignOutGoogle={() => {
          void handleSignOutGoogle();
        }}
        onToggleTheme={() => setIsDark((d) => !d)}
      />

      {/* Sticky Compact Top Header */}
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
            {googleUser ? (
              <div className="inline-flex h-[38px] items-center gap-2 rounded-lg border border-slate-200 bg-white px-2.5 text-xs dark:border-slate-700 dark:bg-slate-800">
                {googleUser.photoURL ? (
                  <img
                    src={googleUser.photoURL}
                    alt={googleUser.displayName || 'Google'}
                    referrerPolicy="no-referrer"
                    className="h-6 w-6 rounded-full object-cover"
                  />
                ) : (
                  <span className="flex h-6 w-6 items-center justify-center rounded-full bg-blue-600 text-[11px] font-bold text-white">
                    {(googleUser.displayName || googleUser.email || 'G').slice(0, 1).toUpperCase()}
                  </span>
                )}
                <span className="hidden max-w-[140px] truncate font-medium text-slate-800 md:inline dark:text-slate-100">
                  {googleUser.displayName || googleUser.email}
                </span>
                <button
                  type="button"
                  onClick={() => void handleSignOutGoogle()}
                  title="ออกจากระบบ Google"
                  aria-label="ออกจากระบบ Google"
                  className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-700 dark:hover:text-white"
                >
                  <LogOut className="h-3.5 w-3.5" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => void handleSignInGoogle()}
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
                  <span className="gsi-material-button-contents hidden sm:inline">
                    {isSigningInGoogle ? 'กำลังเชื่อมต่อ...' : 'เชื่อมต่อ Google'}
                  </span>
                </div>
              </button>
            )}

            <button
              type="button"
              onClick={() => setSheetModalOpen(true)}
              className="inline-flex h-[38px] items-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50 px-3 text-xs font-semibold text-emerald-800 transition-colors hover:bg-emerald-100 whitespace-nowrap shrink-0 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200 dark:hover:bg-emerald-900/60"
            >
              <Sheet className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
              <span>{sheetConnection ? 'เลือก/เปลี่ยนชีต' : 'เลือกชีตจาก Google'}</span>
            </button>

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
      <main
        key={systemRefreshKey}
        className="mx-auto w-full max-w-[1440px] flex-1 space-y-5 px-4 py-5 sm:px-6"
      >
        {/* Google Sheet Connection Strip */}
        {sheetConnection ? (
          <div className="no-print flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50/75 px-4 py-2.5 text-xs text-emerald-950 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-200">
            <div className="flex flex-wrap items-center gap-2 min-w-0">
              <Sheet className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
              <span className="min-w-0">
                เชื่อมต่อ Google Sheet:{' '}
                <strong>{sheetConnection.spreadsheetTitle || 'Google Sheets'}</strong>
                {sheetConnection.sheetName ? ` · แท็บ "${sheetConnection.sheetName}"` : ''}
                {sheetConnection.autoSyncSeconds > 0
                  ? ` · อัปเดตอัตโนมัติทุก ${sheetConnection.autoSyncSeconds} วินาที`
                  : ' · ซิงค์ด้วยตนเอง'}
                {sheetConnection.lastSyncedAt
                  ? ` · ซิงค์ล่าสุด: ${formatThaiDateTime(sheetConnection.lastSyncedAt)}`
                  : ''}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  void handleCopyShareUrl();
                }}
                className="inline-flex min-h-[30px] items-center gap-1 rounded-md border border-blue-300 bg-blue-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-blue-700"
              >
                {copiedShareUrl ? (
                  <>
                    <Check className="h-3 w-3" />
                    คัดลอกลิงก์แล้ว
                  </>
                ) : (
                  <>
                    <Share2 className="h-3 w-3" />
                    คัดลอกลิงก์ส่งต่อ
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => {
                  void syncFromGoogleSheet(sheetConnection, 'manual');
                }}
                disabled={isSyncingSheet}
                className="inline-flex min-h-[30px] items-center gap-1 rounded-md border border-emerald-300 bg-white px-2.5 py-1 text-[11px] font-medium text-emerald-800 hover:bg-emerald-50 disabled:opacity-50 dark:border-emerald-800 dark:bg-slate-800 dark:text-emerald-200"
              >
                <RefreshCw className={`h-3 w-3 ${isSyncingSheet ? 'animate-spin' : ''}`} />
                ซิงค์ทันที
              </button>
              <button
                type="button"
                onClick={() => setSheetModalOpen(true)}
                className="inline-flex min-h-[30px] items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                <Link2 className="h-3 w-3" />
                เปลี่ยนชีต
              </button>
              <button
                type="button"
                onClick={handleDisconnectGoogleSheet}
                className="inline-flex min-h-[30px] items-center gap-1 rounded-md border border-rose-200 bg-white px-2.5 py-1 text-[11px] font-medium text-rose-700 hover:bg-rose-50 dark:border-rose-900 dark:bg-slate-800 dark:text-rose-300"
              >
                <Unlink className="h-3 w-3" />
                ตัดการเชื่อมต่อ
              </button>
            </div>
          </div>
        ) : (
          <div className="no-print flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50/80 px-4 py-3 text-xs text-amber-950 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200">
            <div className="flex items-center gap-2.5 min-w-0">
              <Sheet className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
              <span>
                ยังไม่ได้เชื่อมต่อ Google Sheet — เชื่อมต่อบัญชี Google แล้วเลือกไฟล์ชีตเพื่อดึงข้อมูลและอัปเดตทันที
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {!googleUser && (
                <button
                  type="button"
                  onClick={() => void handleSignInGoogle()}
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
                      {isSigningInGoogle ? 'กำลังเชื่อมต่อ...' : 'เชื่อมต่อ Google'}
                    </span>
                  </div>
                </button>
              )}
              <button
                type="button"
                onClick={() => setSheetModalOpen(true)}
                className="inline-flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
              >
                <Sheet className="h-3.5 w-3.5" />
                เลือกชีตจาก Google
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
                title="ล้างค่าที่ปรับแก้ในเครื่องและซิงค์ข้อมูลล่าสุดจาก Google Sheet ใหม่"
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
            onLoadStarterTemplate={() => setSheetModalOpen(true)}
          />
        )}
      </main>

      {/* Bottom Copyright Banner */}
      <footer className="print-footer mt-8 border-t border-slate-200 bg-white/90 px-4 py-4 text-center text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-900/90 dark:text-slate-300">
        <div className="mx-auto max-w-[1440px]">
          © 2026 สถาบันการพัฒนาชุมชน กลุ่มงานประสานแผนและยุทธศาสตร์ - All Rights Reserved.
        </div>
      </footer>

      {/* Google Sheet Picker Modal */}
      <GoogleSheetPickerModal
        isOpen={sheetModalOpen}
        connection={sheetConnection}
        googleUser={googleUser}
        googleAccessToken={googleAccessToken}
        savedSheets={savedSheets}
        isConnecting={isSyncingSheet}
        isSigningInGoogle={isSigningInGoogle}
        onClose={() => setSheetModalOpen(false)}
        onConnect={handleConnectGoogleSheet}
        onDisconnect={handleDisconnectGoogleSheet}
        onDeleteSavedSheet={handleDeleteSavedSheet}
        onSignInGoogle={handleSignInGoogle}
        onSignOutGoogle={handleSignOutGoogle}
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
