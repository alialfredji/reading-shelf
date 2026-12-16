// Listen engine against a fake voice server and the real ffmpeg.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { toSegments } from '../server/text.mjs';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'listen-'));
let fake, calls = 0, slow = 0;
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function until(fn, ms = 15000) { const t = Date.now(); while (!fn()) { if (Date.now() - t > ms) throw new Error('timed out'); await sleep(50); } }

let L;
const rows = [];
const fakeDb = { getSettings: async () => ({ listenVoice: 'af_heart' }), pool: { query: async () => ({ rows }) }, getItem: async () => null };

before(async () => {
  fake = http.createServer((req, res) => {
    if (req.url === '/v1/audio/voices') return res.end(JSON.stringify({ voices: ['af_heart', 'bf_emma', 'zz_other'] }));
    calls++;
    let body = ''; req.on('data', d => body += d); req.on('end', () => setTimeout(() => res.end(Buffer.alloc(24000 * 2 * 0.4)), slow));
  });
  await new Promise(r => fake.listen(0, '127.0.0.1', r));
  process.env.TTS_URL = `http://127.0.0.1:${fake.address().port}`;
  process.env.AUDIO_DIR = dir;
  L = await import('../server/listen.mjs');
  await L.init(fakeDb);
});
after(() => { fake.close(); fs.rmSync(dir, { recursive: true, force: true }); });

test('splits markdown into sentences to speak', () => {
  const { blocks, segs } = toSegments('# Title\n\nFirst one. Second one here, with more words!\n\n- a list item\n\n```\ncode is skipped\n```\nSee [the link](https://x.com) & more.');
  assert.deepEqual(blocks.map(b => b.kind), ['h', 'p', 'li', 'p']);
  assert.equal(segs[0].speak, 'Title.');
  assert.ok(!segs.some(s => /code is skipped/.test(s.text)));
  assert.ok(segs.some(s => s.speak.includes('the link and more')));
});

test('makes one mp3 with sentence timings', async () => {
  const j = L.createJob({ title: 'T', text: 'One sentence here. Another sentence there. A third one to end.', voice: 'af_heart', shelf_id: 'item-1' });
  await until(() => j.status === 'done');
  assert.ok(fs.statSync(path.join(dir, 'jobs', `${j.id}.mp3`)).size > 1000);
  for (let i = 1; i < j.segments.length; i++) assert.ok(j.segments[i].start >= j.segments[i - 1].end - 0.001);
  assert.equal(L.summary('item-1').status, 'done');
  assert.equal(L.forItem('item-1').id, j.id);
});

test('what Ali asks for goes before what is made ahead', async () => {
  slow = 30;
  const long = Array.from({ length: 40 }, (_, i) => `Sentence number ${i} is here.`).join(' ');
  const ahead = L.createJob({ title: 'Ahead', text: long, voice: 'af_heart', shelf_id: 'item-2', prio: 0 });
  await until(() => ahead.done > 2);
  const mine = L.createJob({ title: 'Mine', text: 'Short one. Done soon.', voice: 'af_heart', shelf_id: 'item-3' });
  await until(() => mine.status === 'done');
  assert.ok(ahead.status !== 'done', 'the ahead job waited');
  await until(() => ahead.status === 'done', 30000);
  slow = 0;
});

test('stop keeps what was made; remove deletes it', async () => {
  slow = 40;
  const j = L.createJob({ title: 'S', text: Array.from({ length: 30 }, (_, i) => `Line ${i} goes here.`).join(' '), voice: 'bf_emma', shelf_id: 'item-4' });
  await until(() => j.done > 2);
  await L.stopJob(j);
  assert.equal(j.status, 'stopped');
  assert.ok(fs.existsSync(path.join(dir, 'jobs', `${j.id}.mp3`)));
  await L.removeJob(j);
  assert.ok(!fs.existsSync(path.join(dir, 'jobs', `${j.id}.mp3`)));
  assert.equal(L.forItem('item-4'), null);
  slow = 0;
});

test('makes audio ahead once per new item', async () => {
  rows.push({ id: 'new-1', title: 'New digest', body_md: 'Today in short. Nothing else.' });
  await L.sweep();
  const j = L.forItem('new-1');
  assert.ok(j && !j.prio, 'made ahead with low priority');
  await until(() => j.status === 'done');
  await L.removeJob(j);
  await L.sweep();
  assert.equal(L.forItem('new-1'), null, 'removed audio is not made again');
});

test('only known voices', async () => {
  assert.equal(await L.pickVoice('bf_emma'), 'bf_emma');
  assert.equal(await L.pickVoice('nope'), 'af_heart');
  assert.deepEqual(await L.voices(), ['af_heart', 'bf_emma']);
});

test('a second voice is a second copy; the first one stays', async () => {
  const text = 'Voice one here. Voice two here.';
  const a = L.createJob({ title: 'V', text, voice: 'af_heart', shelf_id: 'item-v' });
  await until(() => a.status === 'done');
  const b = L.createJob({ title: 'V', text, voice: 'bf_emma', shelf_id: 'item-v' });
  await until(() => b.status === 'done');
  assert.deepEqual(L.voicesFor('item-v').map(v => v.voice), ['bf_emma', 'af_heart']);
  assert.equal(L.forItem('item-v').id, b.id, 'the last used voice opens');
  assert.equal(L.createJob({ title: 'V', text, voice: 'af_heart', shelf_id: 'item-v' }).status, 'done', 'switching back is instant');
});

test('a sample per known voice', async () => {
  const f = await L.sampleFile('bf_emma');
  assert.ok(fs.statSync(f).size > 500);
  assert.ok(!fs.existsSync(f + '.part'));
  assert.equal(await L.sampleFile('zz_other'), null);
});

test('long items are read to the end', () => {
  const long = 'Word '.repeat(40_000);   // 200,000 characters, past the old 120,000 cut
  assert.equal(L.itemText({ body_md: long }).length, long.length);
});

test('the rest of a text continues the audio already made', async () => {
  const part = Array.from({ length: 8 }, (_, i) => `Part one sentence ${i}.`).join(' ');
  const rest = Array.from({ length: 4 }, (_, i) => `Part two sentence ${i}.`).join(' ');
  const a = L.createJob({ title: 'Book', text: part, voice: 'af_heart', shelf_id: 'item-c' });
  await until(() => a.status === 'done');
  const before = calls;
  const b = L.createJob({ title: 'Book', text: `${part}\n\n${rest}`, voice: 'af_heart', shelf_id: 'item-c' });
  await until(() => b.status === 'done');
  assert.equal(b.extends, a.id);
  assert.ok(calls - before <= 6, `only the new part is spoken (${calls - before} calls)`);
  for (let i = 1; i < b.segments.length; i++) assert.ok(b.segments[i].start >= b.segments[i - 1].end - 0.001);
  for (let i = 0; i < 6; i++) assert.equal(b.segments[i].start, a.segments[i].start, 'reused sentences keep their times');
  // the file is as long as the timings say
  const { execFileSync } = await import('node:child_process');
  const dur = +execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', path.join(dir, 'jobs', `${b.id}.mp3`)]).toString();
  assert.ok(Math.abs(dur - b.audioSec) < 0.2, `duration ${dur} vs ${b.audioSec}`);
  await until(() => !L.getJob(a.id));
  assert.equal(L.forItem('item-c').id, b.id, 'one copy per voice');
});
