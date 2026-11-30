import crypto from 'crypto';
import fs from 'fs/promises';
import express from 'express';
import type { Request, Response } from 'express';
import path from 'path';
import { createServer as createViteServer } from 'vite';

const PORT = Number(process.env.PORT || 3000);
const SHEET_ID_PATTERN = /^(?:e\/)?[a-zA-Z0-9_-]{10,160}$/;
const CONNECTION_STORE_PATH = path.resolve(process.cwd(), '.sheet-connection.json');

interface SavedSheetConnection {
  sheetId: string;
  sheetName?: string;
  gid?: string;
  spreadsheetTitle?: string;
  autoSyncSeconds: number;
  updatedAt: string;
}

let inMemoryConnection: SavedSheetConnection | null = null;
let connectionLoadedFromDisk = false;

function sanitizeSavedConnection(raw: unknown): SavedSheetConnection | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const sheetId = typeof obj.sheetId === 'string' ? obj.sheetId.trim() : '';
  if (!SHEET_ID_PATTERN.test(sheetId)) return null;

  const sheetName =
    typeof obj.sheetName === 'string' && obj.sheetName.trim()
      ? obj.sheetName.trim().slice(0, 120)
      : undefined;
  const gid =
    typeof obj.gid === 'string' && /^\d+$/.test(obj.gid.trim()) ? obj.gid.trim() : undefined;
  const spreadsheetTitle =
    typeof obj.spreadsheetTitle === 'string' && obj.spreadsheetTitle.trim()
      ? obj.spreadsheetTitle.trim().slice(0, 200)
      : undefined;
  const rawSync = Number(obj.autoSyncSeconds);
  const autoSyncSeconds = [0, 3, 5, 10, 30, 60].includes(rawSync) ? rawSync : 5;

  return {
    sheetId,
    sheetName,
    gid,
    spreadsheetTitle,
    autoSyncSeconds,
    updatedAt:
      typeof obj.updatedAt === 'string' && obj.updatedAt
        ? obj.updatedAt
        : new Date().toISOString(),
  };
}

const REVOKED_LEGACY_SHEET_ID = '1lsNw3XNzA1WW22NGGNJm6g6Uoyl-ahCeXyzVlGR_MDw';
const REVOKED_LEGACY_CUTOFF_MS = Date.parse('2026-11-30T03:55:00.000Z');

function isRevokedLegacyConnection(conn: SavedSheetConnection): boolean {
  if (conn.sheetId !== REVOKED_LEGACY_SHEET_ID) return false;
  const ts = Date.parse(conn.updatedAt);
  return !Number.isFinite(ts) || ts <= REVOKED_LEGACY_CUTOFF_MS;
}

async function readSavedConnection(): Promise<SavedSheetConnection | null> {
  if (inMemoryConnection) return inMemoryConnection;
  if (!connectionLoadedFromDisk) {
    connectionLoadedFromDisk = true;
    try {
      const content = await fs.readFile(CONNECTION_STORE_PATH, 'utf8');
      const parsed = sanitizeSavedConnection(JSON.parse(content));
      if (parsed && !isRevokedLegacyConnection(parsed)) {
        inMemoryConnection = parsed;
        return parsed;
      }
      if (parsed && isRevokedLegacyConnection(parsed)) {
        await fs.unlink(CONNECTION_STORE_PATH).catch(() => {});
      }
    } catch {
      // No saved file yet
    }
    if (process.env.GOOGLE_SHEET_ID) {
      const fromEnv = sanitizeSavedConnection({
        sheetId: process.env.GOOGLE_SHEET_ID,
        sheetName: process.env.GOOGLE_SHEET_NAME,
        gid: process.env.GOOGLE_SHEET_GID,
        autoSyncSeconds: 5,
      });
      if (fromEnv && !isRevokedLegacyConnection(fromEnv)) {
        inMemoryConnection = fromEnv;
        return fromEnv;
      }
    }
  }
  return inMemoryConnection;
}

