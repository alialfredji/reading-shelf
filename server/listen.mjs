// Listen: shelf items read aloud by Kokoro on the server, ported from listen-lab.
// Text -> sentences -> Kokoro (raw PCM) -> one ffmpeg per item -> one MP3 that grows while it is made,
// plus the start and end time of every sentence so the reader can highlight along.
//
// Scheduler: one item is made at a time. Order: what Ali asked for (prio 1) before what is made ahead (prio 0),
// then newest request first. Opening an item moves it to the front; the job it replaces pauses and carries on later.
// Status: queued (not started), rendering, paused (started, waiting its turn), stopped (by Ali), failed, done.
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { toSegments } from './text.mjs';

const env = process.env;
const TTS = env.TTS_URL || 'http://host.docker.internal:8881';
const DATA = env.AUDIO_DIR || '/data';
const RATE = 24000;              // Kokoro PCM: 24 kHz, 16-bit, mono
const SEG_TIMEOUT = 60_000;      // one sentence takes 1-10 s; 60 s means the voice server is stuck
const ATTEMPTS = 4;              // retries cover a voice-server restart (~3 s)
const AHEAD_MAX_CHAPTER = 180;   // chapters may be longer, so a book plays through without a gap
const AHEAD_MAX_MIN = 60;        // made ahead only up to an hour of reading; longer items wait for Ali
export const DEFAULT_VOICE = 'af_heart';
const ACTIVE = new Set(['queued', 'rendering', 'paused']);
const JOBS = path.join(DATA, 'jobs');

const jobs = new Map();
let secPerSeg = 2.5;             // moving average, for "starts in ~N min"
let db = null;
let ahead = { since: null, done: [] };   // items made ahead once; removing their audio does not bring it back

const file = (id, ext) => path.join(JOBS, `${id}.${ext}`);
const save = j => fsp.writeFile(file(j.id, 'json'), JSON.stringify(j, (k, v) => k === 'run' ? undefined : v)).catch(e => console.error('listen save', e.message));
const saveAhead = () => fsp.writeFile(path.join(DATA, 'ahead.json'), JSON.stringify(ahead)).catch(() => {});
const order = () => [...jobs.values()].filter(j => ACTIVE.has(j.status)).sort((a, b) => (b.prio || 0) - (a.prio || 0) || b.touched - a.touched);
const touch = j => { j.touched = Date.now(); };
export const growing = j => ACTIVE.has(j.status);

// The text that is spoken for an item: all of it. (It used to stop at 120,000 characters, so long books lost their end.)
// A cap only guards against a runaway paste: a million characters is about 16 hours of listening.
export const MAX_CHARS = 1_000_000;
export const itemText = it => String(it.body_md || '').slice(0, MAX_CHARS);
export const jobId = (voice, text) => crypto.createHash('sha256').update(`v4|${voice}|${text}`).digest('hex').slice(0, 16);

export async function init(database) {
  db = database;
  await fsp.mkdir(JOBS, { recursive: true });
  for (const f of await fsp.readdir(JOBS)) {
    if (!f.endsWith('.json')) continue;
    try {
      const j = JSON.parse(await fsp.readFile(path.join(JOBS, f), 'utf8'));
      if (ACTIVE.has(j.status)) { j.status = 'queued'; j.done = 0; j.audioSec = 0; }   // after a restart, unfinished jobs start over
      if (!j.touched) j.touched = Date.parse(j.created) || 0;
      jobs.set(j.id, j);
    } catch {}
  }
  try { ahead = { ...ahead, ...JSON.parse(await fsp.readFile(path.join(DATA, 'ahead.json'), 'utf8')) }; } catch {}
  if (!ahead.since) { ahead.since = new Date().toISOString(); await saveAhead(); }   // only items added from now on
  kick();
  setTimeout(makeSamples, 3_000).unref();
  setTimeout(sweep, 5_000).unref();
  setInterval(sweep, 60_000).unref();
}

