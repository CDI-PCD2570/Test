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

export function readGoogleSheetConnectionFromUrl(): GoogleSheetConnectionInfo | null {
  if (typeof window === 'undefined') return null;
  try {
    const params = new URLSearchParams(window.location.search);
    const rawId = params.get('sheetId') || params.get('sheet') || '';
    if (!rawId.trim()) return null;
    const parsed = parseGoogleSheetInput(rawId);
    const sheetName = (params.get('sheetName') || params.get('tab') || '').trim() || undefined;
    const gidParam = (params.get('gid') || '').trim();
    const gid = /^\d+$/.test(gidParam) ? gidParam : parsed.gid;
    const syncRaw = Number(params.get('sync'));
    const autoSyncSeconds = [0, 3, 5, 10, 30, 60].includes(syncRaw) ? syncRaw : 5;
    return {
      sheetId: parsed.sheetId,
      sheetName,
      gid,
      autoSyncSeconds,
    };
  } catch {
    return null;
  }
}

export function buildGoogleSheetShareUrl(
  connection: Pick<GoogleSheetConnectionInfo, 'sheetId' | 'sheetName' | 'gid' | 'autoSyncSeconds'>
): string {
  if (typeof window === 'undefined') return '';
  const url = new URL(window.location.href);
  url.search = '';
  url.hash = '';
  url.searchParams.set('sheetId', connection.sheetId.trim());
  if (connection.sheetName && connection.sheetName.trim()) {
    url.searchParams.set('sheetName', connection.sheetName.trim());
  }
  if (connection.gid && connection.gid.trim()) {
    url.searchParams.set('gid', connection.gid.trim());
  }
  if (connection.autoSyncSeconds !== 5) {
    url.searchParams.set('sync', String(connection.autoSyncSeconds));
  }
  return url.toString();
}

export function syncGoogleSheetUrlQuery(
  connection: Pick<
    GoogleSheetConnectionInfo,
    'sheetId' | 'sheetName' | 'gid' | 'autoSyncSeconds'
  > | null
): void {
  if (typeof window === 'undefined') return;
  try {
    const nextUrl = connection
      ? buildGoogleSheetShareUrl(connection)
      : `${window.location.origin}${window.location.pathname}`;
    if (window.location.href !== nextUrl) {
      window.history.replaceState(null, '', nextUrl);
    }
  } catch {
    // Ignore history API restrictions
  }
}

export async function loadServerSavedSheetConnection(): Promise<GoogleSheetConnectionInfo | null> {
  try {
    const res = await fetch(`/api/sheets/connection?_t=${Date.now()}`, {
      cache: 'no-store',
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { connection?: GoogleSheetConnectionInfo | null };
    if (!data?.connection?.sheetId) return null;
    return data.connection;
  } catch {
    return null;
  }
}

export async function saveServerSheetConnection(
  connection: Pick<
    GoogleSheetConnectionInfo,
    'sheetId' | 'sheetName' | 'gid' | 'spreadsheetTitle' | 'autoSyncSeconds'
  >
): Promise<void> {
  try {
    await fetch('/api/sheets/connection', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sheetId: connection.sheetId,
        sheetName: connection.sheetName,
        gid: connection.gid,
        spreadsheetTitle: connection.spreadsheetTitle,
        autoSyncSeconds: connection.autoSyncSeconds,
      }),
    });
  } catch {
    // Ignore network errors; localStorage + URL query still preserve connection
  }
}

export async function clearServerSheetConnection(): Promise<void> {
  try {
    await fetch('/api/sheets/connection', { method: 'DELETE' });
  } catch {
    // Ignore
  }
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
