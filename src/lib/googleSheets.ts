import { getApp, getApps, initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  User,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';
import {
  BudgetCeiling,
  BudgetRecord,
  DEFAULT_UNITS,
  DepartmentUnit,
  FiscalYear,
  GoogleSheetConnectionInfo,
  resolveTrackingDetails,
} from '../types/budget';
import {
  parseCsvMatrix,
  parseOperationalPlanMatrix,
  parseProjectApprovalStatusMatrix,
  toArabicDigits,
} from '../utils/csvImporter';

export const GOOGLE_SHEETS_SCOPES = [
  'https://www.googleapis.com/auth/spreadsheets.readonly',
] as const;

const firebaseApp = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
const auth = getAuth(firebaseApp);

const provider = new GoogleAuthProvider();
for (const scope of GOOGLE_SHEETS_SCOPES) {
  provider.addScope(scope);
}

// Strict in-memory token caching (never persisted to localStorage/sessionStorage)
let isSigningIn = false;
let cachedAccessToken: string | null = null;

export function initGoogleAuth(
  onAuthChange?: (user: User | null, hasToken: boolean) => void
) {
  return onAuthStateChanged(auth, (user) => {
    if (!user && !isSigningIn) {
      cachedAccessToken = null;
    }
    if (onAuthChange) {
      onAuthChange(user, Boolean(user && cachedAccessToken));
    }
  });
}

export async function signInWithGoogleForSheets(): Promise<{
  user: User;
  accessToken: string;
}> {
  isSigningIn = true;
  try {
    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error('ไม่สามารถรับสิทธิ์การเข้าถึง Google Sheets จากบัญชี Google ได้');
    }
    cachedAccessToken = credential.accessToken;
    return { user: result.user, accessToken: cachedAccessToken };
  } finally {
    isSigningIn = false;
  }
}

export async function signOutGoogleForSheets(): Promise<void> {
  cachedAccessToken = null;
  await auth.signOut();
}

export function getInMemoryGoogleToken(): string | null {
  return cachedAccessToken;
}

export function getCurrentGoogleUser(): User | null {
  return auth.currentUser;
}