export function pub(j) {
  const line = order(); const pos = line.indexOf(j);
  const wait = pos <= 0 ? 0 : line.slice(0, pos).reduce((n, o) => n + (o.segments.length - o.done), 0) * secPerSeg;
  return { id: j.id, item_id: j.shelf_id, title: j.title, voice: j.voice, status: j.status, error: j.error, ahead: !j.prio,
    done_segments: j.done, total_segments: j.segments.length, ready_seconds: j.audioSec, audio_seconds: j.audioSec, render_seconds: j.renderSec,
    queue_position: pos >= 0 ? pos + 1 : null, wait_seconds: Math.round(wait), created: j.created, continues: j.extends || null,
    audio: j.audioSec > 0 && j.status !== 'queued' ? `/audio/${j.id}.mp3` : null };
}
export const getJob = id => jobs.get(id) || null;
export const listJobs = () => [...jobs.values()].sort((a, b) => b.created.localeCompare(a.created)).map(pub);

// The audio Ali sees for an item: the one he touched last, done or still being made. Failed or stopped only if nothing better.
export function forItem(itemId) {
  const mine = [...jobs.values()].filter(j => j.shelf_id === itemId);
  if (!mine.length) return null;
  const rank = j => j.status === 'done' ? 2 : growing(j) ? 2 : j.audioSec > 0 ? 1 : 0;
  return mine.sort((a, b) => rank(b) - rank(a) || b.touched - a.touched)[0];
}
// Every voice an item has audio in, for the voice list. Last used first.
export function voicesFor(itemId) {
  return [...jobs.values()].filter(j => j.shelf_id === itemId && (j.status === 'done' || growing(j) || j.audioSec > 0))
    .sort((a, b) => b.touched - a.touched)
    .map(j => ({ voice: j.voice, id: j.id, status: j.status, pct: Math.round(100 * j.done / j.segments.length), seconds: Math.round(j.audioSec) }));
}
// Small summary for shelf rows.
export function summary(itemId) {
  const j = forItem(itemId); if (!j) return null;
  return { job: j.id, status: j.status, voice: j.voice, pct: Math.round(100 * j.done / j.segments.length), seconds: Math.round(j.audioSec) };
}

export function createJob({ title, text, voice, shelf_id, prio = 1 }) {
  const { blocks, segs } = toSegments(text);
  if (!segs.length) throw Object.assign(new Error('Nothing in this one can be read aloud.'), { status: 400 });
  const id = jobId(voice, text);
  let j = jobs.get(id);
  if (j) {
    if (j.status === 'failed' || j.status === 'stopped') { resetJob(j); j.status = 'queued'; }
    if (prio > (j.prio || 0)) j.prio = prio;
    if (shelf_id && !j.shelf_id) j.shelf_id = shelf_id;
  } else {
    j = { id, title: (title || blocks[0].text).slice(0, 140), voice, source: 'shelf', shelf_id, text, prio, status: 'queued', error: '',
      created: new Date().toISOString(), blocks, segments: segs, done: 0, audioSec: 0, renderSec: 0 };
    jobs.set(id, j);
  }
  touch(j); save(j); kick();
  return j;
}
function resetJob(j) { j.done = 0; j.audioSec = 0; j.renderSec = 0; j.error = ''; for (const s of j.segments) { delete s.start; delete s.end; } }

// What Ali opens is made first.
export function openJob(j) { if (growing(j)) { j.prio = 1; touch(j); kick(); } }

// Stop making: close the file so what is made stays playable.
export async function stopJob(j, status = 'stopped') {
  const run = j.run; j.run = null;
  if (ACTIVE.has(j.status)) j.status = status;
  if (run) { run.ac.abort(); run.decoder?.kill(); run.ff.stdin.end(); await run.closed; }
  await save(j);
}
export async function removeJob(j) {
  await stopJob(j); jobs.delete(j.id);
  for (const e of ['json', 'mp3']) await fsp.rm(file(j.id, e), { force: true });
  kick();
}

