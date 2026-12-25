import { createServer } from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import { join, resolve, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDatabase } from './database.mjs';
import { openAuthDatabase } from './auth.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const COOKIE_NAME = 'quincena_session';
const SESSION_MAX_AGE = 30 * 24 * 60 * 60; // 30 days in seconds
const USER_ID_RE = /^[0-9a-f-]{8,64}$/i;

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
};

function parseCookies(header) {
  const out = {};
  if (!header) return out;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) out[key] = decodeURIComponent(val);
  }
  return out;
}

function extractToken(req) {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const bearer = authHeader.slice(7).trim();
    if (bearer) return bearer;
  }
  const cookies = parseCookies(req.headers.cookie);
  return cookies[COOKIE_NAME] || null;
}

function isSecureRequest(req) {
  const proto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim().toLowerCase();
  return proto === 'https' || Boolean(req.socket?.encrypted);
}

function buildSessionCookie(token, secure, maxAge = SESSION_MAX_AGE) {
  const parts = [
    `${COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${maxAge}`,
  ];
  if (secure) parts.push('Secure');
  return parts.join('; ');
}

async function readJsonBody(req) {
  let body = '';
  for await (const chunk of req) {
    body += chunk;
    if (body.length > 100000) {
      const err = new Error('Petición demasiado grande.');
      err.status = 413;
      throw err;
    }
  }
  if (!body.trim()) return {};
  try {
    return JSON.parse(body);
  } catch {
    const err = new Error('JSON inválido.');
    err.status = 400;
    throw err;
  }
}