export function parseGoogleSheetInput(rawInput: string): {
  sheetId: string;
  gid?: string;
} {
  const trimmed = (rawInput || '').trim();
  if (!trimmed) {
    throw new Error('กรุณากรอก Google Sheet ID หรือ URL ของ Google Sheets');
  }

  // Match full Google Sheets URL: https://docs.google.com/spreadsheets/d/<ID>/edit...
  const urlMatch = trimmed.match(/\/spreadsheets\/d\/([a-zA-Z0-9_-]+)/);
  if (urlMatch && urlMatch[1]) {
    const gidMatch = trimmed.match(/[?&#]gid=(\d+)/);
    return {
      sheetId: urlMatch[1],
      gid: gidMatch?.[1],
    };
  }

  // Direct Sheet ID
  if (/^[a-zA-Z0-9_-]{10,140}$/.test(trimmed)) {
    return { sheetId: trimmed };
  }

  throw new Error(
    'รูปแบบ Google Sheet ID ไม่ถูกต้อง กรุณากรอกเฉพาะรหัส Sheet ID หรือวางลิงก์ Google Sheets เต็มรูปแบบ'
  );
}

function detectFiscalYearFromMatrix(matrix: string[][], fallback: FiscalYear): FiscalYear {
  const topLines = matrix
    .slice(0, 5)
    .map((row) => row.join(' '))
    .join(' ');
  const normalized = toArabicDigits(topLines);
  const match = normalized.match(/พ\.ศ\.?\s*(2568|2569|2570|2571)/);
  if (match && match[1]) {
    return match[1] as FiscalYear;
  }
  return fallback;
}

export interface GoogleSheetSnapshot {
  fiscalYear: FiscalYear;
  records: BudgetRecord[];
  ceilings: BudgetCeiling[];
  hash: string;
  fetchedAt: string;
  dataAsOf?: string;
  spreadsheetTitle?: string;
  sheetName?: string;
  availableSheets?: Array<{ sheetId: number; title: string }>;
  connectedMode: 'public-csv' | 'api';
}

interface ServerSheetFetchResponse {
  source: 'public-csv' | 'api';
  sheetId: string;
  spreadsheetTitle?: string;
  sheetName?: string;
  availableSheets?: Array<{ sheetId: number; title: string }>;
  values?: string[][];
  csvText?: string;
  hash: string;
  fetchedAt: string;
  error?: string;
}

export async function fetchGoogleSheetSnapshot(
  connection: Pick<GoogleSheetConnectionInfo, 'sheetId' | 'sheetName' | 'gid'>,
  units: DepartmentUnit[] = DEFAULT_UNITS,
  fiscalYearHint: FiscalYear = '2570'
): Promise<GoogleSheetSnapshot> {
  const params = new URLSearchParams({
    sheetId: connection.sheetId.trim(),
    _t: String(Date.now()),
  });
  if (connection.sheetName && connection.sheetName.trim()) {
    params.set('sheetName', connection.sheetName.trim());
  }
  if (connection.gid && connection.gid.trim()) {
    params.set('gid', connection.gid.trim());
  }

  const headers: Record<string, string> = {
    'Cache-Control': 'no-cache, no-store, must-revalidate',
    Pragma: 'no-cache',
  };
  if (cachedAccessToken) {
    headers.Authorization = `Bearer ${cachedAccessToken}`;
  }

  const res = await fetch(`/api/sheets/fetch?${params.toString()}`, {
    method: 'GET',
    cache: 'no-store',
    headers,
  });

  const payload = (await res.json().catch(() => ({}))) as Partial<ServerSheetFetchResponse>;
  if (!res.ok) {
    if (res.status === 401 && cachedAccessToken) {
      cachedAccessToken = null;
    }
    throw new Error(
      payload.error || `ไม่สามารถดึงข้อมูลจาก Google Sheet ID นี้ได้ (${res.status})`
    );
  }

  const matrix: string[][] =
    payload.source === 'api' && Array.isArray(payload.values)
      ? payload.values
      : parseCsvMatrix(String(payload.csvText || ''));

  const detectedYear = detectFiscalYearFromMatrix(matrix, fiscalYearHint);

  let records = parseProjectApprovalStatusMatrix(matrix, detectedYear, units);
  if (records.length === 0) {
    let fallbackDataAsOf = '';
    for (let r = matrix.length - 1; r >= 0; r--) {
      const joined = matrix[r].map((c) => (c || '').trim()).filter(Boolean).join(' ');
      if (joined.includes('ข้อมูล ณ วันที่') || joined.startsWith('ณ วันที่')) {
        fallbackDataAsOf = joined;
        break;
      }
    }
    records = parseOperationalPlanMatrix(matrix, detectedYear, units).map((r) => {
      const resolved = resolveTrackingDetails(r);
      return {
        ...r,
        dataAsOf: r.dataAsOf || fallbackDataAsOf || undefined,
        trackingStage: r.trackingStage ?? resolved.stage,
        progressPct: r.progressPct ?? resolved.progressPct,
        riskLevel: r.riskLevel ?? resolved.riskLevel,
      };
    });
  }

  const now = payload.fetchedAt || new Date().toISOString();
  const ceilings: BudgetCeiling[] = [
    {
      id: `ceil-gsheet-${detectedYear}`,
      fiscalYear: detectedYear,
      unitId: 'ALL',
      unitName: 'กรอบงบประมาณตั้งต้นรวม',
      category: 'กรอบงบประมาณตั้งต้น',
      allocatedAmount: 0,
      note: `เชื่อมต่อจาก Google Sheet ID: ${connection.sheetId}${payload.sheetName ? ` (${payload.sheetName})` : ''}`,
      updatedAt: now,
    },
  ];

  const dataAsOf = records.find((r) => r.dataAsOf)?.dataAsOf;

  return {
    fiscalYear: detectedYear,
    records,
    ceilings,
    hash: `gs:${connection.sheetId}:${payload.sheetName || connection.gid || ''}:${payload.hash || ''}`,
    fetchedAt: now,
    dataAsOf,
    spreadsheetTitle: payload.spreadsheetTitle,
    sheetName: payload.sheetName || connection.sheetName,
    availableSheets: payload.availableSheets,
    connectedMode: payload.source === 'api' ? 'api' : 'public-csv',
  };
}
