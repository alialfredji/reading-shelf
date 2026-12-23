import pg from 'pg';
import { readFileSync, readdirSync } from 'node:fs';
import { randomBytes } from 'node:crypto';

export const KINDS = ['article', 'video', 'podcast', 'course', 'research', 'book', 'digest', 'note'];
export const STATUSES = ['unread', 'reading', 'read', 'skipped'];

export const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 5 });

export async function migrate() {
  const dir = new URL('../migrations/', import.meta.url);
  await pool.query('create table if not exists schema_migrations (name text primary key, applied_at timestamptz not null default now())');
  const done = new Set((await pool.query('select name from schema_migrations')).rows.map(r => r.name));
  for (const f of readdirSync(dir).filter(f => f.endsWith('.sql')).sort()) {
    if (done.has(f)) continue;
    const c = await pool.connect();
    try {
      await c.query('begin');
      await c.query(readFileSync(new URL(f, dir), 'utf8'));
      await c.query('insert into schema_migrations (name) values ($1)', [f]);
      await c.query('commit');
    } catch (e) { await c.query('rollback'); throw e; } finally { c.release(); }
  }
}

const LIST_COLS = `id, title, why, kind, status, url, added_by, added_at, minutes, tags, body_status, body_note,
  progress, place, opened_at, finished_at, book, book_author, chapter, chapter_no, (body_md <> '') as has_body`;

export const cleanTag = t => String(t).trim().toLowerCase().replace(/^#/, '').replace(/[^a-z0-9\-_ ]/g, '').replace(/\s+/g, '-').slice(0, 40);
export const cleanKind = k => (String(k || 'article').trim().toLowerCase().replace(/[^a-z0-9\- ]/g, '').slice(0, 24)) || 'article';

const cleanText = v => String(v ?? '').trim().slice(0, 300);
const cleanNo = v => Math.min(9999, Math.max(0, v | 0));

export function slugId(title) {
  const base = String(title).toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 48) || 'item';
  return `${base}-${randomBytes(2).toString('hex')}`;
}

export async function listItems({ status = 'all', tag, query, limit = 1000, includeRemoved = false } = {}) {
  const where = [], args = [];
  if (!includeRemoved) where.push('removed_at is null');
  if (status === 'open') where.push(`status in ('unread','reading')`);
  else if (STATUSES.includes(status)) { args.push(status); where.push(`status = $${args.length}`); }
  if (tag) { args.push(cleanTag(tag)); where.push(`$${args.length} = any(tags)`); }
  if (query) { args.push(`%${query.toLowerCase()}%`); where.push(`(lower(title) like $${args.length} or lower(why) like $${args.length} or lower(url) like $${args.length} or lower(array_to_string(tags,' ')) like $${args.length})`); }
  args.push(Math.min(Math.max(1, limit | 0), 2000));
  const sql = `select ${LIST_COLS} from items ${where.length ? 'where ' + where.join(' and ') : ''}
    order by coalesce(opened_at, added_at) desc limit $${args.length}`;
  return (await pool.query(sql, args)).rows;
}

export async function getItem(id) {
  const r = await pool.query(`select *, (body_md <> '') as has_body from items where id = $1 and removed_at is null`, [id]);
  return r.rows[0] || null;
}