async function writeSavedConnection(conn: SavedSheetConnection | null): Promise<void> {
  inMemoryConnection = conn;
  connectionLoadedFromDisk = true;
  try {
    if (conn) {
      await fs.writeFile(CONNECTION_STORE_PATH, JSON.stringify(conn, null, 2), 'utf8');
    } else {
      await fs.unlink(CONNECTION_STORE_PATH);
    }
  } catch {
    // Ignore read-only filesystem errors; inMemoryConnection still serves live traffic
  }
}

function setNoCacheHeaders(res: Response) {
  res.setHeader(
    'Cache-Control',
    'no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0'
  );
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
  res.setHeader('Surrogate-Control', 'no-store');
}

function sha256(content: string): string {
  return crypto.createHash('sha256').update(content, 'utf8').digest('hex');
}

function isHtmlAuthWall(text: string, contentType: string, finalUrl: string, status: number): boolean {
  if (status === 404) return false;
  const ct = contentType.toLowerCase();
  const sample = text.slice(0, 800).trim().toLowerCase();
  const urlLower = finalUrl.toLowerCase();
  return (
    urlLower.includes('accounts.google.com') ||
    sample.includes('accounts.google.com/servicelogin') ||
    ct.includes('text/html') ||
    sample.startsWith('<!doctype html') ||
    sample.startsWith('<html')
  );
}

async function fetchPublicGoogleSheetCsv(
  sheetId: string,
  sheetName?: string,
  gid?: string
): Promise<{ csvText: string }> {
  const ts = Date.now();
  const urls: string[] = [];

  if (sheetId.startsWith('e/')) {
    const pubPath = `https://docs.google.com/spreadsheets/d/${sheetId}/pub?output=csv`;
    if (gid && gid.trim()) {
      urls.push(`${pubPath}&gid=${encodeURIComponent(gid.trim())}&single=true&_t=${ts}`);
    }
    urls.push(`${pubPath}&_t=${ts}`);
  } else {
    const encodedId = encodeURIComponent(sheetId);
    if (sheetName && sheetName.trim()) {
      urls.push(
        `https://docs.google.com/spreadsheets/d/${encodedId}/gviz/tq?tqx=out:csv&sheet=${encodeURIComponent(sheetName.trim())}&_t=${ts}`
      );
    }
    if (gid && gid.trim()) {
      urls.push(
        `https://docs.google.com/spreadsheets/d/${encodedId}/gviz/tq?tqx=out:csv&gid=${encodeURIComponent(gid.trim())}&_t=${ts}`
      );
      urls.push(
        `https://docs.google.com/spreadsheets/d/${encodedId}/export?format=csv&gid=${encodeURIComponent(gid.trim())}&_t=${ts}`
      );
    }
    urls.push(
      `https://docs.google.com/spreadsheets/d/${encodedId}/gviz/tq?tqx=out:csv&_t=${ts}`
    );
    urls.push(
      `https://docs.google.com/spreadsheets/d/${encodedId}/export?format=csv&_t=${ts}`
    );
  }

  let sawAuthWall = false;
  let lastErrorStatus = 0;

  for (const url of urls) {
    try {
      const upstream = await fetch(url, {
        method: 'GET',
        redirect: 'follow',
        headers: {
          Accept: 'text/csv,text/plain,*/*',
          'User-Agent':
            'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36',
          'Cache-Control': 'no-cache, no-store, must-revalidate',
          Pragma: 'no-cache',
        },
      });
      const text = await upstream.text();
      const ct = upstream.headers.get('content-type') || '';

      if (isHtmlAuthWall(text, ct, upstream.url || url, upstream.status)) {
        sawAuthWall = true;
        continue;
      }

      if (upstream.ok && text.trim().length > 0) {
        return { csvText: text };
      }

      lastErrorStatus = upstream.status;
    } catch {
      // Try next fallback URL
    }
  }

  if (sawAuthWall) {
    throw Object.assign(
      new Error(
        'ไม่สามารถเข้าถึง Google Sheet นี้ได้ กรุณาตั้งค่าแชร์ไฟล์เป็น "ทุกคนที่มีลิงก์" (ผู้มีสิทธิ์อ่าน) แล้วลองเชื่อมต่ออีกครั้ง'
      ),
      { statusCode: 401 }
    );
  }

  throw Object.assign(
    new Error(
      `ไม่พบข้อมูลจาก Google Sheet ID นี้ หรือชีตยังไม่ได้เปิดแชร์แบบ "ทุกคนที่มีลิงก์ดูได้"${lastErrorStatus ? ` (${lastErrorStatus})` : ''}`
    ),
    { statusCode: lastErrorStatus === 404 ? 404 : 502 }
  );
}