let looping = false;
function kick() { if (!looping) loop(); }
async function loop() {
  looping = true;
  try {
    for (let j; (j = order()[0]);) {
      for (const o of jobs.values()) if (o !== j && o.status === 'rendering') o.status = 'paused';
      j.status = 'rendering';
      if (!j.run) startRun(j);
      await step(j);
    }
  } catch (e) { console.error('listen loop', e); }
  finally { looping = false; }
}

const silence = sec => Buffer.alloc(Math.round(RATE * sec) * 2);
// One ffmpeg per job: PCM in, MP3 out. The MP3 grows while it is made, so playback starts early,
// and timings stay exact because one encoder writes the whole file.
function startRun(j) {
  resetJob(j);
  const donor = donorFor(j);
  const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 's16le', '-ar', String(RATE), '-ac', '1', '-i', 'pipe:0',
    '-c:a', 'libmp3lame', '-b:a', '64k', '-write_xing', '0', '-flush_packets', '1', file(j.id, 'mp3')], { stdio: ['pipe', 'ignore', 'pipe'] });
  const run = { ff, ac: new AbortController(), ahead: new Map(), bytes: 0, i: 0, t0: Date.now(), err: '' };
  ff.stderr.on('data', d => run.err += d);
  ff.stdin.on('error', () => {});
  run.closed = new Promise(ok => ff.on('close', ok));
  j.run = run;
  if (donor) run.ready = reuse(j, run, donor);
}

// Audio already made for the start of this text, in the same voice: an older copy that stopped early
// (long items used to be cut at 120,000 characters) or text that grew. The new copy starts with that audio,
// so only the rest is spoken. Uses every sentence that matches except the last one, whose pause may differ.
function donorFor(j) {
  if (j.noReuse) return null;
  let best = null, bestN = 0;
  for (const o of jobs.values()) {
    if (o === j || o.voice !== j.voice || !o.shelf_id || o.shelf_id !== j.shelf_id || growing(o) || !o.audioSec) continue;
    if (!fs.existsSync(file(o.id, 'mp3'))) continue;
    let k = 0;
    while (k < o.segments.length && k < j.segments.length && o.segments[k].end != null && o.segments[k].speak === j.segments[k].speak) k++;
    const n = k - 1;
    if (n > bestN) { best = o; bestN = n; }
  }
  return best && bestN >= 2 ? { job: best, n: bestN } : null;
}
// MP3 has a short lead-in (encoder delay) the decoder plays back as silence; skip it so the timings stay exact.
const LEAD_IN = 1105;
async function reuse(j, run, { job: o, n }) {
  const upTo = o.segments[n - 1].end;
  const dec = spawn('ffmpeg', ['-loglevel', 'error', '-i', file(o.id, 'mp3'), '-af', `atrim=start_sample=${LEAD_IN}`, '-t', String(upTo),
    '-f', 's16le', '-ar', String(RATE), '-ac', '1', 'pipe:1'], { stdio: ['ignore', 'pipe', 'ignore'] });
  const closed = new Promise(ok => dec.on('close', ok));
  run.decoder = dec;
  let bytes = 0;
  for await (const chunk of dec.stdout) {
    if (j.run !== run) { dec.kill(); return false; }
    bytes += chunk.length;
    if (!run.ff.stdin.write(chunk)) await new Promise(r => run.ff.stdin.once('drain', r));
  }
  const code = await closed;
  if (code !== 0 || j.run !== run) return false;
  // Pad or trim to exactly where sentence n ends, so every later timing lines up.
  const want = Math.round(upTo * RATE) * 2;
  if (bytes < want) { run.ff.stdin.write(Buffer.alloc(want - bytes)); bytes = want; }
  for (let i = 0; i < n; i++) { j.segments[i].start = o.segments[i].start; j.segments[i].end = o.segments[i].end; }
  run.bytes = bytes; run.i = n; j.done = n; j.audioSec = bytes / 2 / RATE; j.extends = o.id;
  console.log(`listen continues ${j.id} from ${o.id}: ${n} of ${j.segments.length} sentences reused`);
  return true;
}
function want(j, run, i) {
  if (i < j.segments.length && !run.ahead.has(i)) { const p = tts(j.segments[i].speak, j.voice, run.ac.signal); p.catch(() => {}); run.ahead.set(i, p); }
}
async function step(j) {
  if (j.run.ready) {
    const run = j.run, ok = await run.ready.catch(() => false); run.ready = null;
    if (j.run !== run) return;
    if (!ok) {   // the old audio could not be read: make it all from the start instead
      console.error('listen reuse failed', j.id);
      j.run = null; run.ff.stdin.end(); await run.closed; j.noReuse = true; startRun(j); return;
    }
  }
  const run = j.run, i = run.i, s = j.segments[i];
  want(j, run, i); want(j, run, i + 1);
  const t = Date.now();
  let pcm;
  try { pcm = await run.ahead.get(i); }
  catch (e) {
    if (j.run !== run) return;                                   // stopped or removed meanwhile
    j.status = 'failed'; j.error = `The voice did not answer (${String(e.message || e).slice(0, 120)}). Try again.`;
    console.error('listen failed', j.id, i, e.message);
    j.run = null; run.ac.abort(); run.ff.stdin.end(); await run.closed; await save(j); return;
  }
  if (j.run !== run) return;
  run.ahead.delete(i);
  const next = j.segments[i + 1];
  const gap = silence(!next ? 0.3 : next.para !== s.para ? 0.45 : 0.08);   // pause between paragraphs, a breath between sentences
  s.start = +(run.bytes / 2 / RATE).toFixed(3);
  const ok = run.ff.stdin.write(Buffer.concat([pcm, gap]));
  run.bytes += pcm.length + gap.length;
  if (!ok) await new Promise(r => run.ff.stdin.once('drain', r));
  s.end = +(run.bytes / 2 / RATE).toFixed(3);
  run.i++; j.done = run.i; j.audioSec = run.bytes / 2 / RATE; j.renderSec = (Date.now() - run.t0) / 1000;
  secPerSeg = secPerSeg * 0.9 + ((Date.now() - t) / 1000) * 0.1;
  if (run.i % 5 === 0) save(j);
  if (run.i >= j.segments.length) {
    j.run = null; run.ff.stdin.end();
    const code = await run.closed;
    if (code !== 0) { j.status = 'failed'; j.error = `Could not write the audio file (ffmpeg ${code}). Try again.`; }
    else { j.status = 'done'; console.log(`listen done ${j.id} "${j.title}" ${j.audioSec.toFixed(1)}s audio in ${j.renderSec.toFixed(1)}s`); }
    await save(j);
    // The shorter copy it continued is now only in the way: one copy per voice.
    const old = j.status === 'done' && j.extends && jobs.get(j.extends);
    if (old && !growing(old)) await removeJob(old);
  }
}

