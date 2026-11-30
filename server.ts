import crypto from 'crypto';
import express from 'express';
import type { Request, Response } from 'express';
import path from 'path';
import { createServer as createViteServer } from 'vite';

const PORT = Number(process.env.PORT || 3000);
const SHEET_ID_PATTERN = /^(?:e\/)?[a-zA-Z0-9_-]{10,160}$/;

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

function isHtmlAuthWall(text: string, contentType: string): boolean {
  const ct = contentType.toLowerCase();
  const sample = text.slice(0, 800).trim().toLowerCase();
  return (
    ct.includes('text/html') ||
    sample.startsWith('<!doctype html') ||
    sample.startsWith('<html') ||
    sample.includes('accounts.google.com/servicelogin')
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

      if (isHtmlAuthWall(text, ct)) {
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
