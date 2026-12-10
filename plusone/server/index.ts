// PlusOne server: the JSON API under /api and the web app (dist/, from `npm run build:web`).
// Start: npm start (needs DATABASE_URL). One Render web service runs both.
import { createReadStream, existsSync, statSync } from 'node:fs';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { extname, join, normalize, resolve } from 'node:path';
import { asUser } from './db.ts';
import { handlers } from './api.ts';
import { rateLimit, signIn, signOut, signUp, userForToken, UserError } from './auth.ts';

const PORT = Number(process.env.PORT ?? 8080);
const DIST = resolve(process.env.WEB_DIST ?? join(import.meta.dirname, '..', 'dist'));
const MAX_BODY = 64 * 1024;

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css',
  '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon', '.ttf': 'font/ttf', '.woff2': 'font/woff2', '.map': 'application/json',
};

function send(res: ServerResponse, status: number, body: unknown) {
  const json = JSON.stringify(body ?? null);
  res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' });
  res.end(json);
}

async function readJson(req: IncomingMessage): Promise<any> {
  let size = 0;
  const chunks: Buffer[] = [];
  for await (const c of req) {
    size += c.length;
    if (size > MAX_BODY) throw new UserError('too_large', 413);
    chunks.push(c);
  }
  if (!chunks.length) return {};
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { throw new UserError('bad_json'); }
}

const clientIp = (req: IncomingMessage) =>
  String(req.headers['x-forwarded-for'] ?? '').split(',')[0].trim() || req.socket.remoteAddress || '?';
const bearer = (req: IncomingMessage) => /^Bearer (.+)$/.exec(req.headers.authorization ?? '')?.[1] ?? null;

/** Messages from `raise exception` in db/migrations are the app's error codes; anything else stays private. */
function errorBody(e: any): [number, { error: string }] {
  if (e instanceof UserError) return [e.status, { error: e.message }];
  if (e?.code === 'P0001') return [400, { error: e.message }];
  if (e?.code === '42501') return [403, { error: 'not_allowed' }];
  if (e?.code === '22P02' || e?.code === '23514') return [400, { error: 'invalid_input' }];
  console.error(e);
  return [500, { error: 'server_error' }];
}

async function api(req: IncomingMessage, res: ServerResponse, path: string) {
  if (req.method !== 'POST') return send(res, 405, { error: 'method_not_allowed' });
  const body = await readJson(req);
  const ip = clientIp(req);

  if (path === '/api/auth/signup') {
    rateLimit(`signup:${ip}`, 10, 3_600_000);
    return send(res, 200, { token: await signUp(body) });
  }
  if (path === '/api/auth/signin') {
    rateLimit(`signin:${ip}`, 30, 900_000);
    rateLimit(`signin:${String(body.email ?? '').toLowerCase()}`, 10, 900_000);
    return send(res, 200, { token: await signIn(body) });
  }
  if (path === '/api/auth/signout') {
    await signOut(bearer(req));
    return send(res, 200, { ok: true });
  }

  const m = /^\/api\/call\/(\w+)$/.exec(path);
  const handler = m && Object.hasOwn(handlers, m[1]) ? handlers[m[1]] : null;
  if (!handler) return send(res, 404, { error: 'not_found' });
  rateLimit(`call:${ip}`, 600, 60_000);
  const uid = await userForToken(bearer(req));
  const args = Array.isArray(body.args) ? body.args : [];
  const result = await asUser(uid, (q) => handler(q, uid, ...args));
  send(res, 200, { result: result ?? null });
}

function web(req: IncomingMessage, res: ServerResponse, path: string) {
  // Any path that isn't a file gets the app (it routes on the client: /add/…, /group/…).
  let file = normalize(join(DIST, decodeURIComponent(path)));
  if (!file.startsWith(DIST) || !existsSync(file) || statSync(file).isDirectory()) file = join(DIST, 'index.html');
  if (!existsSync(file)) {
    res.writeHead(503, { 'content-type': 'text/plain' });
    return res.end('The web app has not been built. Run: npm run build:web');
  }
  const hashed = /[.-][0-9a-f]{16,}\./.test(file);
  res.writeHead(200, {
    'content-type': TYPES[extname(file)] ?? 'application/octet-stream',
    'cache-control': hashed ? 'public, max-age=31536000, immutable' : 'no-cache',
  });
  if (req.method === 'HEAD') return res.end();
  createReadStream(file).pipe(res);
}

createServer(async (req, res) => {
  const path = (req.url ?? '/').split('?')[0];
  try {
    if (path === '/api/health') return send(res, 200, { ok: true });
    if (path.startsWith('/api/')) return await api(req, res, path);
    if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, { error: 'method_not_allowed' });
    web(req, res, path);
  } catch (e) {
    const [status, body] = errorBody(e);
    if (!res.headersSent) send(res, status, body);
  }
}).listen(PORT, () => console.log(`PlusOne on :${PORT}`));
