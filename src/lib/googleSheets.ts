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
  parseGenericBudgetMatrix,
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

function formatFirebaseAuthError(err: unknown): string {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code || '')
      : '';

  if (code === 'auth/popup-closed-by-user') {
    return 'ปิดหน้าต่างเข้าสู่ระบบ Google ก่อนดำเนินการเสร็จสิ้น';
  }
  if (code === 'auth/popup-blocked') {
    return 'เบราว์เซอร์บล็อกหน้าต่างป๊อปอัป กรุณาอนุญาตป๊อปอัปหรือใช้การแชร์ลิงก์ Google Sheet แทน';
  }
  if (code === 'auth/unauthorized-domain') {
    return 'โดเมนนี้ยังไม่ได้รับอนุญาตใน Google Sign-In แนะนำให้ตั้งค่า Google Sheet เป็น "ทุกคนที่มีลิงก์ดูได้" แล้วเชื่อมต่อผ่าน Sheet ID โดยตรง';
  }
  if (code === 'auth/operation-not-allowed') {
    return 'ระบบยังไม่ได้เปิดใช้งาน Google Sign-In แนะนำให้ตั้งค่า Google Sheet เป็น "ทุกคนที่มีลิงก์ดูได้" แล้วเชื่อมต่อผ่าน Sheet ID โดยตรง';
  }
  return err instanceof Error ? err.message : 'ไม่สามารถเข้าสู่ระบบด้วยบัญชี Google ได้';
}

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
  } catch (err) {
    throw new Error(formatFirebaseAuthError(err));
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
  const trimmed = (rawInput || '').trim().replace(/^["']|["']$/g, '');
  if (!trimmed) {
    throw new Error('กรุณากรอก Google Sheet ID หรือ URL ของ Google Sheets');
  }

  const gidMatch = trimmed.match(/[?&#]gid=(\d+)/);
  const gid = gidMatch?.[1];

  // Published-to-web URL: https://docs.google.com/spreadsheets/d/e/2PACX-.../pubhtml
  const pubUrlMatch = trimmed.match(/\/spreadsheets\/d\/e\/([a-zA-Z0-9_-]+)/);
  if (pubUrlMatch && pubUrlMatch[1]) {
    return {
      sheetId: `e/${pubUrlMatch[1]}`,
      gid,
    };
  }

  // Standard Google Sheets URL: https://docs.google.com/spreadsheets/d/<ID>/edit...
  const urlMatch = trimmed.match(/\/spreadsheets\/d\/([a-zA-Z0-9_-]+)/);
  if (urlMatch && urlMatch[1] && urlMatch[1] !== 'e') {
    return {
      sheetId: urlMatch[1],
      gid,
    };
  }

  // Raw published ID (2PACX-...)
  if (/^2PACX-[a-zA-Z0-9_-]{10,150}$/.test(trimmed)) {
    return {
      sheetId: `e/${trimmed}`,
      gid,
    };
  }

  // Raw Google Sheet ID
  if (/^(?:e\/)?[a-zA-Z0-9_-]{10,160}$/.test(trimmed)) {
    return { sheetId: trimmed };
  }

  throw new Error(
    'รูปแบบ Google Sheet ID ไม่ถูกต้อง กรุณากรอกรหัส Sheet ID (หลัง /d/) หรือวางลิงก์ Google Sheets เต็มรูปแบบ'
  );
}

function computeClientHash(text: string): string {
  let fnv = 2166136261;
  let djb2 = 5381;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    fnv ^= code;
    fnv = Math.imul(fnv, 16777619);
    djb2 = ((djb2 << 5) + djb2) ^ code;
  }
  return `${(fnv >>> 0).toString(16)}-${(djb2 >>> 0).toString(16)}-${text.length}`;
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

async function fetchDirectFromBrowserFallback(
  connection: Pick<GoogleSheetConnectionInfo, 'sheetId' | 'sheetName' | 'gid'>
): Promise<ServerSheetFetchResponse> {
  const sheetId = connection.sheetId.trim();
  const ts = Date.now();

  if (cachedAccessToken && !sheetId.startsWith('e/')) {
    const metaRes = await fetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(sheetId)}?fields=properties.title,sheets(properties(sheetId,title,index))`,
      {
        headers: { Authorization: `Bearer ${cachedAccessToken}` },
      }
    );
    if (metaRes.ok) {
      const meta = (await metaRes.json()) as {
        properties?: { title?: string };
        sheets?: Array<{ properties?: { sheetId?: number; title?: string } }>;
      };
      const availableSheets = (meta.sheets || [])
        .map((s) => ({
          sheetId: Number(s.properties?.sheetId ?? 0),
          title: String(s.properties?.title || '').trim(),
        }))
        .filter((s) => Boolean(s.title));

      let targetTitle = availableSheets[0]?.title || 'Sheet1';
      if (connection.sheetName?.trim()) {
        const found = availableSheets.find(
          (s) => s.title.toLowerCase() === connection.sheetName!.trim().toLowerCase()
        );
        if (found) targetTitle = found.title;
      } else if (connection.gid?.trim()) {
        const found = availableSheets.find((s) => String(s.sheetId) === connection.gid!.trim());
        if (found) targetTitle = found.title;
      }

      const range = `'${targetTitle.replace(/'/g, "''")}'`;
      const valRes = await fetch(
        `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(sheetId)}/values/${encodeURIComponent(range)}?valueRenderOption=FORMATTED_VALUE`,
        {
          headers: { Authorization: `Bearer ${cachedAccessToken}` },
        }
      );
      if (valRes.ok) {
        const valJson = (await valRes.json()) as { values?: unknown[][] };
        const values = Array.isArray(valJson.values)
          ? valJson.values.map((row) =>
              Array.isArray(row) ? row.map((c) => (c == null ? '' : String(c))) : []
            )
          : [];
        return {
          source: 'api',
          sheetId,
          spreadsheetTitle: meta.properties?.title || 'Google Spreadsheet',
          sheetName: targetTitle,
          availableSheets,
          values,
          hash: computeClientHash(JSON.stringify(values)),
          fetchedAt: new Date().toISOString(),
        };
      }
    }
  }

  // Public gviz CORS endpoint fallback
  let directUrl = '';
  if (sheetId.startsWith('e/')) {
    directUrl = `https://docs.google.com/spreadsheets/d/${sheetId}/pub?output=csv${connection.gid ? `&gid=${encodeURIComponent(connection.gid)}&single=true` : ''}&_t=${ts}`;
  } else {
    const params = new URLSearchParams({ tqx: 'out:csv', _t: String(ts) });
    if (connection.sheetName?.trim()) {
      params.set('sheet', connection.sheetName.trim());
    } else if (connection.gid?.trim()) {
      params.set('gid', connection.gid.trim());
    }
    directUrl = `https://docs.google.com/spreadsheets/d/${encodeURIComponent(sheetId)}/gviz/tq?${params.toString()}`;
  }

  const res = await fetch(directUrl, { cache: 'no-store' });
  const text = await res.text();
  const sample = text.slice(0, 500).trim().toLowerCase();
  if (!res.ok || !text.trim() || sample.startsWith('<!doctype html') || sample.startsWith('<html')) {
    throw new Error(
      'ไม่สามารถเข้าถึง Google Sheet นี้ได้ กรุณาตั้งค่าแชร์ไฟล์เป็น "ทุกคนที่มีลิงก์" (ผู้มีสิทธิ์อ่าน) แล้วลองใหม่อีกครั้ง'
    );
  }

  return {
    source: 'public-csv',
    sheetId,
    sheetName: connection.sheetName,
    csvText: text,
    hash: computeClientHash(text),
    fetchedAt: new Date().toISOString(),
  };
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

  let payload: Partial<ServerSheetFetchResponse> | null = null;
  let serverErrorMessage = '';

  try {
    const res = await fetch(`/api/sheets/fetch?${params.toString()}`, {
      method: 'GET',
      cache: 'no-store',
      headers,
    });
    const contentType = res.headers.get('content-type') || '';
    if (contentType.includes('application/json')) {
      const json = (await res.json()) as Partial<ServerSheetFetchResponse>;
      if (res.ok) {
        payload = json;
      } else {
        if (res.status === 401 && cachedAccessToken) {
          cachedAccessToken = null;
        }
        serverErrorMessage = json.error || `เกิดข้อผิดพลาด (${res.status})`;
      }
    }
  } catch {
    // Fall back to direct browser fetch below
  }

  if (!payload) {
    try {
      payload = await fetchDirectFromBrowserFallback(connection);
    } catch (fallbackErr) {
      throw new Error(
        serverErrorMessage ||
          (fallbackErr instanceof Error
            ? fallbackErr.message
            : 'ไม่สามารถดึงข้อมูลจาก Google Sheet ID นี้ได้')
      );
    }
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

  if (records.length === 0) {
    records = parseGenericBudgetMatrix(matrix, detectedYear, units);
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