// Any OpenAI-style speech server (Kokoro). Returns raw 24 kHz 16-bit mono PCM. Retries with backoff; stops when aborted.
async function tts(input, voice, signal = AbortSignal.timeout(SEG_TIMEOUT * 2)) {
  for (let attempt = 1; ; attempt++) {
    try {
      const r = await fetch(`${TTS}/v1/audio/speech`, {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ model: 'kokoro', input, voice, speed: 1, response_format: 'pcm' }),
        signal: AbortSignal.any([signal, AbortSignal.timeout(SEG_TIMEOUT)]),
      });
      if (!r.ok) throw Object.assign(new Error(`voice server ${r.status}: ${(await r.text()).slice(0, 120)}`), { final: r.status >= 400 && r.status < 500 });
      const b = Buffer.from(await r.arrayBuffer());
      if (b.length % 2) throw new Error('voice server sent broken audio');
      return b;
    } catch (e) {
      if (signal.aborted || e.final || attempt >= ATTEMPTS) throw e;
      console.error(`voice retry ${attempt}: ${e.message}`);
      await new Promise(ok => setTimeout(ok, 2000 * 2 ** (attempt - 1)));
    }
  }
}

let voiceCache = null;
export async function voices() {
  if (!voiceCache) {
    const r = await fetch(`${TTS}/v1/audio/voices`, { signal: AbortSignal.timeout(10_000) });
    voiceCache = (await r.json()).voices.map(v => v.id || v).filter(v => /^(af|am|bf|bm)_/.test(v));
  }
  return voiceCache;
}
export const pickVoice = async v => (await voices().catch(() => [DEFAULT_VOICE])).includes(v) ? v : DEFAULT_VOICE;

