/**
 * Optional Stateless Cloud Sync & Account API Server (Section 2 & Module 6).
 * Run with: npm run server
 * Persists canonical account state, DecisionRecord audit logs, and CoachMemoryEntry records
 * to local JSON store (drop-in replaceable with PostgreSQL adapter in production).
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

const PORT = Number(process.env.PORT ?? 8787);
const DATA_DIR = path.resolve(process.cwd(), 'server', 'data');
fs.mkdirSync(DATA_DIR, { recursive: true });

function safeUserFile(userId: string): string {
  const sanitized = userId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64);
  return path.join(DATA_DIR, `${sanitized}.json`);
}

function sendJson(res: http.ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET,POST,DELETE,OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type,Authorization',
  });
  res.end(JSON.stringify(body));
}

function readBody(req: http.IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

const server = http.createServer(async (req, res) => {
  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET,POST,DELETE,OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type,Authorization',
    });
    res.end();
    return;
  }

  const url = new URL(req.url ?? '/', `http://localhost:${PORT}`);

  if (req.method === 'GET' && url.pathname === '/api/health') {
    sendJson(res, 200, { status: 'ok', service: 'evidfit-sync-api', timestamp: new Date().toISOString() });
    return;
  }

  if (req.method === 'POST' && url.pathname === '/api/sync') {
    try {
      const raw = await readBody(req);
      const parsed = JSON.parse(raw) as { userId?: string; state?: unknown };
      if (!parsed.userId || !parsed.state) {
        sendJson(res, 400, { error: 'Missing userId or state' });
        return;
      }
      const file = safeUserFile(parsed.userId);
      const payload = {
        userId: parsed.userId,
        updatedAt: new Date().toISOString(),
        state: parsed.state,
      };
      fs.writeFileSync(file, JSON.stringify(payload, null, 2), 'utf8');
      sendJson(res, 200, { ok: true, syncedAt: payload.updatedAt });
    } catch {
      sendJson(res, 400, { error: 'Invalid JSON payload' });
    }
    return;
  }

  if (req.method === 'GET' && url.pathname.startsWith('/api/sync/')) {
    const userId = decodeURIComponent(url.pathname.replace('/api/sync/', ''));
    const file = safeUserFile(userId);
    if (!fs.existsSync(file)) {
      sendJson(res, 404, { error: 'Account snapshot not found' });
      return;
    }
    const content = JSON.parse(fs.readFileSync(file, 'utf8'));
    sendJson(res, 200, content);
    return;
  }

  if (req.method === 'DELETE' && url.pathname.startsWith('/api/account/')) {
    const userId = decodeURIComponent(url.pathname.replace('/api/account/', ''));
    const file = safeUserFile(userId);
    if (fs.existsSync(file)) fs.unlinkSync(file);
    sendJson(res, 200, { deleted: true, deletedAt: new Date().toISOString() });
    return;
  }

  sendJson(res, 404, { error: 'Not found' });
});

server.listen(PORT, () => {
  console.log(`EvidFit Sync API listening on http://localhost:${PORT}`);
});
