import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { toNodeHandler } from '@modelcontextprotocol/node';
import * as db from './db.mjs';
import { checkAccess, checkBearer } from './auth.mjs';
import { fetchReadable, assertPublicUrl, guessKind } from './fetcher.mjs';
import { mcpHandler } from './mcp.mjs';
import * as listen from './listen.mjs';

const env = process.env;
const PORT = Number(env.PORT || 3000);
const hosts = v => String(v || '').split(',').map(s => s.trim().toLowerCase()).filter(Boolean);
const WEB_HOSTS = hosts(env.WEB_HOSTS || 'localhost');
const MCP_HOSTS = hosts(env.MCP_HOSTS || 'localhost');
const MCP_URL = env.PUBLIC_MCP_URL || `http://localhost:${PORT}/mcp`;
const nodeMcp = toNodeHandler(mcpHandler);

const STATIC = {
  '/': ['web/index.html', 'text/html; charset=utf-8'],
  '/app.js': ['web/app.js', 'text/javascript; charset=utf-8'],
  '/listen.js': ['web/listen.js', 'text/javascript; charset=utf-8'],
  '/books.js': ['web/books.js', 'text/javascript; charset=utf-8'],
  '/app.css': ['web/app.css', 'text/css; charset=utf-8'],
  '/manifest.webmanifest': ['web/manifest.webmanifest', 'application/manifest+json'],
  '/icon.svg': ['web/icon.svg', 'image/svg+xml'],
  '/icon-180.png': ['web/icon-180.png', 'image/png'],
  '/icon-512.png': ['web/icon-512.png', 'image/png'],
  '/vendor/marked.js': ['node_modules/marked/lib/marked.umd.js', 'text/javascript; charset=utf-8'],
  '/vendor/purify.js': ['node_modules/dompurify/dist/purify.min.js', 'text/javascript; charset=utf-8'],
};
const ROOT = new URL('../', import.meta.url);
const CSP = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src * data:; media-src 'self' blob:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'";

// Cloudflare turns no-cache on .js and .css into a 4-hour browser cache, so the
// page names each file with a hash of its contents: a deploy means new URLs.
let pageHtml = null;
async function page() {
  if (pageHtml && env.NODE_ENV === 'production') return pageHtml;
  let html = await readFile(new URL(STATIC['/'][0], ROOT), 'utf8');
  for (const f of ['/app.js', '/books.js', '/listen.js', '/app.css']) {
    const v = createHash('sha256').update(await readFile(new URL(STATIC[f][0], ROOT))).digest('hex').slice(0, 10);
    html = html.replace(`"${f}"`, `"${f}?v=${v}"`);
  }
  return (pageHtml = html);
}