// A short sample per voice, made once. All of them are made at start, so the voice list plays them at once.
let samplesOk = false, sampling = false;
async function makeSamples() {
  if (sampling) return; sampling = true;
  try { for (const v of await voices()) await sampleFile(v); samplesOk = true; }
  catch (e) { voiceCache = null; console.error('listen samples', e.message); }
  finally { sampling = false; }
}
// A short sample per voice, made once.
export async function sampleFile(v) {
  if (!(await voices()).includes(v)) return null;
  const f = path.join(DATA, `sample-${v}.mp3`);
  if (!fs.existsSync(f)) {
    const pcm = await tts('Here is how I sound. I can read your saved articles aloud while you walk, cook or drive.', v);
    await new Promise((ok, no) => { const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 's16le', '-ar', String(RATE), '-ac', '1', '-i', 'pipe:0', '-c:a', 'libmp3lame', '-b:a', '64k', '-f', 'mp3', f + '.part']); ff.on('close', c => c ? no(new Error('ffmpeg')) : ok()); ff.stdin.end(pcm); });
    await fsp.rename(f + '.part', f);   // never serve a half-written sample
  }
  return f;
}

// Make audio ahead for items added since this feature went live, if the setting is on (default on).
let sweeping = false;
export async function sweep() {
  if (!samplesOk) makeSamples();   // the voice server was down at start
  if (sweeping || !db || env.LISTEN_AHEAD === '0') return; sweeping = true;
  try {
    const s = await db.getSettings();
    if (s.listenAhead === false) return;
    const voice = await pickVoice(s.listenVoice || DEFAULT_VOICE);
    const r = await db.pool.query(`select id, title, body_md from items where removed_at is null and status in ('unread','reading')
      and body_status in ('ok','preview') and body_md <> '' and minutes <= (case when book <> '' then $3::int else $1::int end) and added_at >= $2 order by added_at, chapter_no`, [AHEAD_MAX_MIN, ahead.since, AHEAD_MAX_CHAPTER]);
    for (const it of r.rows) {
      if (ahead.done.includes(it.id) || forItem(it.id)) continue;
      try { createJob({ title: it.title, text: itemText(it), voice, shelf_id: it.id, prio: 0 }); console.log(`listen ahead "${it.title}"`); }
      catch (e) { console.error('listen ahead', it.id, e.message); }
      ahead.done.push(it.id); if (ahead.done.length > 2000) ahead.done = ahead.done.slice(-1000);
      await saveAhead();
    }
  } catch (e) { console.error('listen sweep', e.message); }
  finally { sweeping = false; }
}

// True when the item's saved text is longer than (or different from) what this audio reads.
export async function hasMore(j) {
  if (!j.shelf_id || !db) return false;
  const it = await db.getItem(j.shelf_id).catch(() => null);
  return !!(it && it.body_md && jobId(j.voice, itemText(it)) !== j.id);
}

