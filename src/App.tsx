import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { User } from 'firebase/auth';
import {
  AlertCircle,
  Calendar,
  CheckCircle2,
  ClipboardList,
  Coins,
  Download,
  FileSpreadsheet,
  Filter,
  Info,
  LogOut,
  Moon,
  Receipt,
  RefreshCw,
  Save,
  Settings2,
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
import { GoogleSignInButton } from './components/GoogleSignInButton';
import { InlineRecordForm } from './components/InlineRecordForm';
import { RecordsLedger } from './components/RecordsLedger';
import { SheetsModal } from './components/SheetsModal';
import {
  clearAccessToken,
  getAccessToken,
  googleSignIn,
  initAuth,
  logoutGoogle,
} from './lib/googleAuth';
import {
  createBudgetSpreadsheet,
  extractSpreadsheetId,
  inspectSpreadsheet,
  readAllBudgetData,
  SheetsApiError,
  writeAllBudgetData,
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
  SheetConnectionInfo,
} from './types/budget';
import {
  exportRecordsToCSV,
  formatCurrencyTHB,
  formatPercent,
  generateId,
  matchesQuarterFilter,
} from './utils/formatters';
import { parseOperationalPlanCSV } from './utils/csvImporter';
import { buildStarterTemplate2570 } from './utils/starterTemplate';

const STORAGE_SHEET_META_KEY = 'thai_budget_2570_sheet_meta';
const STORAGE_SHEET_BY_EMAIL_KEY = 'thai_budget_2570_sheet_by_email';
const STORAGE_MANUAL_LOGOUT_KEY = 'thai_budget_2570_manual_logout';
const STORAGE_THEME_KEY = 'thai_budget_2570_theme';
const CDD_EMBLEM_URL =
  'https://upload.wikimedia.org/wikipedia/commons/f/fb/Emblem_of_the_Community_Development_Department.svg';

function readSheetByEmail(email: string | null | undefined): SheetConnectionInfo | null {
  if (!email) return null;
  try {
    const raw = localStorage.getItem(STORAGE_SHEET_BY_EMAIL_KEY);
    if (!raw) return null;
    const map = JSON.parse(raw) as Record<string, SheetConnectionInfo>;
    return map[email.toLowerCase()] || null;
  } catch {
    return null;
  }
}

function writeSheetByEmail(email: string | null | undefined, info: SheetConnectionInfo | null) {
  if (!email) return;
  try {
    const raw = localStorage.getItem(STORAGE_SHEET_BY_EMAIL_KEY);
    const map = raw ? (JSON.parse(raw) as Record<string, SheetConnectionInfo>) : {};
    const key = email.toLowerCase();
    if (info) {
      map[key] = info;
    } else {
      delete map[key];
    }
    localStorage.setItem(STORAGE_SHEET_BY_EMAIL_KEY, JSON.stringify(map));
  } catch {
    // ignore storage errors
  }
}

interface NoticeBanner {
  type: 'success' | 'error' | 'info';
  message: string;
}

export default function App() {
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

  // Filters
  const [selectedYear, setSelectedYear] = useState<FiscalYear>('2570');
  const [selectedPeriod, setSelectedPeriod] = useState<FiscalPeriodFilter>('ALL');
  const [selectedUnitId, setSelectedUnitId] = useState<string>('ALL');

  // Core Budget Data
  const [units, setUnits] = useState<DepartmentUnit[]>(DEFAULT_UNITS);
  const [ceilings, setCeilings] = useState<BudgetCeiling[]>([]);
  const [records, setRecords] = useState<BudgetRecord[]>([]);
  const [hasUnsyncedChanges, setHasUnsyncedChanges] = useState(false);

  // Ceiling Input
  const [ceilingInput, setCeilingInput] = useState<string>('');

  // Editing Record State
  const [editingRecord, setEditingRecord] = useState<BudgetRecord | null>(null);
  const [logoLoadError, setLogoLoadError] = useState(false);

  // Google Auth & Sheets State
  const [user, setUser] = useState<User | null>(null);
  const [hasLiveToken, setHasLiveToken] = useState(false);
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const [sheetsModalOpen, setSheetsModalOpen] = useState(false);
  const skipAutoReadRef = useRef(false);
  const csvInputRef = useRef<HTMLInputElement>(null);
  const hasUnsyncedRef = useRef(false);
  hasUnsyncedRef.current = hasUnsyncedChanges;
  const [connection, setConnection] = useState<SheetConnectionInfo | null>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_SHEET_META_KEY);
      return saved ? (JSON.parse(saved) as SheetConnectionInfo) : null;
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

  const showNotice = useCallback((type: NoticeBanner['type'], message: string) => {
    setNotice({ type, message });
  }, []);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(null), 6000);
    return () => window.clearTimeout(timer);
  }, [notice]);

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

  const handleSheetsError = useCallback(
    (err: unknown, fallbackMessage: string) => {
      if (err instanceof SheetsApiError && err.status === 401) {
        clearAccessToken();
        setHasLiveToken(false);
        showNotice(
          'error',
          'สิทธิ์การเชื่อมต่อ Google Sheets หมดอายุชั่วคราว กรุณากดซิงค์หรือต่ออายุสิทธิ์อีกครั้ง (ระบบยังคงเชื่อมต่อบัญชีเดิมไว้)'
        );
        return;
      }
      const msg = err instanceof Error ? err.message : fallbackMessage;
      showNotice('error', `${fallbackMessage}: ${msg}`);
    },
    [showNotice]
  );

  const performReadFromSheets = useCallback(
    async (token: string, spreadsheetId: string, silent = false, accountEmail?: string | null) => {
      setIsSyncing(true);
      try {
        const result = await readAllBudgetData(token, spreadsheetId);
        setCeilings(result.ceilings);
        setRecords(result.records);
        setUnits(result.units);
        setConnection(result.info);
        writeSheetByEmail(accountEmail ?? user?.email, result.info);
        setHasUnsyncedChanges(false);
        if (!silent) {
          showNotice(
            'success',
            `เชื่อมต่อและอ่านข้อมูลจาก "${result.info.spreadsheetTitle}" สำเร็จ (${result.records.length} รายการ)`
          );
        }
      } catch (err) {
        handleSheetsError(err, 'ไม่สามารถอ่านข้อมูลจาก Google Sheets ได้');
      } finally {
        setIsSyncing(false);
      }
    },
    [handleSheetsError, showNotice, user?.email]
  );

  const autoConnectOrCreateSheet = useCallback(
    async (token: string, authedUser: User, silent = false) => {
      const targetInfo = connection || readSheetByEmail(authedUser.email);
      if (targetInfo?.spreadsheetId) {
        setConnection(targetInfo);
        await performReadFromSheets(token, targetInfo.spreadsheetId, silent, authedUser.email);
        return targetInfo;
      }

      // First-time sign-in with no saved sheet: automatically create & link FY 2570 spreadsheet
      setIsSyncing(true);
      try {
        const info = await createBudgetSpreadsheet(
          token,
          `ระบบติดตามแผนการปฏิบัติงานและงบประมาณ พ.ศ. ${selectedYear}`
        );
        setConnection(info);
        writeSheetByEmail(authedUser.email, info);
        if (records.length > 0 || ceilings.length > 0) {
          setHasUnsyncedChanges(true);
          showNotice(
            'success',
            `เชื่อมต่อบัญชี ${authedUser.email} และสร้างชีต "${info.spreadsheetTitle}" อัตโนมัติแล้ว กด "บันทึกลง Google Sheets" เพื่ออัปโหลดข้อมูลปัจจุบัน`
          );
        } else {
          setHasUnsyncedChanges(false);
          showNotice(
            'success',
            `เชื่อมต่อ Google Sheets "${info.spreadsheetTitle}" อัตโนมัติสำเร็จ (ระบบจะคงการเชื่อมต่อไว้จนกว่าคุณจะกดออกจากระบบ)`
          );
        }
        return info;
      } catch (err) {
        handleSheetsError(err, 'ไม่สามารถสร้างสเปรดชีตอัตโนมัติได้');
        return null;
      } finally {
        setIsSyncing(false);
      }
    },
    [
      ceilings.length,
      connection,
      handleSheetsError,
      performReadFromSheets,
      records.length,
      selectedYear,
      showNotice,
    ]
  );

  useEffect(() => {
    const unsubscribe = initAuth(
      (authedUser, token) => {
        setUser(authedUser);
        setHasLiveToken(true);
        try {
          localStorage.setItem(STORAGE_MANUAL_LOGOUT_KEY, 'false');
        } catch {
          // ignore
        }
        const savedSheet = connection || readSheetByEmail(authedUser.email);
        if (skipAutoReadRef.current) {
          skipAutoReadRef.current = false;
          if (savedSheet && !connection) setConnection(savedSheet);
          return;
        }
        if (savedSheet?.spreadsheetId && !hasUnsyncedRef.current) {
          setConnection(savedSheet);
          performReadFromSheets(token, savedSheet.spreadsheetId, true, authedUser.email);
        }
      },
      (firebaseUser) => {
        let wasManualLogout = false;
        try {
          wasManualLogout = localStorage.getItem(STORAGE_MANUAL_LOGOUT_KEY) === 'true';
        } catch {
          wasManualLogout = false;
        }
        if (firebaseUser && !wasManualLogout) {
          // Keep account & sheet connected across reloads until explicit manual sign-out
          setUser(firebaseUser);
          setHasLiveToken(false);
          if (!connection) {
            const remembered = readSheetByEmail(firebaseUser.email);
            if (remembered) setConnection(remembered);
          }
        } else {
          setUser(null);
          setHasLiveToken(false);
        }
      }
    );
    return () => unsubscribe();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const ensureLiveToken = useCallback(async (): Promise<{
    token: string;
    authedUser: User;
  } | null> => {
    const existing = getAccessToken();
    if (existing && user) {
      return { token: existing, authedUser: user };
    }
    setIsLoggingIn(true);
    skipAutoReadRef.current = true;
    try {
      const result = await googleSignIn({
        loginHint: user?.email,
        selectAccount: !user?.email,
      });
      if (!result) return null;
      setUser(result.user);
      setHasLiveToken(true);
      try {
        localStorage.setItem(STORAGE_MANUAL_LOGOUT_KEY, 'false');
      } catch {
        // ignore
      }
      return { token: result.accessToken, authedUser: result.user };
    } catch (err) {
      skipAutoReadRef.current = false;
      const msg = err instanceof Error ? err.message : 'ไม่สามารถยืนยันสิทธิ์ Google Sheets ได้';
      showNotice('error', msg);
      return null;
    } finally {
      setIsLoggingIn(false);
    }
  }, [showNotice, user]);

  const handleGoogleLogin = async () => {
    setIsLoggingIn(true);
    skipAutoReadRef.current = true;
    try {
      const result = await googleSignIn({
        loginHint: user?.email,
        selectAccount: !user?.email,
      });
      if (result) {
        setUser(result.user);
        setHasLiveToken(true);
        try {
          localStorage.setItem(STORAGE_MANUAL_LOGOUT_KEY, 'false');
        } catch {
          // ignore
        }
        await autoConnectOrCreateSheet(result.accessToken, result.user, false);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'ไม่สามารถเข้าสู่ระบบ Google ได้';
      showNotice('error', msg);
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleGoogleLogout = () => {
    setConfirmDialog({
      isOpen: true,
      title: 'ยืนยันการออกจากระบบ Google (Manual)?',
      description:
        'ระบบจะยกเลิกการเชื่อมต่ออัตโนมัติกับบัญชี Google และหยุดซิงค์จนกว่าคุณจะกดเข้าสู่ระบบใหม่',
      details: [
        user?.email ? `บัญชีปัจจุบัน: ${user.email}` : '',
        connection ? `ไฟล์ที่เชื่อมต่ออยู่: ${connection.spreadsheetTitle}` : '',
      ].filter(Boolean),
      confirmLabel: 'ออกจากระบบ',
      tone: 'danger',
      onConfirm: async () => {
        setConfirmBusy(true);
        await logoutGoogle();
        try {
          localStorage.setItem(STORAGE_MANUAL_LOGOUT_KEY, 'true');
        } catch {
          // ignore
        }
        setUser(null);
        setHasLiveToken(false);
        setSheetsModalOpen(false);
        setConfirmBusy(false);
        setConfirmDialog((prev) => ({ ...prev, isOpen: false }));
        showNotice('info', 'ออกจากระบบ Google แบบ Manual เรียบร้อยแล้ว');
      },
    });
  };

  const handleDisconnectSheet = () => {
    if (!connection) return;
    setConfirmDialog({
      isOpen: true,
      title: 'ยืนยันการตัดการเชื่อมต่อไฟล์ Google Sheets?',
      description: `ต้องการยกเลิกการเชื่อมต่อไฟล์ "${connection.spreadsheetTitle}" เพื่อเลือกหรือสร้างไฟล์ใหม่หรือไม่`,
      confirmLabel: 'ตัดการเชื่อมต่อไฟล์',
      tone: 'danger',
      onConfirm: () => {
        writeSheetByEmail(user?.email, null);
        setConnection(null);
        setConfirmDialog((prev) => ({ ...prev, isOpen: false }));
        showNotice('info', 'ตัดการเชื่อมต่อไฟล์เดิมแล้ว สามารถเลือกหรือสร้างไฟล์ใหม่ได้');
      },
    });
  };

  const handleCreateSpreadsheet = async () => {
    const authCtx = await ensureLiveToken();
    if (!authCtx) return;

    setIsSyncing(true);
    try {
      const info = await createBudgetSpreadsheet(
        authCtx.token,
        `ระบบติดตามแผนการปฏิบัติงานและงบประมาณ พ.ศ. ${selectedYear}`
      );
      setConnection(info);
      writeSheetByEmail(authCtx.authedUser.email, info);
      if (records.length > 0 || ceilings.length > 0) {
        setHasUnsyncedChanges(true);
        showNotice(
          'success',
          `สร้างสเปรดชีต "${info.spreadsheetTitle}" สำเร็จ กด "บันทึกลง Google Sheets" เพื่ออัปโหลดข้อมูลปัจจุบัน`
        );
      } else {
        setHasUnsyncedChanges(false);
        showNotice('success', `สร้างสเปรดชีต "${info.spreadsheetTitle}" ใน Google Sheets สำเร็จ`);
      }
    } catch (err) {
      handleSheetsError(err, 'สร้างสเปรดชีตใหม่ไม่สำเร็จ');
    } finally {
      setIsSyncing(false);
    }
  };

  const handleConnectSpreadsheet = async (inputUrlOrId: string) => {
    const authCtx = await ensureLiveToken();
    if (!authCtx) return;

    const spreadsheetId = extractSpreadsheetId(inputUrlOrId);
    if (!spreadsheetId) {
      showNotice('error', 'รูปแบบ URL หรือ Spreadsheet ID ไม่ถูกต้อง กรุณาตรวจสอบอีกครั้ง');
      return;
    }

    setIsSyncing(true);
    try {
      const info = await inspectSpreadsheet(authCtx.token, spreadsheetId);
      setConnection(info);
      writeSheetByEmail(authCtx.authedUser.email, info);
      await performReadFromSheets(authCtx.token, info.spreadsheetId, false, authCtx.authedUser.email);
      setSheetsModalOpen(false);
    } catch (err) {
      handleSheetsError(err, 'เชื่อมต่อสเปรดชีตไม่สำเร็จ');
    } finally {
      setIsSyncing(false);
    }
  };

  const handlePullFromSheets = async () => {
    const authCtx = await ensureLiveToken();
    if (!authCtx) return;

    if (!connection) {
      await autoConnectOrCreateSheet(authCtx.token, authCtx.authedUser, false);
      return;
    }

    if (hasUnsyncedChanges) {
      setConfirmDialog({
        isOpen: true,
        title: 'ยืนยันการอ่านข้อมูลล่าสุดจาก Google Sheets?',
        description: `การดึงข้อมูลจาก "${connection.spreadsheetTitle}" จะแทนที่ข้อมูลที่แก้ไขค้างไว้ในหน้าจอปัจจุบัน`,
        details: [
          `สเปรดชีต: ${connection.spreadsheetTitle}`,
          'ข้อมูลในหน้าจอที่ยังไม่ได้บันทึกขึ้น Google Sheets จะถูกแทนที่ด้วยข้อมูลบนชีต',
        ],
        confirmLabel: 'อ่านข้อมูลจาก Google Sheets',
        tone: 'primary',
        onConfirm: async () => {
          setConfirmBusy(true);
          await performReadFromSheets(
            authCtx.token,
            connection.spreadsheetId,
            false,
            authCtx.authedUser.email
          );
          setConfirmBusy(false);
          setConfirmDialog((prev) => ({ ...prev, isOpen: false }));
        },
      });
      return;
    }

    await performReadFromSheets(
      authCtx.token,
      connection.spreadsheetId,
      false,
      authCtx.authedUser.email
    );
  };

  const executePushToSheets = useCallback(
    async (
      token: string,
      targetConnection: SheetConnectionInfo,
      nextCeilings: BudgetCeiling[],
      nextRecords: BudgetRecord[],
      nextUnits: DepartmentUnit[],
      accountEmail?: string | null
    ) => {
      setIsSyncing(true);
      try {
        const updatedInfo = await writeAllBudgetData(token, targetConnection.spreadsheetId, {
          ceilings: nextCeilings,
          records: nextRecords,
          units: nextUnits,
        });
        setConnection(updatedInfo);
        writeSheetByEmail(accountEmail ?? user?.email, updatedInfo);
        setHasUnsyncedChanges(false);
        showNotice(
          'success',
          `บันทึกข้อมูลลง Google Sheets "${updatedInfo.spreadsheetTitle}" เรียบร้อยแล้ว`
        );
      } catch (err) {
        handleSheetsError(err, 'บันทึกข้อมูลขึ้น Google Sheets ไม่สำเร็จ');
      } finally {
        setIsSyncing(false);
      }
    },
    [handleSheetsError, showNotice, user?.email]
  );

  const handlePushToSheetsConfirm = async () => {
    const authCtx = await ensureLiveToken();
    if (!authCtx) return;

    let targetConnection = connection || readSheetByEmail(authCtx.authedUser.email);
    if (!targetConnection) {
      targetConnection = await autoConnectOrCreateSheet(authCtx.token, authCtx.authedUser, true);
      if (!targetConnection) return;
    }

    const activeConnection = targetConnection;
    setConfirmDialog({
      isOpen: true,
      title: 'ยืนยันการบันทึกข้อมูลลง Google Sheets?',
      description: `ระบบจะอัปเดตข้อมูลทั้งหมดลงในสเปรดชีต "${activeConnection.spreadsheetTitle}"`,
      details: [
        `แท็บ "แผนงานและเบิกจ่าย": ${records.length} รายการ`,
        `แท็บ "กรอบงบประมาณ": ${ceilings.length} รายการ`,
        `แท็บ "หน่วยงาน": ${units.length} หน่วยงาน`,
      ],
      confirmLabel: 'ยืนยันบันทึกลง Google Sheets',
      tone: 'primary',
      onConfirm: async () => {
        setConfirmBusy(true);
        await executePushToSheets(
          authCtx.token,
          activeConnection,
          ceilings,
          records,
          units,
          authCtx.authedUser.email
        );
        setConfirmBusy(false);
        setConfirmDialog((prev) => ({ ...prev, isOpen: false }));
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

  const handleSaveRecord = (
    payload: Omit<BudgetRecord, 'id' | 'updatedAt' | 'unitName'> & { id?: string }
  ) => {
    const unitObj = units.find((u) => u.id === payload.unitId);
    const unitName = unitObj?.name || 'ไม่ระบุหน่วยงาน';
    const now = new Date().toISOString();

    if (payload.id) {
      setRecords((prev) =>
        prev.map((r) =>
          r.id === payload.id
            ? { ...r, ...payload, id: r.id, unitName, updatedAt: now }
            : r
        )
      );
      showNotice('success', `อัปเดตรายการ "${payload.title}" เรียบร้อย`);
    } else {
      const created: BudgetRecord = {
        ...payload,
        id: generateId('rec'),
        unitName,
        updatedAt: now,
      };
      setRecords((prev) => [created, ...prev]);
      showNotice('success', `บันทึกรายการ "${payload.title}" เรียบร้อย`);
    }

    setHasUnsyncedChanges(true);
    setEditingRecord(null);
  };

  const handleDeleteRecord = (rec: BudgetRecord) => {
    setConfirmDialog({
      isOpen: true,
      title: 'ยืนยันการลบรายการ?',
      description: `ต้องการลบรายการ "${rec.title}" ออกจากทะเบียนหรือไม่`,
      details: [`หน่วยงาน: ${rec.unitName}`, `ประเภท: ${rec.recordType}`],
      confirmLabel: 'ลบรายการ',
      tone: 'danger',
      onConfirm: () => {
        setRecords((prev) => prev.filter((r) => r.id !== rec.id));
        if (editingRecord?.id === rec.id) setEditingRecord(null);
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
        connection ? 'อย่าลืมกด "บันทึกขึ้น Sheets" หากต้องการอัปเดตบน Google Sheets ด้วย' : '',
      ].filter(Boolean),
      confirmLabel: 'ล้างข้อมูลทั้งหมด',
      tone: 'danger',
      onConfirm: () => {
        setRecords((prev) => prev.filter((r) => r.fiscalYear !== selectedYear));
        setEditingRecord(null);
        setHasUnsyncedChanges(true);
        setConfirmDialog((prev) => ({ ...prev, isOpen: false }));
        showNotice('info', `ล้างข้อมูลรายการปี พ.ศ. ${selectedYear} เรียบร้อย`);
      },
    });
  };

  const handleAddUnit = (unitInput: { code: string; name: string; division: string }) => {
    const newUnit: DepartmentUnit = {
      id: generateId('unit'),
      code: unitInput.code,
      name: unitInput.name,
      division: unitInput.division,
    };
    setUnits((prev) => [...prev, newUnit]);
    setHasUnsyncedChanges(true);
    showNotice('success', `เพิ่มหน่วยงาน "${newUnit.name}" เรียบร้อย`);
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

  const handleImportCSVFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    try {
      const text = await file.text();
      const imported = parseOperationalPlanCSV(text, selectedYear, units);
      if (imported.length === 0) {
        showNotice(
          'error',
          'ไม่พบโครงสร้างตารางโครงการที่รองรับในไฟล์ CSV (ต้องมีหัวคอลัมน์ กลุ่มงาน, โครงการ, งบประมาณ)'
        );
        return;
      }

      const importedBudget = imported.reduce((s, r) => s + r.plannedAmount, 0);
      const importedDoneCount = imported.filter((r) => r.isCompleted).length;

      const applyImport = () => {
        setRecords((prev) => [
          ...imported,
          ...prev.filter((r) => r.fiscalYear !== selectedYear),
        ]);
        setEditingRecord(null);
        setHasUnsyncedChanges(true);
        showNotice(
          'success',
          `นำเข้าข้อมูลโครงการจาก "${file.name}" สำเร็จ (${imported.length} รายการ · งบรวม ฿${formatCurrencyTHB(importedBudget, true)})`
        );
      };

      const existingYearCount = records.filter((r) => r.fiscalYear === selectedYear).length;
      if (existingYearCount > 0) {
        setConfirmDialog({
          isOpen: true,
          title: `นำเข้าข้อมูลโครงการจากไฟล์ CSV (${imported.length} รายการ)?`,
          description: `การนำเข้าไฟล์ "${file.name}" จะแทนที่ข้อมูลโครงการเดิมของปีงบประมาณ พ.ศ. ${selectedYear}`,
          details: [
            `จำนวนโครงการ/กิจกรรมย่อยที่อ่านได้: ${imported.length} รายการ`,
            `ดำเนินการเรียบร้อยแล้ว (TRUE): ${importedDoneCount} รายการ`,
            `วงเงินงบประมาณรวมตามแผน: ฿${formatCurrencyTHB(importedBudget, true)}`,
          ],
          confirmLabel: 'ยืนยันนำเข้าข้อมูล',
          tone: 'primary',
          onConfirm: () => {
            applyImport();
            setConfirmDialog((prev) => ({ ...prev, isOpen: false }));
          },
        });
      } else {
        applyImport();
      }
    } catch {
      showNotice('error', 'ไม่สามารถอ่านไฟล์ CSV ได้ กรุณาตรวจสอบรูปแบบไฟล์');
    }
  };

  const selectedFiscalInfo = FISCAL_YEARS.find((f) => f.value === selectedYear);

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 transition-colors dark:bg-slate-950 dark:text-slate-100">
      {/* Top Header Bar matching screenshot */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur-xs dark:border-slate-800 dark:bg-slate-900/95">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-3 px-4 py-2.5 sm:px-6">
          {/* Left: Logo & Title */}
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-slate-200/90 bg-white p-1 shadow-xs sm:h-12 sm:w-12 dark:border-slate-700 dark:bg-slate-800">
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
                FY {selectedYear} Action Plan &amp; Budget Execution Tracking System ({selectedFiscalInfo?.period})
              </p>
            </div>
          </div>

          {/* Right Controls: Google Sheets + Fiscal Year + Dark Toggle */}
          <div className="no-print flex flex-wrap items-center gap-2 shrink-0">
            {!user ? (
              <GoogleSignInButton
                onClick={handleGoogleLogin}
                disabled={isLoggingIn}
                label={isLoggingIn ? 'กำลังเชื่อมต่อ...' : 'เชื่อมต่อ Google Sheets'}
              />
            ) : (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setSheetsModalOpen(true)}
                  className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    hasLiveToken && connection
                      ? 'border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300'
                      : 'border-blue-300 bg-blue-50 text-blue-800 hover:bg-blue-100 dark:border-blue-800 dark:bg-blue-950/50 dark:text-blue-300'
                  }`}
                  title={
                    user.email
                      ? `บัญชี: ${user.email} (เชื่อมต่ออัตโนมัติ · กดออก Manual เท่านั้น)`
                      : undefined
                  }
                >
                  <FileSpreadsheet className="h-3.5 w-3.5 shrink-0" />
                  <span className="max-w-[170px] truncate">
                    {connection
                      ? connection.spreadsheetTitle
                      : user.email || 'จัดการ Google Sheets'}
                  </span>
                  {hasUnsyncedChanges && connection && (
                    <span className="text-amber-700 dark:text-amber-300">*</span>
                  )}
                </button>
                <button
                  type="button"
                  onClick={handleGoogleLogout}
                  className="inline-flex h-[38px] items-center gap-1 rounded-lg border border-rose-200 bg-rose-50/70 px-2.5 text-xs font-medium text-rose-700 transition-colors hover:bg-rose-100 whitespace-nowrap shrink-0 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300 dark:hover:bg-rose-950/70"
                  title="ออกจากระบบ Google (Manual)"
                  aria-label="ออกจากระบบ Google"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">ออกจากระบบ</span>
                </button>
              </div>
            )}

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

            <button
              type="button"
              onClick={() => setIsDark((d) => !d)}
              className="inline-flex h-[38px] w-[38px] items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
              aria-label={isDark ? 'สลับเป็นโหมดสว่าง' : 'สลับเป็นโหมดมืด'}
              title={isDark ? 'โหมดสว่าง' : 'โหมดมืด'}
            >
              {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
          </div>
        </div>
      </header>

      {/* Main Single-Page Dashboard Container */}
      <main className="mx-auto max-w-[1440px] space-y-5 px-4 py-5 sm:px-6">
        {/* Session-Restored Quick Sync Bar (when logged in persistently across page reload) */}
        {user && !hasLiveToken && (
          <div className="no-print flex flex-wrap items-center justify-between gap-3 rounded-xl border border-blue-200 bg-blue-50/80 px-4 py-2.5 text-xs text-blue-900 dark:border-blue-900/60 dark:bg-blue-950/40 dark:text-blue-200">
            <div className="flex items-center gap-2 min-w-0">
              <FileSpreadsheet className="h-4 w-4 shrink-0 text-blue-600 dark:text-blue-300" />
              <span className="leading-relaxed">
                เชื่อมต่อบัญชี <strong>{user.email}</strong>
                {connection ? ` · ชีต "${connection.spreadsheetTitle}"` : ''} ไว้แล้ว (ออกจากระบบแบบ Manual เท่านั้น)
              </span>
            </div>
            <button
              type="button"
              onClick={handlePullFromSheets}
              disabled={isLoggingIn || isSyncing}
              className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${isLoggingIn || isSyncing ? 'animate-spin' : ''}`} />
              {isLoggingIn || isSyncing ? 'กำลังเชื่อมต่อ...' : 'ซิงค์ข้อมูลจาก Google Sheets'}
            </button>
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

        {/* Filter Bar Strip matching screenshot */}
        <section className="no-print rounded-xl border border-slate-200 bg-white px-4 py-3.5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
            <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200">
                <Filter className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                <span>ตัวกรองการติดตามผล (ปีงบประมาณ พ.ศ. {selectedYear}):</span>
              </div>

              <select
                value={selectedPeriod}
                onChange={(e) => setSelectedPeriod(e.target.value as FiscalPeriodFilter)}
                aria-label="เลือกช่วงเวลาไตรมาส"
                className="min-h-[38px] rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium text-slate-800 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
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
                className="min-h-[38px] rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium text-slate-800 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              >
                <option value="ALL">ทุกหน่วยงาน / สังกัด</option>
                {units.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <input
                ref={csvInputRef}
                type="file"
                accept=".csv,text/csv"
                onChange={handleImportCSVFile}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => csvInputRef.current?.click()}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-blue-300 bg-blue-50/70 px-3.5 py-1.5 text-xs font-medium text-blue-700 transition-colors hover:bg-blue-100 whitespace-nowrap shrink-0 dark:border-blue-800 dark:bg-blue-950/40 dark:text-blue-300"
              >
                <Upload className="h-3.5 w-3.5" />
                นำเข้า CSV แผนงาน
              </button>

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
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50/70 px-3.5 py-1.5 text-xs font-medium text-emerald-700 transition-colors hover:bg-emerald-100 disabled:opacity-50 whitespace-nowrap shrink-0 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300"
              >
                <Download className="h-3.5 w-3.5" />
                ส่งออก CSV
              </button>

              {user && (
                <>
                  <button
                    type="button"
                    onClick={handlePullFromSheets}
                    disabled={isSyncing || isLoggingIn}
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap shrink-0 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
                    อ่านจาก Google Sheets
                  </button>
                  <button
                    type="button"
                    onClick={handlePushToSheetsConfirm}
                    disabled={isSyncing || isLoggingIn}
                    className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-medium transition-colors disabled:opacity-50 whitespace-nowrap shrink-0 ${
                      hasUnsyncedChanges
                        ? 'bg-blue-600 text-white hover:bg-blue-700'
                        : 'border border-slate-300 bg-white text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                    }`}
                  >
                    <UploadCloud className="h-3.5 w-3.5" />
                    {hasUnsyncedChanges ? 'บันทึกลง Google Sheets*' : 'บันทึกลง Google Sheets'}
                  </button>
                </>
              )}

              <button
                type="button"
                onClick={() => {
                  document.getElementById('executive-report')?.scrollIntoView({ behavior: 'smooth' });
                }}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50/80 px-3 py-1.5 text-xs font-medium text-indigo-700 transition-colors hover:bg-indigo-100 whitespace-nowrap shrink-0 dark:border-indigo-900 dark:bg-indigo-950/40 dark:text-indigo-300 dark:hover:bg-indigo-950/70"
              >
                <ClipboardList className="h-3.5 w-3.5" />
                รายงานผู้บริหาร
              </button>

              <button
                type="button"
                onClick={() => setSheetsModalOpen(true)}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100 whitespace-nowrap shrink-0 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
              >
                <Settings2 className="h-3.5 w-3.5" />
                จัดการ Sheets / ข้อมูลเริ่มต้น
              </button>
            </div>
          </div>
        </section>

        {/* 3-Column Gradient KPI Cards Row matching screenshot */}
        <section
          aria-label="สรุปวงเงินงบประมาณ"
          className="grid grid-cols-1 gap-4 md:grid-cols-3"
        >
          {/* Card 1: Blue-Indigo */}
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

          {/* Card 2: Rose-Pink */}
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

          {/* Card 3: Emerald-Teal */}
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

        {/* Budget Ceiling Input & Progress Bar Card matching screenshot */}
        <section className="no-print rounded-xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-center">
            {/* Left Side: Input Form */}
            <form onSubmit={handleSaveCeiling} className="space-y-3 lg:col-span-5">
              <div className="flex items-center gap-2.5">
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600 dark:bg-indigo-950/60 dark:text-indigo-400">
                  <Coins className="h-4 w-4" />
                </div>
                <h2 className="text-sm font-semibold text-slate-900 sm:text-base dark:text-white">
                  กำหนดกรอบงบประมาณ พ.ศ. {selectedYear}
                </h2>
              </div>
              <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                ระบุวงเงินงบประมาณเบื้องต้นประจำปีงบประมาณ พ.ศ. {selectedYear} เพื่อติดตามผลการเบิกจ่าย
              </p>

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
                    placeholder="ระบุงบประมาณ (เช่น 1000000)"
                    className="min-h-[42px] w-full rounded-lg border border-slate-300 bg-white pl-8 pr-3 font-mono-num text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:placeholder:text-slate-400"
                  />
                </div>
                <button
                  type="submit"
                  className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-indigo-700 whitespace-nowrap shrink-0 sm:text-sm"
                >
                  <Save className="h-4 w-4" />
                  บันทึกกรอบ
                </button>
              </div>
            </form>

            {/* Right Side: Total vs Disbursed & Progress Bar */}
            <div className="space-y-3 border-t border-slate-100 pt-4 lg:col-span-7 lg:border-t-0 lg:border-l lg:pt-0 lg:pl-6 dark:border-slate-800">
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

              <div className="h-3 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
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

              <div className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs dark:border-slate-800 dark:bg-slate-950">
                <div className="flex items-center gap-2 text-slate-700 dark:text-slate-200">
                  <Info className="h-4 w-4 shrink-0 text-slate-500 dark:text-slate-300" />
                  <span>
                    {summary.totalBudget <= 0
                      ? `ยังไม่ได้กำหนดกรอบงบประมาณปี พ.ศ. ${selectedYear} กรุณาระบุวงเงินด้านซ้ายเพื่อเริ่มติดตามผล`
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

        {/* 3-Column Middle Workspace: Inline Form (Left) + 2 Charts (Middle & Right) */}
        <div className="no-print grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-stretch">
          <div className="lg:col-span-4 flex flex-col">
            <InlineRecordForm
              fiscalYear={selectedYear}
              selectedUnitId={selectedUnitId}
              units={units}
              editingRecord={editingRecord}
              existingCount={records.length}
              onCancelEdit={() => setEditingRecord(null)}
              onSaveRecord={handleSaveRecord}
              onAddUnit={handleAddUnit}
            />
          </div>

          <BudgetCharts
            totalBudget={summary.totalBudget}
            totalDisbursed={summary.totalDisbursed}
            records={filteredRecords}
            fiscalYear={selectedYear}
          />
        </div>

        {/* Dedicated Executive Reporting Dashboard Section */}
        <ExecutiveReport
          fiscalYear={selectedYear}
          periodLabel={selectedPeriodLabel}
          selectedUnitId={selectedUnitId}
          units={units}
          yearRecords={yearRecordsForExecutive}
          yearCeilings={yearCeilingsAllUnits}
          onSelectUnit={(unitId) => setSelectedUnitId(unitId)}
        />

        {/* Bottom Full-Width Table */}
        <div className="no-print">
          <RecordsLedger
            records={filteredRecords}
            fiscalYear={selectedYear}
            onEdit={(rec) => {
              setEditingRecord(rec);
              window.scrollTo({ top: 320, behavior: 'smooth' });
            }}
            onDelete={handleDeleteRecord}
            onToggleCompleted={handleToggleRecordCompleted}
            onClearAll={handleClearAllRecords}
          />
        </div>
      </main>

      {/* Google Sheets Management Modal */}
      <SheetsModal
        isOpen={sheetsModalOpen}
        user={user}
        hasLiveToken={hasLiveToken}
        isLoggingIn={isLoggingIn}
        isSyncing={isSyncing}
        connection={connection}
        hasUnsyncedChanges={hasUnsyncedChanges}
        onClose={() => setSheetsModalOpen(false)}
        onLogin={handleGoogleLogin}
        onLogout={handleGoogleLogout}
        onCreateSpreadsheet={handleCreateSpreadsheet}
        onConnectSpreadsheet={handleConnectSpreadsheet}
        onPullFromSheets={handlePullFromSheets}
        onPushToSheets={handlePushToSheetsConfirm}
        onDisconnectSheet={handleDisconnectSheet}
        onLoadStarterTemplate={handleLoadStarterTemplate}
      />

      {/* Explicit Confirmation Dialog for Mutations / Google Sheets Writes */}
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
