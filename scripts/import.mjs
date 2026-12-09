// Load import.json (from scripts/export-obsidian.py) into the database.
// Safe to run twice: existing items and notes are left as they are.
import { readFileSync } from 'node:fs';
import * as db from '../server/db.mjs';

const file = process.argv[2] || new URL('../import.json', import.meta.url);
const data = JSON.parse(readFileSync(file, 'utf8'));
await db.migrate();
let added = 0, kept = 0;
for (const it of data.items) {
  const exists = (await db.pool.query('select 1 from items where id = $1', [it.id])).rowCount;
  if (exists) { kept++; continue; }
  await db.addItem(it);
  if (it.status === 'read') await db.pool.query('update items set finished_at = added_at, progress = 1 where id = $1', [it.id]);
  added++;
}
for (const d of data.docs) await db.upsertDoc(d.slug, d.title, d.body_md);
const counts = (await db.pool.query(`select status, count(*)::int n from items where removed_at is null group by status order by status`)).rows;
console.log(`items added ${added}, already there ${kept}, linked notes ${data.docs.length}`);
console.log('by status:', Object.fromEntries(counts.map(r => [r.status, r.n])));
await db.pool.end();