// ---------- http ----------
const pinned = new Map();   // "<job>:<v>" -> bytes, see audio()
// A file still being made keeps growing. Each ?v= link always reports the size it had on its first request,
// or a player fetching in pieces (Chrome) sees the total change and stalls.
export async function sendAudio(req, res, id, v) {
  const f = file(id, 'mp3');
  const st = await fsp.stat(f).catch(() => null);
  if (!st) { res.writeHead(404); return res.end(); }
  const job = jobs.get(id);
  if (job && job.status !== 'done' && v) {
    const k = `${id}:${v}`;
    if (!pinned.has(k)) { pinned.set(k, st.size); if (pinned.size > 500) pinned.delete(pinned.keys().next().value); }
    st.size = Math.min(pinned.get(k), st.size);
  }
  const range = /bytes=(\d*)-(\d*)/.exec(req.headers.range || '');
  const final = job?.status === 'done';
  const head = { 'content-type': 'audio/mpeg', 'accept-ranges': 'bytes', 'cache-control': final ? 'private, max-age=31536000, immutable' : 'no-store' };
  if (range) {
    const start = range[1] ? +range[1] : Math.max(0, st.size - +range[2]);
    if (start >= st.size) { res.writeHead(416, { ...head, 'content-range': `bytes */${st.size}` }); return res.end(); }
    const end = range[1] && range[2] ? Math.min(+range[2], st.size - 1) : st.size - 1;
    res.writeHead(206, { ...head, 'content-range': `bytes ${start}-${end}/${st.size}`, 'content-length': end - start + 1 });
    return fs.createReadStream(f, { start, end }).pipe(res);
  }
  res.writeHead(200, { ...head, 'content-length': st.size });
  fs.createReadStream(f).pipe(res);
}

// /api/listen/... Returns true when it answered.
export async function handle(req, res, p, { send, readJson }) {
  if (p === '/api/listen/voices') return send(res, 200, { voices: await voices() }), true;
  let m;
  if ((m = p.match(/^\/api\/listen\/voices\/([a-z]{2}_[a-z]+)\.mp3$/))) {
    const f = await sampleFile(m[1]);
    if (!f) return send(res, 404, { error: 'No such voice' }), true;
    res.writeHead(200, { 'content-type': 'audio/mpeg', 'cache-control': 'private, max-age=2592000' });
    fs.createReadStream(f).pipe(res); return true;
  }
  if ((m = p.match(/^\/api\/listen\/item\/([^/]+)$/)) && req.method === 'GET') {
    const id = decodeURIComponent(m[1]), j = forItem(id);
    return send(res, 200, { job: j ? pub(j) : null, more: j ? await hasMore(j) : false, voices: voicesFor(id), sec_per_segment: secPerSeg }), true;
  }
  if (p === '/api/listen/jobs' && req.method === 'GET') return send(res, 200, { jobs: listJobs().slice(0, 60) }), true;
  if (p === '/api/listen/jobs' && req.method === 'POST') {
    const b = await readJson(req, 20_000);
    const voice = await pickVoice(b.voice);
    const from = b.from_job && jobs.get(String(b.from_job));
    const itemId = from ? from.shelf_id : String(b.item_id || '');
    const it = itemId && await db.getItem(itemId);
    if (!it && !from) return send(res, 404, { error: 'Not on your shelf' }), true;
    const text = it ? itemText(it) : from.text;
    if (!text.trim()) return send(res, 400, { error: 'No saved text to read aloud yet.' }), true;
    // Another voice is a second copy. The old one stays, so switching back is instant; if it was unfinished it waits its turn.
    const job = createJob({ title: it ? it.title : from.title, text, voice, shelf_id: itemId, prio: 1 });
    return send(res, 200, { job: pub(job) }), true;
  }
  if ((m = p.match(/^\/api\/listen\/jobs\/([a-f0-9]{16})$/))) {
    const j = jobs.get(m[1]); if (!j) return send(res, 404, { error: 'Not found' }), true;
    if (req.method === 'DELETE') { await removeJob(j); return send(res, 200, { ok: true }), true; }
    const more = new URL(req.url, 'http://x').searchParams.has('more') ? await hasMore(j) : undefined;
    return send(res, 200, { job: pub(j), more, blocks: j.blocks, segments: j.segments.map(s => ({ para: s.para, from: s.from, len: s.text.length, start: s.start, end: s.end })) }), true;
  }
  if ((m = p.match(/^\/api\/listen\/jobs\/([a-f0-9]{16})\/(stop|open)$/)) && req.method === 'POST') {
    const j = jobs.get(m[1]); if (!j) return send(res, 404, { error: 'Not found' }), true;
    if (m[2] === 'stop') await stopJob(j); else openJob(j);
    return send(res, 200, { job: pub(j) }), true;
  }
  return false;
}