async function fetchAuthenticatedGoogleSheet(
  sheetId: string,
  authHeader: string,
  sheetName?: string,
  gid?: string
): Promise<{
  spreadsheetTitle: string;
  sheetName: string;
  availableSheets: Array<{ sheetId: number; title: string }>;
  values: string[][];
}> {
  const metaUrl = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(sheetId)}?fields=properties.title,sheets(properties(sheetId,title,index))`;
  const metaRes = await fetch(metaUrl, {
    headers: {
      Authorization: authHeader,
      'Cache-Control': 'no-cache',
    },
  });

  if (!metaRes.ok) {
    const errBody = await metaRes.text();
    const errMsg =
      metaRes.status === 401 || metaRes.status === 403
        ? 'สิทธิ์การเข้าถึง Google Sheet หมดอายุหรือไม่เพียงพอ กรุณาเข้าสู่ระบบด้วยบัญชี Google ใหม่อีกครั้ง'
        : metaRes.status === 404
          ? 'ไม่พบ Google Sheet ID นี้ในบัญชีของคุณ'
          : `ไม่สามารถอ่านข้อมูล Google Sheets API ได้ (${metaRes.status})`;
    throw Object.assign(new Error(errMsg), { statusCode: metaRes.status, details: errBody });
  }

  const meta = (await metaRes.json()) as {
    properties?: { title?: string };
    sheets?: Array<{ properties?: { sheetId?: number; title?: string; index?: number } }>;
  };

  const availableSheets = (meta.sheets || [])
    .map((s) => ({
      sheetId: Number(s.properties?.sheetId ?? 0),
      title: String(s.properties?.title || '').trim(),
    }))
    .filter((s) => Boolean(s.title));

  if (availableSheets.length === 0) {
    throw Object.assign(new Error('ไม่พบแท็บชีตใน Google Spreadsheet นี้'), { statusCode: 404 });
  }

  let targetTitle = availableSheets[0].title;
  if (sheetName && sheetName.trim()) {
    const matchedByName = availableSheets.find(
      (s) => s.title.toLowerCase() === sheetName.trim().toLowerCase()
    );
    if (matchedByName) {
      targetTitle = matchedByName.title;
    } else {
      throw Object.assign(
        new Error(`ไม่พบแท็บชีตชื่อ "${sheetName.trim()}" ในไฟล์นี้`),
        { statusCode: 404 }
      );
    }
  } else if (gid && gid.trim()) {
    const matchedByGid = availableSheets.find((s) => String(s.sheetId) === gid.trim());
    if (matchedByGid) {
      targetTitle = matchedByGid.title;
    }
  }

  const escapedRange = `'${targetTitle.replace(/'/g, "''")}'`;
  const valuesUrl = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(sheetId)}/values/${encodeURIComponent(escapedRange)}?valueRenderOption=FORMATTED_VALUE`;
  const valuesRes = await fetch(valuesUrl, {
    headers: {
      Authorization: authHeader,
      'Cache-Control': 'no-cache',
    },
  });

  if (!valuesRes.ok) {
    throw Object.assign(
      new Error(`ไม่สามารถอ่านข้อมูลจากแท็บ "${targetTitle}" ได้ (${valuesRes.status})`),
      { statusCode: valuesRes.status }
    );
  }

  const valuesPayload = (await valuesRes.json()) as { values?: unknown[][] };
  const values: string[][] = Array.isArray(valuesPayload.values)
    ? valuesPayload.values.map((row) =>
        Array.isArray(row) ? row.map((cell) => (cell == null ? '' : String(cell))) : []
      )
    : [];

  return {
    spreadsheetTitle: meta.properties?.title || 'Google Spreadsheet',
    sheetName: targetTitle,
    availableSheets,
    values,
  };
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.set('etag', false);
  app.use(express.json({ limit: '16kb' }));

  // Remembered Google Sheet ID config for sharing across sessions/users
  app.get('/api/sheets/connection', async (_req: Request, res: Response) => {
    setNoCacheHeaders(res);
    const connection = await readSavedConnection();
    res.status(200).json({ connection });
  });

  app.post('/api/sheets/connection', async (req: Request, res: Response) => {
    setNoCacheHeaders(res);
    const sanitized = sanitizeSavedConnection(req.body);
    if (!sanitized) {
      res.status(400).json({ error: 'รูปแบบ Google Sheet ID ไม่ถูกต้อง' });
      return;
    }
    await writeSavedConnection(sanitized);
    res.status(200).json({ ok: true, connection: sanitized });
  });

  app.delete('/api/sheets/connection', async (_req: Request, res: Response) => {
    setNoCacheHeaders(res);
    await writeSavedConnection(null);
    res.status(200).json({ ok: true });
  });

  // Live Google Sheets proxy (reads public shared sheets or authenticated Sheets API v4 via client Bearer token)
  app.get('/api/sheets/fetch', async (req: Request, res: Response) => {
    setNoCacheHeaders(res);

    const sheetId = String(req.query.sheetId || '').trim();
    const sheetName = typeof req.query.sheetName === 'string' ? req.query.sheetName.trim() : '';
    const gid = typeof req.query.gid === 'string' ? req.query.gid.trim() : '';
    const authHeader =
      typeof req.headers.authorization === 'string' &&
      req.headers.authorization.startsWith('Bearer ')
        ? req.headers.authorization
        : '';

    if (!SHEET_ID_PATTERN.test(sheetId)) {
      res.status(400).json({ error: 'รูปแบบ Google Sheet ID ไม่ถูกต้อง' });
      return;
    }

    try {
      if (authHeader) {
        const apiResult = await fetchAuthenticatedGoogleSheet(
          sheetId,
          authHeader,
          sheetName || undefined,
          gid || undefined
        );
        const hash = sha256(JSON.stringify(apiResult.values));
        res.status(200).json({
          source: 'api',
          sheetId,
          spreadsheetTitle: apiResult.spreadsheetTitle,
          sheetName: apiResult.sheetName,
          availableSheets: apiResult.availableSheets,
          values: apiResult.values,
          hash,
          fetchedAt: new Date().toISOString(),
        });
        return;
      }

      const publicResult = await fetchPublicGoogleSheetCsv(
        sheetId,
        sheetName || undefined,
        gid || undefined
      );
      const hash = sha256(publicResult.csvText);
      res.status(200).json({
        source: 'public-csv',
        sheetId,
        sheetName: sheetName || undefined,
        gid: gid || undefined,
        csvText: publicResult.csvText,
        hash,
        fetchedAt: new Date().toISOString(),
      });
    } catch (err) {
      const statusCode =
        typeof (err as { statusCode?: unknown })?.statusCode === 'number'
          ? ((err as { statusCode: number }).statusCode || 500)
          : 500;
      const message =
        err instanceof Error ? err.message : 'ไม่สามารถเชื่อมต่อ Google Sheets ได้';
      res.status(statusCode).json({ error: message });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir, { etag: false }));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
  });
}

void startServer();