export async function startServer({
  dataDir = join(root, 'data'),
  host = process.env.HOST || '127.0.0.1',
  port = 0,
  dev = false,
  trustProxy = process.env.TRUST_PROXY === 'true' || process.env.TRUST_PROXY === '1',
} = {}) {
  await mkdir(dataDir, { recursive: true });
  await mkdir(join(dataDir, 'tenants'), { recursive: true });

  const authStore = openAuthDatabase(join(dataDir, 'auth.sqlite'));
  const tenantStores = new Map();

  function getTenantStore(userId) {
    if (!USER_ID_RE.test(String(userId))) {
      const err = new Error('Identificador de usuario inválido.');
      err.status = 400;
      throw err;
    }
    let store = tenantStores.get(userId);
    if (!store) {
      store = openDatabase(join(dataDir, 'tenants', `${userId}.sqlite`));
      tenantStores.set(userId, store);
    }
    return store;
  }

  let vite;
  if (dev) {
    const { createServer: createViteServer } = await import('vite');
    vite = await createViteServer({ root, server: { middlewareMode: true }, appType: 'spa' });
  }

  const allowProxy = Boolean(trustProxy || host === '0.0.0.0');

  const server = createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://localhost');

      if (!allowProxy) {
        const activePort = server.address().port;
        const allowedHosts = new Set([`127.0.0.1:${activePort}`, `localhost:${activePort}`]);
        if (!allowedHosts.has(req.headers.host)) {
          res.writeHead(403);
          return res.end();
        }
        const origin = req.headers.origin;
        const allowedOrigins = new Set([`http://127.0.0.1:${activePort}`, `http://localhost:${activePort}`]);
        if (origin && !allowedOrigins.has(origin)) {
          res.writeHead(403);
          return res.end();
        }
      }

      const json = (data, status = 200, extraHeaders = {}) => {
        res.writeHead(status, {
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': 'no-store',
          ...extraHeaders,
        });
        res.end(JSON.stringify(data));
      };

      if (url.pathname.startsWith('/api/')) {
        const secure = isSecureRequest(req);

        // Public Auth Endpoints
        if (url.pathname === '/api/auth/register' && req.method === 'POST') {
          const payload = await readJsonBody(req);
          const result = authStore.register(payload);
          getTenantStore(result.user.id);
          return json(
            { user: result.user, token: result.token },
            201,
            { 'Set-Cookie': buildSessionCookie(result.token, secure) }
          );
        }

        if (url.pathname === '/api/auth/login' && req.method === 'POST') {
          const payload = await readJsonBody(req);
          const result = authStore.login(payload);
          getTenantStore(result.user.id);
          return json(
            { user: result.user, token: result.token },
            200,
            { 'Set-Cookie': buildSessionCookie(result.token, secure) }
          );
        }

        if (url.pathname === '/api/auth/logout' && req.method === 'POST') {
          const token = extractToken(req);
          if (token) authStore.logout(token);
          return json(
            { ok: true },
            200,
            { 'Set-Cookie': buildSessionCookie('', secure, 0) }
          );
        }

        if (url.pathname === '/api/auth/me' && req.method === 'GET') {
          const token = extractToken(req);
          const user = authStore.validateSession(token);
          if (!user) return json({ error: 'No autenticado.' }, 401);
          return json({ user });
        }

        // Protected Tenant Endpoints
        const token = extractToken(req);
        const user = authStore.validateSession(token);
        if (!user) {
          return json({ error: 'Sesión no válida o expirada. Inicia sesión nuevamente.' }, 401);
        }

        const tenantStore = getTenantStore(user.id);

        if (url.pathname === '/api/state' && req.method === 'GET') {
          return json(tenantStore.snapshot());
        }

        if (url.pathname === '/api/backup' && req.method === 'POST') {
          const backupDir = join(dataDir, 'tenants', 'backups', user.id);
          await mkdir(backupDir, { recursive: true });
          const backupPath = join(
            backupDir,
            `quincena-${new Date().toISOString().replace(/[:.]/g, '-')}.sqlite`
          );
          tenantStore.db.prepare('VACUUM INTO ?').run(backupPath);
          return json({ path: backupPath });
        }

        if (url.pathname === '/api/mutate' && req.method === 'POST') {
          const { action, payload } = await readJsonBody(req);
          return json(tenantStore.mutate(action, payload));
        }

        return json({ error: 'Ruta no encontrada.' }, 404);
      }

      if (dev) return vite.middlewares(req, res);

      const base = resolve(root, 'dist');
      const requestedPath = decodeURIComponent(url.pathname);
      const resolvedPath = resolve(base, '.' + requestedPath);
      if (resolvedPath !== base && !resolvedPath.startsWith(base + '/') && !resolvedPath.startsWith(base + '\\')) {
        res.writeHead(403);
        return res.end();
      }

      const target = extname(resolvedPath) ? resolvedPath : join(base, 'index.html');
      const ext = extname(target).toLowerCase();
      let bytes;
      try {
        bytes = await readFile(target);
      } catch {
        // Fallback to index.html for SPA routes without extension, otherwise 404
        if (extname(resolvedPath)) {
          res.writeHead(404);
          return res.end('Not Found');
        }
        bytes = await readFile(join(base, 'index.html'));
      }

      const headers = {
        'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
        'X-Content-Type-Options': 'nosniff',
        'Content-Security-Policy':
          "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; script-src 'self'; worker-src 'self'; manifest-src 'self'",
      };

      if (requestedPath === '/sw.js') {
        headers['Cache-Control'] = 'no-cache';
      } else if (requestedPath === '/manifest.webmanifest') {
        headers['Cache-Control'] = 'no-cache';
      }

      res.writeHead(200, headers);
      res.end(bytes);
    } catch (e) {
      const status = Number.isInteger(e.status) ? e.status : 400;
      if (!res.headersSent) {
        res.writeHead(status, {
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': 'no-store',
        });
      }
      res.end(JSON.stringify({ error: e.message || 'Error interno.' }));
    }
  });

  await new Promise((resolveListen, rejectListen) => {
    server.once('error', rejectListen);
    server.listen(port, host, resolveListen);
  });

  const addr = server.address();
  const displayHost = host === '0.0.0.0' ? '127.0.0.1' : host;

  return {
    url: `http://${displayHost}:${addr.port}`,
    port: addr.port,
    close: async () => {
      await vite?.close();
      await new Promise((r) => server.close(r));
      for (const store of tenantStores.values()) {
        try {
          store.close();
        } catch {
          // ignore close errors
        }
      }
      tenantStores.clear();
      authStore.close();
    },
  };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT) || 4317;
  const host = process.env.HOST || '127.0.0.1';
  const app = await startServer({
    port,
    host,
    dev: process.argv.includes('--dev'),
    dataDir: process.env.QUINCENA_DATA_DIR || join(root, 'data'),
    trustProxy: process.env.TRUST_PROXY === 'true' || process.env.TRUST_PROXY === '1',
  });
  console.log(`Quincena escuchando en ${app.url} (host: ${host})`);
}