function send(res, status, body, type = 'application/json; charset=utf-8', extra = {}) {
  const data = typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body);
  res.writeHead(status, { 'content-type': type, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', ...extra });
  res.end(data);
}

async function readJson(req, limit = 1_000_000) {
  let size = 0; const chunks = [];
  for await (const c of req) { size += c.length; if (size > limit) throw Object.assign(new Error('Too large'), { status: 413 }); chunks.push(c); }
  if (!size) return {};
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { throw Object.assign(new Error('Bad JSON'), { status: 400 }); }
}

const publicItem = it => it && ({ ...it, body_md: undefined });

/* Save readable copies in the background, one page at a time. */
let fetching = false;
async function saveCopies() {
  if (fetching || env.COPY_JOB === '0') return; fetching = true;
  try {
    for (;;) {
      const r = await db.pool.query(`select id, url, title, why, minutes from items where body_status = 'pending' and removed_at is null and url <> '' order by added_at desc limit 1`);
      const it = r.rows[0]; if (!it) break;
      const f = await fetchReadable(it.url);
      const patch = { body_md: f.body_md, body_status: f.body_status === 'ok' || f.body_status === 'preview' ? f.body_status : (f.body_status === 'none' ? 'none' : 'failed'), body_note: f.body_note };
      if (f.minutes && f.body_status === 'ok') patch.minutes = f.minutes;
      if (f.title && (it.title === it.url || !it.title)) patch.title = f.title;
      if (!it.why && f.why) patch.why = f.why;
      await db.updateItem(it.id, patch);
      await new Promise(r => setTimeout(r, 2500));
    }
  } catch (e) { console.error('copy job:', e.message); } finally { fetching = false; }
}
setInterval(saveCopies, 60_000).unref();

async function api(req, res, path) {
  const m = path.match(/^\/api\/items\/([^/]+)(\/restore|\/refetch)?$/);
  if (path === '/api/items' && req.method === 'GET') return send(res, 200, { items: (await db.listItems({ includeRemoved: false })).map(i => ({ ...i, listen: listen.summary(i.id) })) });
  if (path.startsWith('/api/listen/') && await listen.handle(req, res, path, { send, readJson })) return;
  if (path === '/api/items' && req.method === 'POST') {
    const b = await readJson(req);
    const url = String(b.url || '').trim();
    if (!url && !String(b.title || '').trim()) return send(res, 400, { error: 'Add a link or a title.' });
    if (url) {
      try { await assertPublicUrl(url); } catch (e) { return send(res, 400, { error: e.message }); }
      const dup = await db.findByUrl(url);
      if (dup) return send(res, 409, { error: 'Already on your shelf.', item: dup });
    }
    const id = await db.addItem({ title: String(b.title || '').trim() || url, why: b.why, kind: b.kind || (url ? guessKind(url) : 'book'),
      status: b.status === 'reading' ? 'reading' : 'unread', url, tags: Array.isArray(b.tags) ? b.tags : [], added_by: 'you' });
    if (url) setTimeout(saveCopies, 10);
    return send(res, 201, { item: publicItem(await db.getItem(id)) });
  }
  if (m) {
    const id = decodeURIComponent(m[1]);
    if (m[2] === '/restore' && req.method === 'POST') return send(res, (await db.restoreItem(id)) ? 200 : 404, {});
    if (m[2] === '/refetch' && req.method === 'POST') { await db.updateItem(id, { body_status: 'pending' }); setTimeout(saveCopies, 10); return send(res, 202, {}); }
    if (req.method === 'GET') { const it = await db.getItem(id); return it ? send(res, 200, { item: it }) : send(res, 404, { error: 'Not found' }); }
    if (req.method === 'PATCH') { const it = await db.updateItem(id, await readJson(req)); return it ? send(res, 200, { item: publicItem(it) }) : send(res, 404, { error: 'Not found' }); }
    if (req.method === 'DELETE') return send(res, (await db.removeItem(id)) ? 200 : 404, {});
  }
  const d = path.match(/^\/api\/docs\/([^/]+)$/);
  if (d && req.method === 'GET') { const doc = await db.getDoc(decodeURIComponent(d[1])); return doc ? send(res, 200, { doc }) : send(res, 404, { error: 'Not found' }); }
  if (path === '/api/settings' && req.method === 'GET') return send(res, 200, { settings: await db.getSettings() });
  if (path === '/api/settings' && req.method === 'PUT') return send(res, 200, { settings: await db.putSettings(await readJson(req, 20_000)) });
  return send(res, 404, { error: 'Not found' });
}

function resourceMetadata(res) {
  return send(res, 200, { resource: MCP_URL, authorization_servers: env.KC_ISSUER ? [env.KC_ISSUER] : [], scopes_supported: ['reading'], bearer_methods_supported: ['header'], resource_name: 'Reading shelf' });
}

const server = createServer(async (req, res) => {
  try {
    const host = String(req.headers.host || '').split(':')[0].toLowerCase();
    const path = new URL(req.url, 'http://x').pathname;
    if (path === '/healthz') { await db.pool.query('select 1'); return send(res, 200, { ok: true }); }

    if (MCP_HOSTS.includes(host)) {
      if (path.startsWith('/.well-known/oauth-protected-resource')) return resourceMetadata(res);
      if (path === '/mcp') {
        const who = await checkBearer(req);
        if (!who) return send(res, 401, { error: 'Sign in required' }, undefined,
          { 'www-authenticate': `Bearer resource_metadata="${new URL('/.well-known/oauth-protected-resource', MCP_URL).href}"` });
        return nodeMcp(req, res);
      }
      if (!WEB_HOSTS.includes(host)) return send(res, 404, { error: 'Not found' });
    }
    if (!WEB_HOSTS.includes(host)) return send(res, 421, { error: 'Unknown host' });

    const who = await checkAccess(req);
    if (!who) return send(res, 403, { error: 'Sign in through Cloudflare Access' });
    if (path.startsWith('/api/')) return await api(req, res, path);
    const au = path.match(/^\/audio\/([a-f0-9]{16})\.mp3$/);
    if (au && req.method === 'GET') return await listen.sendAudio(req, res, au[1], new URL(req.url, 'http://x').searchParams.get('v'));
    const st = STATIC[path];
    if (path === '/' && req.method === 'GET') return send(res, 200, await page(), st[1], { 'content-security-policy': CSP, 'cache-control': 'no-cache' });
    if (st && req.method === 'GET') return send(res, 200, await readFile(new URL(st[0], ROOT)), st[1], { 'content-security-policy': CSP, 'cache-control': path.startsWith('/vendor/') ? 'public, max-age=86400' : 'no-cache' });
    return send(res, 404, { error: 'Not found' });
  } catch (e) {
    console.error(e);
    if (!res.headersSent) send(res, e.status || 500, { error: e.status ? e.message : 'Something went wrong' });
  }
});

await db.migrate();
if (env.LISTEN !== '0') await listen.init(db);
server.listen(PORT, env.LISTEN_HOST || '0.0.0.0', () => { console.log(`reading-shelf on :${PORT}`); setTimeout(saveCopies, 3000); });