export async function findByUrl(url) {
  if (!url) return null;
  const norm = url.replace(/[?#].*$/, '').replace(/\/$/, '');
  const r = await pool.query(`select ${LIST_COLS} from items where removed_at is null and (url = $1 or regexp_replace(regexp_replace(url, '[?#].*$', ''), '/$', '') = $2) limit 1`, [url, norm]);
  return r.rows[0] || null;
}

export async function addItem(f) {
  const id = f.id || slugId(f.title);
  const body = f.body_md || '';
  const r = await pool.query(
    `insert into items (id, title, why, kind, status, url, added_by, added_at, minutes, tags, body_md, body_status, body_note, opened_at, book, book_author, chapter, chapter_no)
     values ($1,$2,$3,$4,$5,$6,$7,coalesce($8::timestamptz, now()),$9,$10,$11,$12,$13,$14,$15,$16,$17,$18) returning id`,
    [id, String(f.title).slice(0, 300), String(f.why || '').slice(0, 500), cleanKind(f.kind), STATUSES.includes(f.status) ? f.status : 'unread',
     f.url || '', f.added_by || 'you', f.added_at || null, Math.max(1, f.minutes | 0 || estimateMinutes(body) || 10),
     [...new Set((f.tags || []).map(cleanTag).filter(Boolean))], body,
     f.body_status || (body ? 'ok' : (f.url ? 'pending' : 'none')), f.body_note || '', f.status === 'reading' ? new Date() : null,
     cleanText(f.book), cleanText(f.book_author), cleanText(f.chapter), cleanNo(f.chapter_no)]);
  return r.rows[0].id;
}

const EDITABLE = ['title', 'why', 'kind', 'status', 'url', 'minutes', 'tags', 'progress', 'place', 'body_md', 'body_status', 'body_note', 'opened_at',
  'book', 'book_author', 'chapter', 'chapter_no'];
export async function updateItem(id, patch) {
  const sets = [], args = [];
  for (const k of EDITABLE) {
    if (!(k in patch)) continue;
    let v = patch[k];
    if (k === 'status' && !STATUSES.includes(v)) continue;
    if (k === 'kind') v = cleanKind(v);
    if (k === 'tags') v = [...new Set((v || []).map(cleanTag).filter(Boolean))];
    if (k === 'progress') v = Math.min(1, Math.max(0, Number(v) || 0));
    if (k === 'book' || k === 'book_author' || k === 'chapter') v = cleanText(v);
    if (k === 'chapter_no') v = cleanNo(v);
    if (k === 'opened_at') v = v ? new Date(v) : new Date();
    args.push(v); sets.push(`${k} = $${args.length}`);
    if (k === 'status') {
      if (v === 'reading' && !('opened_at' in patch)) sets.push('opened_at = coalesce(opened_at, now())');
      if (v === 'read') sets.push('finished_at = now()', ...('progress' in patch ? [] : ['progress = 1']));
      if (v === 'unread') sets.push('finished_at = null');
    }
  }
  if (!sets.length) return getItem(id);
  args.push(id);
  await pool.query(`update items set ${sets.join(', ')}, updated_at = now() where id = $${args.length} and removed_at is null`, args);
  return getItem(id);
}

export async function removeItem(id) {
  const r = await pool.query('update items set removed_at = now(), updated_at = now() where id = $1 and removed_at is null', [id]);
  return r.rowCount > 0;
}
export async function restoreItem(id) {
  const r = await pool.query('update items set removed_at = null, updated_at = now() where id = $1', [id]);
  return r.rowCount > 0;
}

export async function getDoc(slug) {
  return (await pool.query('select slug, title, body_md from docs where slug = $1', [slug])).rows[0] || null;
}
export async function upsertDoc(slug, title, body) {
  await pool.query('insert into docs (slug, title, body_md) values ($1,$2,$3) on conflict (slug) do update set title = excluded.title, body_md = excluded.body_md', [slug, title, body]);
}

export async function getSettings() {
  const r = await pool.query('select key, value from settings');
  return Object.fromEntries(r.rows.map(x => [x.key, x.value]));
}
export async function putSettings(obj) {
  for (const [k, v] of Object.entries(obj)) {
    if (!/^[a-zA-Z][a-zA-Z0-9_]{0,40}$/.test(k)) continue;
    await pool.query('insert into settings (key, value) values ($1,$2) on conflict (key) do update set value = excluded.value', [k, JSON.stringify(v)]);
  }
  return getSettings();
}

export function estimateMinutes(md) {
  const words = String(md || '').split(/\s+/).filter(Boolean).length;
  return words ? Math.max(1, Math.round(words / 230)) : 0;
}
