import crypto from 'crypto';
import express from 'express';
import type { Request, Response } from 'express';
import fs from 'fs';
import path from 'path';
import { createServer as createViteServer } from 'vite';

const PORT = Number(process.env.PORT || 3000);
const DB_RELATIVE_PARTS = ['assets', 'aistudio', 'S1_c298de46'] as const;

function resolveDbFilePath(): string | null {
  const candidates = [
    path.resolve(process.cwd(), 'public', ...DB_RELATIVE_PARTS),
    path.resolve(process.cwd(), 'dist', ...DB_RELATIVE_PARTS),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return null;
}

function readDbFileSnapshot(): { buffer: Buffer; hash: string; mtimeMs: number } | null {
  const filePath = resolveDbFilePath();
  if (!filePath) return null;
  try {
    const stat = fs.statSync(filePath);
    const buffer = fs.readFileSync(filePath);
    const hash = crypto.createHash('sha256').update(buffer).digest('hex');
    return { buffer, hash, mtimeMs: stat.mtimeMs };
  } catch {
    return null;
  }
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.set('etag', false);

  // Direct no-cache endpoint always reading the latest S1 database file from disk
  app.get('/api/db/s1', (_req: Request, res: Response) => {
    const snap = readDbFileSnapshot();
    if (!snap) {
      res.status(404).json({ error: 'Database file S1 not found' });
      return;
    }

    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader(
      'Cache-Control',
      'no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0'
    );
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');
    res.setHeader('Surrogate-Control', 'no-store');
    res.setHeader('X-DB-Hash', snap.hash);
    res.setHeader('X-DB-Mtime', String(snap.mtimeMs));
    res.status(200).send(snap.buffer);
  });

  // Server-Sent Events stream pushing immediate notifications when S01 changes on disk
  const sseClients = new Set<Response>();
  let lastKnownHash = readDbFileSnapshot()?.hash ?? '';

  const broadcastIfChanged = () => {
    const snap = readDbFileSnapshot();
    if (!snap) return;
    if (snap.hash !== lastKnownHash) {
      lastKnownHash = snap.hash;
      const payload = JSON.stringify({
        hash: snap.hash,
        mtimeMs: snap.mtimeMs,
        updatedAt: new Date().toISOString(),
      });
      for (const client of sseClients) {
        try {
          client.write(`event: db-update\ndata: ${payload}\n\n`);
        } catch {
          sseClients.delete(client);
        }
      }
    }
  };

  // Watch the directory containing S1_c298de46 and run a lightweight stat/hash check when clients listen
  const watchDir = path.resolve(process.cwd(), 'public', 'assets', 'aistudio');
  if (fs.existsSync(watchDir)) {
    try {
      fs.watch(watchDir, (_eventType, filename) => {
        if (!filename || filename === 'S1_c298de46') {
          broadcastIfChanged();
        }
      });
    } catch {
      // Fallback interval below still guarantees rapid change detection
    }
  }

  setInterval(() => {
    if (sseClients.size > 0) {
      broadcastIfChanged();
    }
  }, 300);

  setInterval(() => {
    for (const client of sseClients) {
      try {
        client.write(': ping\n\n');
      } catch {
        sseClients.delete(client);
      }
    }
  }, 15000);

  app.get('/api/db/s1/stream', (req: Request, res: Response) => {
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-store, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    const current = readDbFileSnapshot();
    if (current) {
      lastKnownHash = current.hash;
    }

    sseClients.add(res);
    res.write(
      `event: connected\ndata: ${JSON.stringify({
        hash: lastKnownHash,
        connectedAt: new Date().toISOString(),
      })}\n\n`
    );

    req.on('close', () => {
      sseClients.delete(res);
    });
  });

  // Never allow caching of the attached S01 asset URL
  app.use('/assets/aistudio', (_req, res, next) => {
    res.setHeader(
      'Cache-Control',
      'no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0'
    );
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');
    res.setHeader('Surrogate-Control', 'no-store');
    next();
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(
      express.static(distDir, {
        etag: false,
        setHeaders(res, filePath) {
          if (filePath.includes('S1_c298de46')) {
            res.setHeader(
              'Cache-Control',
              'no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0'
            );
          }
        },
      })
    );
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
  });
}

void startServer();
