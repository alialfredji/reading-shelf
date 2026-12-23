'use strict';
/* Listen mode for the reader. Ported from listen-lab.
   One <audio> element for the whole item, so it keeps playing with the phone locked.
   Reading and listening are one thing: the text is always the normal page, the player lives in the reader's top bar,
   the spoken sentence is lit over the text, and both share one spot: where you stopped reading is where the voice
   starts, and where the voice is, is where the page opens next time.
   Away from the reader a mini bar shows what plays.
   Uses helpers from app.js: $, esc, icon, api, toast, openSheet, closeSheet, settings, saveSettings, byId, reader, mins. */
const Listen = (() => {
  const audio = $('audio');
  // Ali sees the name only, never the code.
  const VOICES = {
    af_heart: 'Heart', af_bella: 'Bella', af_nicole: 'Nicole', af_sarah: 'Sarah', af_aoede: 'Aoede',
    am_michael: 'Michael', am_fenrir: 'Fenrir', am_puck: 'Puck', bf_emma: 'Emma', bf_isabella: 'Isabella',
    bm_george: 'George', bm_fable: 'Fable',
  };
  const SPEEDS = [0.8, 1, 1.15, 1.3, 1.5, 1.75, 2, 2.5];
  const LP = {
    play: '<path d="M7 4v16l13-8z" fill="currentColor" stroke="none"/>',
    pause: '<rect x="6" y="4" width="4" height="16" rx="1" fill="currentColor" stroke="none"/><rect x="14" y="4" width="4" height="16" rx="1" fill="currentColor" stroke="none"/>',
    voice: '<path d="M2 10v3M6 6v11M10 3v18M14 8v7M18 5v13M22 10v3"/>',
    check: '<path d="M20 6 9 17l-5-5"/>', up: '<path d="m18 15-6-6-6 6"/>', down: '<path d="m6 9 6 6 6-6"/>',
  };
  const ic = (n, c = 'i') => `<svg class="${c}" viewBox="0 0 24 24" aria-hidden="true">${LP[n]}</svg>`;
  const fmt = s => { s = Math.max(0, Math.floor(s || 0)); const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, x = String(s % 60).padStart(2, '0'); return h ? `${h}:${String(m).padStart(2, '0')}:${x}` : `${m}:${x}`; };
  const vname = v => VOICES[v] || (v ? v.replace(/^[a-z]{2}_/, '').replace(/^./, c => c.toUpperCase()) : '');
  const store = { get: (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } }, set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} } };
  // The voice new audio gets unless Ali picks another one. Changed only in Settings; picking a voice for one item leaves it alone.
  const defaultVoice = () => settings.listenVoice || 'af_heart';
  const speed = () => +settings.listenSpeed || 1;

  let job = null, segs = [], blocks = [], ranges = [], idx = [];   // ranges[i]: where sentence i sits in the page text
  let more = false;                // the saved text goes on past the end of this audio
  let restRange = null;            // that part of the page, drawn faint
  let view = null;                 // { itemId, el, it } while the reader shows an item
  let srcVersion = null;           // segments made when the current src was loaded, or 'final'
  let waiting = false;             // played everything made so far
  let pendingSeek = null, wantPlay = false;
  let current = -1, follow = true, poll = null, seeking = false;
  let makeVoice = null;            // the voice chosen in the "make audio" sheet

  const growing = j => ['queued', 'rendering', 'paused'].includes(j.status);
  const pct = j => Math.round(100 * j.done_segments / Math.max(1, j.total_segments));
  const nth = n => n === 1 ? 'next' : n === 2 ? '2nd in line' : n === 3 ? '3rd in line' : `${n}th in line`;
  const waitMin = s => s < 90 ? 'under 2 min' : `~${Math.round(s / 60)} min`;
  const ready = i => segs[i] && segs[i].end != null;
  const viewing = () => !!(view && job && view.itemId === job.item_id);
  const posKey = id => 'lpos:' + id;
  function stateOf(j) {
    if (j.status === 'done') return { tag: 'Ready', cls: 'ok', detail: `${fmt(j.audio_seconds)}, ${vname(j.voice)}` };
    if (j.status === 'rendering') return { tag: `Making ${pct(j)}%`, cls: 'live', detail: `${fmt(j.ready_seconds)} ready to play` };
    if (j.status === 'paused' || j.status === 'queued')
      return { tag: 'Waiting', cls: 'wait', detail: `${nth(Math.max(1, j.queue_position - 1))}, starts in ${waitMin(j.wait_seconds)}${j.status === 'paused' ? `, ${pct(j)}% made` : ''}` };
    if (j.status === 'stopped') return { tag: 'Stopped', cls: 'wait', detail: `at ${pct(j)}%, ${fmt(j.ready_seconds)} can be played` };
    return { tag: 'Failed', cls: 'bad', detail: j.error || 'Something went wrong' };
  }
  function total() {
    if (!job) return 0;
    if (!growing(job)) return job.audio_seconds || 0;
    return job.done_segments ? job.ready_seconds / job.done_segments * job.total_segments : 0;
  }

  /* ---------- reader ---------- */
  // Called when the reader shows an item. Never starts making audio by itself.
  function show(it, el) {
    view = { itemId: it.id, el, it };
    paintBar();
    if (viewing()) indexView();
  }
  // The Listen button in the reader bar.
  async function start() {
    if (!view) return;
    const it = view.it;
    let r;
    try { r = await api('GET', '/api/listen/item/' + encodeURIComponent(it.id)); } catch (e) { toast(`Could not load the audio. ${e.message}`); return; }
    if (!view || view.itemId !== it.id) return;
    if (r.job) return openJob(r.job.id, { play: true, fromScreen: true });
    makeSheet(it, r.voices || []);
  }

  /* ---------- make audio: pick the voice first ---------- */
  function makeSheet(it, made = []) {
    const words = String(it.body_md || '').split(/\s+/).filter(Boolean).length;
    if (!words) return openSheet('listen', 'Listen', `<p class="hint">There is no saved text to read aloud yet.</p>`);
    makeVoice = made[0]?.voice || defaultVoice();
    const listenMin = Math.max(1, Math.round(words / 160));
    const f = scrolled();
    const mid = f > 0.05 ? Math.max(1, Math.round(listenMin * f / 1.8)) : 0;
    const when = mid ? `It plays from where you are reading once that part is made, in about ${mins(mid)}.`
      : `It starts in a few seconds and plays while the rest is made.`;
    const playing = job && !audio.paused ? `<p class="hint">This stops “${esc(job.title)}”.</p>` : '';
    openSheet('listen', 'Listen', `<p class="lead">About <b>${mins(listenMin)}</b> of listening. ${when}</p>${playing}
      <div class="flabel" style="margin-top:18px">Voice</div><div class="list" id="lVoices"></div>`,
      `${mid ? `<button class="btn ghost" data-lmake="${esc(it.id)}" data-ltop style="flex:1">From the top</button>` : ''}
       <button class="btn primary block" data-lmake="${esc(it.id)}" id="lMakeBtn" style="flex:2">${ic('play', 'i sm')}<span>Make audio in ${esc(vname(makeVoice))}</span></button>`);
    sheetMode = 'make';
    voiceRows({ list: Object.keys(VOICES), made, cur: () => makeVoice, mark: defaultVoice() });
    refreshVoiceList(it.id, made);
  }

  // Voice rows: play a sample, tap the name to choose. Used by the make sheet and the voice sheet.
  let rowsCfg = null;
  function voiceRows(cfg) { rowsCfg = cfg; fetchSamples(cfg.list); paintRows(); }
  function paintRows() {
    const el = $('lVoices'); if (!el || !rowsCfg) return;
    const { list, made, cur, mark } = rowsCfg;
    el.innerHTML = list.map(v => {
      const m = made.find(x => x.voice === v);
      const tag = !m ? '' : m.status === 'done' ? '<span class="tag ok">Ready</span>' : growing(m) ? `<span class="tag live">Making ${m.pct}%</span>` : '';
      const on = v === cur();
      return `<div class="vrow${on ? ' on' : ''}"><button class="iconbtn" data-lsample="${v}" aria-label="Hear ${esc(vname(v))}">${ic('play', 'i sm')}</button>
        <button class="pick" data-lvoice="${v}" aria-pressed="${on}"><b>${esc(vname(v))}</b>${v === mark ? '<span class="vdef">default</span>' : ''}${tag}<span class="radio">${on ? ic('check', 'i sm') : ''}</span></button></div>`;
    }).join('');
  }
  async function refreshVoiceList(itemId, made) {
    const [vs, it] = await Promise.all([api('GET', '/api/listen/voices').catch(() => null),
      itemId && !made ? api('GET', '/api/listen/item/' + encodeURIComponent(itemId)).catch(() => null) : null]);
    if (!rowsCfg) return;
    if (vs) { rowsCfg.list = rowsCfg.list.filter(v => vs.voices.includes(v)).concat(vs.voices.filter(v => !VOICES[v])); fetchSamples(rowsCfg.list); }
    if (it) rowsCfg.made = it.voices || [];
    paintRows();
  }

  const scrolled = () => { const m = reader.scrollHeight - reader.clientHeight; return reader.scrollTop < 60 || m <= 0 ? 0 : reader.scrollTop / m; };
  function leave() { view = null; ranges = []; idx = []; restRange = null; current = -1; paintHL(); paintBar(); }

  // Find each spoken sentence in the page text. Letters and digits only, so markdown, links and spacing do not matter.
  // A sentence is looked for near the last one found, so a short line that repeats later ("Why?") never pulls the
  // whole read-along ahead.
  const LN = /[\p{L}\p{N}]/u;
  const nz = t => { let o = ''; for (const c of String(t || '')) if (LN.test(c)) o += c.toLowerCase(); return o; };
  const NEAR = 6000;
  function mapRanges(root) {
    const tw = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, { acceptNode: n => n.parentElement.closest('pre, script, style') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT });
    let norm = ''; const nodes = [], offs = [], ends = [];
    let lastNode = null, lastEnd = 0;
    for (let n; (n = tw.nextNode());) {
      const t = n.data; let o = 0;
      for (const c of t) {
        if (LN.test(c)) { const l = c.toLowerCase(); norm += l; for (let k = 0; k < l.length; k++) { nodes.push(n); offs.push(o); ends.push(o + c.length); } }
        o += c.length;
      }
      lastNode = n; lastEnd = t.length;
    }
    const out = []; let cur = 0;
    for (const sg of segs) {
      const key = nz(blocks[sg.para]?.text.slice(sg.from, sg.from + sg.len));
      let a = key ? norm.indexOf(key, cur) : -1;
      if (a - cur > NEAR) a = -1;
      if (a < 0 && key.length > 24) { a = norm.indexOf(key.slice(0, 24), cur); if (a - cur > NEAR) a = -1; }
      if (a < 0) { out.push(null); continue; }
      const b = Math.min(norm.length, a + key.length) - 1;
      const r = document.createRange(); r.setStart(nodes[a], offs[a]); r.setEnd(nodes[b], ends[b]);
      out.push(r); cur = a + key.length;
    }
    // The page text after the last sentence with audio.
    const lastR = [...out].reverse().find(Boolean);
    restRange = null;
    if (lastR && lastNode && cur < norm.length - 1) { restRange = document.createRange(); restRange.setStart(lastR.endContainer, lastR.endOffset); restRange.setEnd(lastNode, lastEnd); }
    return out;
  }
  function mapView() {
    const prose = view.el.querySelector('.prose');
    ranges = prose ? mapRanges(prose) : [];
    idx = ranges.map((r, i) => r ? i : -1).filter(i => i >= 0);
  }
  function indexView(map = true) {
    if (map) mapView();
    current = -1; waitSig = '';
    update();
    requestAnimationFrame(() => pendingSeek?.seg != null ? scrollToSeg(pendingSeek.seg, true) : scrollToCurrent(true));
  }
  // The highlight: the spoken sentence, and the part not made yet. Drawn over the text, so the page is untouched.
  const HL = !!(window.CSS && CSS.highlights && window.Highlight);
  let waitSig = '';
  function paintHL() {
    if (!HL) return;
    const r = viewing() && ranges[current];
    if (r) CSS.highlights.set('lnow', new Highlight(r)); else CSS.highlights.delete('lnow');
    const sig = viewing() && job ? `${job.id}:${job.done_segments}:${job.status}:${more}` : '';
    if (sig === waitSig) return; waitSig = sig;
    const wait = sig ? ranges.filter((r, i) => r && !ready(i)) : [];
    if (sig && more && restRange) wait.push(restRange);
    if (wait.length) CSS.highlights.set('lwait', new Highlight(...wait)); else CSS.highlights.delete('lwait');
  }
  const topEdge = () => $('rBar').getBoundingClientRect().bottom;
  const rectOf = i => ranges[i] ? ranges[i].getBoundingClientRect() : null;
  const onScreen = i => { const r = rectOf(i); return !!r && r.bottom > topEdge() && r.top < innerHeight - 16; };
  // First sentence on screen: where "play" starts when you read on without the voice.
  function firstOnScreen() {
    if (!idx.length) return null;
    const top = topEdge() + 4; let lo = 0, hi = idx.length - 1, ans = null;
    while (lo <= hi) { const m = (lo + hi) >> 1; if (rectOf(idx[m]).bottom > top) { ans = idx[m]; hi = m - 1; } else lo = m + 1; }
    return ans;
  }
  // The sentence under a tap, or 'rest' for text past the end of the audio.
  function segAtPoint(x, y) {
    let n, o;
    if (document.caretPositionFromPoint) { const p = document.caretPositionFromPoint(x, y); n = p?.offsetNode; o = p?.offset; }
    else if (document.caretRangeFromPoint) { const r = document.caretRangeFromPoint(x, y); n = r?.startContainer; o = r?.startOffset; }
    if (!n || !idx.length) return null;
    try { if (more && restRange && restRange.comparePoint(n, o) === 0 && ranges[idx[idx.length - 1]].comparePoint(n, o) > 0) return 'rest'; } catch {}
    let lo = 0, hi = idx.length - 1, ans = null;
    while (lo <= hi) {
      const m = (lo + hi) >> 1; let c;
      try { c = ranges[idx[m]].comparePoint(n, o); } catch { return null; }
      if (c === 0) return idx[m];
      if (c > 0) { ans = idx[m]; lo = m + 1; } else hi = m - 1;
    }
    return ans;
  }

  /* ---------- one shared spot ---------- */
  // Where the voice is, as the same number the reader keeps for scrolling: the scroll position that puts
  // the spoken sentence at the top. Away from the page, the share of the text read so far.
  function spotFraction() {
    if (viewing() && current >= 0 && ranges[current]) {
      const max = reader.scrollHeight - reader.clientHeight; if (max <= 0) return null;
      const y = reader.scrollTop + rectOf(current).top - topEdge() - 12;
      return Math.min(1, Math.max(0, y / max));
    }
    const i = segAt(audio.currentTime || 0), sg = segs[i]; if (!sg) return null;
    let before = 0, all = 0;
    blocks.forEach((b, k) => { all += b.text.length; if (k < sg.para) before += b.text.length; });
    return all ? Math.min(1, (before + sg.from) / all) : null;
  }
  const playing = () => !!(job && !audio.paused);

  /* ---------- jobs ---------- */
  async function openJob(id, { seekSeg = null, seekT = null, play = false, fromScreen = false, pre = null } = {}) {
    clearInterval(poll);
    // keep the place in what you leave; the pause event comes too late for that
    if (job && !audio.ended && audio.currentTime > 2) { store.set(posKey(job.id), audio.currentTime); saveSpot(); }
    if (!pre) { audio.pause(); audio.removeAttribute('src'); audio.load(); }
    srcVersion = null; waiting = false; current = -1; follow = true;
    let b = pre;   // the next chapter is fetched before it is needed, so nothing waits here
    if (!b) try { b = await api('GET', '/api/listen/jobs/' + id + '?more=1'); } catch (e) { toast(e.message); return; }
    if (growing(b.job)) api('POST', `/api/listen/jobs/${id}/open`).then(r => { if (job && job.id === id) { job = r.job; update(); } }).catch(() => {});   // what you open is made first
    job = b.job; segs = b.segments; blocks = b.blocks; more = !!b.more;
    // audio that continues an older copy keeps that copy's spot
    if (job.continues && store.get(posKey(id), null) == null) store.set(posKey(id), store.get(posKey(job.continues), 0));
    if (viewing()) mapView();
    let past = false;
    if (seekSeg == null && seekT == null && fromScreen && viewing() && scrolled() > 0) {
      // The page is the spot: keep the exact second if that sentence is on screen, else start from the top of the screen.
      const pos = store.get(posKey(id), 0);
      if (!(pos > 1 && segs[segAt(pos)] && onScreen(segAt(pos)))) {
        seekSeg = firstOnScreen();
        // You are reading past the end of the audio: never jump back to the start, offer the rest instead.
        if (seekSeg == null && more) { past = true; play = false; seekT = pos > 1 ? pos : null; }
      }
    }
    if (seekT != null) pendingSeek = { t: seekT, play };
    else if (seekSeg != null) pendingSeek = { t: segs[seekSeg]?.start ?? null, seg: seekSeg, play };
    else { const pos = spotOf(job); pendingSeek = pos > 1 ? { t: pos, play } : pre ? { t: 0, play } : null; }   // with pre the old file is still loaded, so its time must not carry over
    wantPlay = play && !pendingSeek;
    paintBar();
    if (viewing()) indexView(false); else update();
    if (growing(job)) poll = setInterval(refresh, 2500);
    mediaSession();
    if (past) toast('No audio for this part yet', makeRest, 'Make the rest');
  }
  // Where a chapter goes on. The second kept on this device, unless the shelf knows a clearly different place
  // (read further with your eyes, or listened on another device).
  function spotOf(j) {
    const pos = store.get(posKey(j.id), 0), it = byId(j.item_id);
    if (!Books.isCh(it) || j.status !== 'done' || !j.audio_seconds) return pos;
    if (it.status === 'read') return 0;
    const p = it.progress || 0;
    return Math.abs(pos / j.audio_seconds - p) > 0.08 ? (p > 0.98 ? 0 : p * j.audio_seconds) : pos;
  }
  // Play an item from the shelf or the book page, without opening the reader.
  async function playItem(id) {
    try {
      const r = await api('GET', '/api/listen/item/' + encodeURIComponent(id));
      if (r.job) await openJob(r.job.id, { play: true }); else await make(id, true, job?.voice || defaultVoice());
    } catch (e) { toast(`Could not play this. ${e.message}`); }
  }
  // The next chapter, fetched a minute before this one ends (and made, if it has no audio yet). A locked phone only
  // lets the sound go on if the next file starts at once, so nothing may be left to load at that moment.
  let nextUp = null, nextFor = null;
  async function prepareNext() {
    const it = byId(job.item_id), n = Books.isCh(it) && Books.nextAfter(it);
    if (!n || nextFor === job.id + n.id) return;
    const key = nextFor = job.id + n.id; nextUp = null;
    try {
      let j = (await api('GET', '/api/listen/item/' + encodeURIComponent(n.id))).job;
      if (!j) j = (await api('POST', '/api/listen/jobs', { item_id: n.id, voice: job.voice })).job;
      const b = await api('GET', `/api/listen/jobs/${j.id}?more=1`);
      if (nextFor === key) nextUp = { item: n.id, b };
    } catch { nextFor = null; }
  }
  function goOn() {
    const from = job.item_id, inReader = viewing(), next = Books.heard(from);
    if (!next) { if (!inReader) close(); render(); return; }
    const pre = nextUp && nextUp.item === next.id && nextUp.b.job.audio ? nextUp.b : null; nextUp = null; nextFor = null;
    if (pre) { openJob(pre.job.id, { play: true, pre }); if (audio.getAttribute('src')) audio.play().catch(() => {}); }
    else playItem(next.id);
    if (inReader) location.hash = 'read/' + encodeURIComponent(next.id); else if (!S.readId) render();
  }
  async function make(itemId, fromTop, voice = makeVoice || defaultVoice()) {
    const it = byId(itemId);
    try {
      const { job: j } = await api('POST', '/api/listen/jobs', { item_id: itemId, voice });
      if (it) it.listen = { job: j.id, status: j.status, voice: j.voice, pct: 0, seconds: 0 };
      closeSheet();
      await openJob(j.id, { play: true, fromScreen: !fromTop });
      if (j.status !== 'done') toast('Making the audio. It plays as soon as the first part is ready.');
    } catch (e) { toast(e.message); }
  }
  // The audio stops before the text does: make the rest in the same voice. What is made is kept, so it carries on at once.
  async function makeRest() {
    if (!job) return;
    const at = audio.currentTime, wasPlaying = !audio.paused, itemId = job.item_id;
    // Reading past the audio: the new audio starts where you read, as soon as that part is made.
    const fromScreen = viewing() && !wasPlaying && !(current >= 0 && onScreen(current));
    try {
      const { job: j } = await api('POST', '/api/listen/jobs', { item_id: itemId, voice: job.voice });
      const it = byId(itemId); if (it) it.listen = { job: j.id, status: j.status, voice: j.voice, pct: 0, seconds: 0 };
      store.set(posKey(j.id), at);
      if (fromScreen) { await openJob(j.id, { fromScreen: true, play: true }); toast('Making the rest. It plays from here once this part is made.'); }
      else { await openJob(j.id, { seekT: at > 1 ? at : null, play: wasPlaying }); toast('Making the rest. What you had keeps playing.'); }
    } catch (e) { toast(e.message); }
  }
  async function refresh() {
    if (!job) return;
    try {
      const b = await api('GET', '/api/listen/jobs/' + job.id);
      // the job started over (server restart or "Start again"): reload everything
      if (srcVersion != null && srcVersion !== 'final' && b.job.done_segments < srcVersion) { openJob(job.id, { play: !audio.paused }); return; }
      job = b.job;
      b.segments.forEach((s, i) => { if (segs[i]) { segs[i].start = s.start; segs[i].end = s.end; } });
      const it = byId(job.item_id); if (it) it.listen = { job: job.id, status: job.status, voice: job.voice, pct: pct(job), seconds: Math.round(job.audio_seconds) };
      if (!growing(job)) { clearInterval(poll); more = !!(await api('GET', `/api/listen/jobs/${job.id}?more=1`).catch(() => ({}))).more; }
      update();
    } catch {}
  }
  function close(keep = true) {
    clearInterval(poll);
    if (job && keep && !audio.ended && audio.currentTime > 2) { store.set(posKey(job.id), audio.currentTime); saveSpot(); }
    audio.pause(); audio.removeAttribute('src'); audio.load();
    job = null; segs = []; blocks = []; ranges = []; idx = []; restRange = null; more = false; current = -1; srcVersion = null; pendingSeek = null;
    paintHL(); paintBar();
  }

  /* ---------- player ---------- */
  function paintBar() {
    const has = !!job, full = has && viewing();
    document.body.classList.toggle('pl-full', full);
    document.body.classList.toggle('pl-on', has);
    $('player').hidden = !has || full;          // the mini bar, away from the item that plays
    $('rPlayer').hidden = !full;                // the controls in the reader bar
    $('rListen').hidden = full || !view;
    if (view) { const l = byId(view.itemId)?.listen; $('rListen').classList.toggle('has', !!(l && l.status === 'done')); }
    if (!full) $('lFollow').hidden = true;
    if (has) { const it = byId(job.item_id); $('plTitle').textContent = Books.isCh(it) ? Books.chName(it) : job.title; $('plVoiceName').textContent = vname(job.voice); $('plSpeed').textContent = `${speed()}×`; }
    setBar();
  }
  function update() {
    if (!job) return;
    paintHL();
    const S = stateOf(job);
    const st = $('lStatus');
    let html = '';
    if (job.status !== 'done') {
      const actions = growing(job) ? '<button class="chip small" data-lact="stop">Stop making</button>' : '<button class="chip small" data-lact="again">Start again</button>';
      html = `<span class="tag ${S.cls}">${S.tag}</span><span class="detail">${esc(S.detail)}</span><span class="acts">${actions}</span>`;
    } else if (more) {
      html = `<span class="detail">The audio ends before the text does.</span><span class="acts"><button class="chip small" data-lact="rest">Make the rest</button></span>`;
    }
    st.hidden = !html;
    if (st.dataset.html !== html) { st.innerHTML = html; st.dataset.html = html; }
    const T = total();
    $('tTotal').textContent = (growing(job) ? '~' : '') + fmt(T);
    $('readybar').style.width = T ? `${Math.min(100, 100 * (job.ready_seconds || 0) / T)}%` : '0';
    $('tMsg').textContent = waiting ? 'Waiting for the next part…' : '';
    if (job.status !== 'done') $('plSub').textContent = S.tag;

    // a spot we are waiting for (voice switch, or resume) is now ready
    if (pendingSeek) {
      if (pendingSeek.t == null && ready(pendingSeek.seg)) pendingSeek.t = segs[pendingSeek.seg].start;
      if (pendingSeek.t != null && job.audio && (!growing(job) || job.ready_seconds > pendingSeek.t + 1)) {
        const p = pendingSeek; pendingSeek = null; loadSrc(p.t, !!p.play); tick(); return;
      }
      if (job.audio) $('tMsg').textContent = 'Your spot is not made yet. It plays when it is.';
      tick(); return;
    }
    // first audio, more audio, or the final file
    if (job.audio && srcVersion == null) loadSrc();
    else if (waiting && (!growing(job) || job.done_segments > srcVersion + 1)) { waiting = false; loadSrc(audio.currentTime, true); }
    else if (!growing(job) && job.audio && srcVersion !== 'final' && audio.paused && !wantPlay) loadSrc(audio.currentTime);
    tick();
  }
  let loadTok = 0;
  function loadSrc(at = null, play = null, fresh = false) {
    const final = !growing(job);
    const v = final ? 'final' : job.done_segments;
    const wasPlaying = play ?? (!audio.paused || wantPlay);
    const t = at ?? (audio.currentTime || 0);
    const tok = ++loadTok;
    srcVersion = v;
    audio.src = `${job.audio}?v=${v}${fresh ? `&r=${Date.now()}` : ''}`;
    audio.addEventListener('loadedmetadata', () => {
      if (tok !== loadTok) return;   // an older load that never finished
      audio.playbackRate = speed(); audio.defaultPlaybackRate = speed();
      const maxT = (audio.duration || 0) - 0.3;
      if (t > 0) audio.currentTime = final ? t : Math.min(t, Math.max(0, maxT));
      if (wasPlaying) audio.play().catch(() => {});
      wantPlay = false;
    }, { once: true });
    audio.load();
  }

  /* ---------- playback ---------- */
  function seekTo(t) {
    if (!job) return;
    const maxT = (audio.duration || 0) - 0.3;
    if (srcVersion === 'final' || t <= maxT) { audio.currentTime = Math.max(0, t); tick(); return; }
    if (job.ready_seconds && t < job.ready_seconds - 0.5) { loadSrc(t, !audio.paused); return; }
    toast('That part is not made yet');
  }
  function playSeg(i) { if (!ready(i)) return toast('That part is not made yet'); follow = true; $('lFollow').hidden = true; current = i; paintHL(); seekTo(segs[i].start + 0.01); if (audio.paused) resume(); }

  /* ---------- play that survives the lock screen ----------
     iPhone can drop the audio of a page that sat paused in the background. Then play() does nothing or fails.
     So: if the file is gone or play does not move the time within 4 s, load the file again at the same spot and play. */
  let intent = false, reloads = 0, reloadAt = 0, wd = null;
  const lost = () => !!audio.error || audio.readyState === 0 || audio.networkState === 3;
  const lastPos = () => audio.currentTime || store.get(posKey(job.id), 0);
  function reload(play) {
    if (!job || !job.audio || reloads >= 3) return;
    reloads++; reloadAt = lastPos();
    loadSrc(reloadAt, play, true);
  }
  function resume() {
    if (!job) return;
    intent = true;
    audio.playbackRate = speed();
    if (job.audio && audio.getAttribute('src') && lost()) return reload(true);
    const t0 = audio.currentTime;
    audio.play().then(() => {
      clearTimeout(wd);
      wd = setTimeout(() => { if (job && intent && !audio.paused && !waiting && Math.abs(audio.currentTime - t0) < 0.25) reload(true); }, 4000);
    }).catch(e => { if (e.name === 'NotAllowedError') toast('Tap play again'); else reload(true); });
  }
  function hold() { intent = false; clearTimeout(wd); audio.pause(); }
  audio.addEventListener('error', () => { if (job && audio.getAttribute('src')) setTimeout(() => reload(intent), 400); });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && job && audio.getAttribute('src') && audio.paused && lost()) reload(false); });
  function segAt(t) { let lo = 0, hi = segs.length - 1, ans = 0; while (lo <= hi) { const m = (lo + hi) >> 1; if (segs[m].start != null && segs[m].start <= t) { ans = m; lo = m + 1; } else hi = m - 1; } return ans; }
  let shownSec = -1;
  function tick() {
    if (!job) return;
    const t = audio.currentTime || 0, T = total();
    if (Math.floor(t) !== shownSec || seeking) { shownSec = Math.floor(t); $('tNow').textContent = fmt(t); Books.paint();
      const c = byId(job.item_id); if (Books.isCh(c) && job.status === 'done') $('plSub').textContent = `${c.book}, ${Books.left(c.book)}`; }
    if (!seeking) { const p = T ? Math.min(1000, 1000 * t / T) : 0; $('seek').value = p; $('seek').style.setProperty('--p', p / 10 + '%'); }
    $('plMiniBar').style.width = T ? `${Math.min(100, 100 * t / T)}%` : '0';
    const chap = Books.isCh(byId(job.item_id));
    if (job.status === 'done' && !chap) $('plSub').textContent = `${fmt(Math.max(0, (T - t) / speed()))} left`;
    if (segs.length && segs[0].start != null && srcVersion != null && audio.readyState >= 1) {
      const i = segAt(t);
      if (i !== current) { current = i; paintHL(); scrollToCurrent(); }
    }
    // near the end of a growing file: load the longer one
    if (srcVersion !== 'final' && srcVersion != null && !audio.paused && audio.duration && t > audio.duration - 1.5
        && (!growing(job) || job.done_segments > srcVersion)) loadSrc(t, true);
  }
  // The lit sentence follows the voice every frame, not only when the browser reports the time (4 times a second).
  let raf = 0;
  const frame = () => { raf = 0; if (!job || audio.paused) return; tick(); raf = requestAnimationFrame(frame); };
  let lastSave = 0, lastProg = 0;
  audio.addEventListener('timeupdate', () => {
    if (!raf) tick();
    if (!job) return;
    if ('mediaSession' in navigator && audio.duration && isFinite(audio.duration)) {
      const t = audio.currentTime, T = total();
      try { navigator.mediaSession.setPositionState({ duration: Math.max(T, t), playbackRate: speed(), position: Math.min(t, Math.max(T, t)) }); } catch {}
    }
    if (reloads && audio.currentTime > reloadAt + 1) reloads = 0;   // playing again, so allow new tries later
    if (srcVersion === 'final' && audio.duration - audio.currentTime < 90) prepareNext();
    if (Date.now() - lastSave > 4000) { lastSave = Date.now(); store.set(posKey(job.id), audio.currentTime); }
    // Listening moves the same bookmark as reading: progress on the shelf, and "Reading now" after a little while.
    if (Date.now() - lastProg > 15000 && total() > 0 && !audio.paused) saveSpot();
  });
  function saveSpot() {
    lastProg = Date.now();
    const it = byId(job.item_id), f = spotFraction();
    if (f == null || !it || it.status === 'read' || it.status === 'skipped') return;
    const body = { progress: f }; it.progress = f;
    if (settings.autoReading && it.status === 'unread' && audio.currentTime > 20) { body.status = 'reading'; it.status = 'reading'; it.opened_at = new Date().toISOString(); }
    api('PATCH', '/api/items/' + encodeURIComponent(it.id), body).catch(() => {});
  }
  audio.addEventListener('play', () => { audio.playbackRate = speed(); setPlayIcon(true); if (!raf) raf = requestAnimationFrame(frame); if ('mediaSession' in navigator) navigator.mediaSession.playbackState = 'playing'; });
  audio.addEventListener('pause', () => {
    setPlayIcon(false); $('lFollow').hidden = true;
    if (job && audio.currentTime > 0) { store.set(posKey(job.id), audio.currentTime); if (audio.currentTime > 2) saveSpot(); }   // 0 means the file was just swapped
    if ('mediaSession' in navigator) navigator.mediaSession.playbackState = 'paused';
  });
  audio.addEventListener('ended', () => {
    if (srcVersion === 'final') {
      if (more) { toast('That is where the audio ends', makeRest, 'Make the rest'); return; }
      if (job.status === 'done') { store.set(posKey(job.id), 0); if (Books.isCh(byId(job.item_id))) return goOn(); toast('Finished listening'); }
      return;
    }
    if (!growing(job) || job.done_segments > srcVersion) loadSrc(audio.currentTime, true);
    else { waiting = true; update(); }
  });
  function setPlayIcon(on) {
    for (const id of ['plPlay', 'plMiniPlay']) { $(id).innerHTML = ic(on ? 'pause' : 'play'); $(id).setAttribute('aria-label', on ? 'Pause' : 'Play'); }
    Books.paint();
  }
  function toggle() {
    if (!job) return;
    if (!audio.src) { wantPlay = true; toast('Starts as soon as the first audio is ready'); return; }
    if (audio.paused) {
      if (pendingSeek) { pendingSeek.play = true; toast('Plays as soon as your spot is made'); return; }
      // You read on without the voice: it starts from what is on screen.
      if (viewing() && current >= 0 && !onScreen(current)) { const v = firstOnScreen(); if (v != null && ready(v)) { playSeg(v); return; } }
      resume();
    } else hold();
  }
  const step = d => seekTo(Math.max(0, (audio.currentTime || 0) + d));
  const prevSeg = () => { const i = segAt(audio.currentTime); const t = audio.currentTime - (segs[i]?.start || 0); playSeg(t > 1.5 ? i : Math.max(0, i - 1)); };
  const nextSeg = () => playSeg(Math.min(segs.length - 1, segAt(audio.currentTime) + 1));
  $('plPlay').onclick = toggle; $('plMiniPlay').onclick = toggle;
  $('plB15').onclick = () => step(-15); $('plF15').onclick = () => step(15);
  $('plOpen').onclick = () => { if (job) location.hash = 'read/' + encodeURIComponent(job.item_id); };
  $('plClose').onclick = () => close(); $('rListen').onclick = start;
  $('seek').addEventListener('input', e => { seeking = true; const t = e.target.value / 1000 * total(); $('tNow').textContent = fmt(t); e.target.style.setProperty('--p', e.target.value / 10 + '%'); });
  $('seek').addEventListener('change', e => { seeking = false; follow = true; seekTo(e.target.value / 1000 * total()); });

  addEventListener('keydown', e => {
    if (!job || e.metaKey || e.ctrlKey || e.altKey || /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName) || $('sheet').classList.contains('open')) return;
    if (e.code === 'Space') { e.preventDefault(); toggle(); }
    else if (!viewing()) return;
    else if (e.key === 'ArrowLeft') step(-15); else if (e.key === 'ArrowRight') step(15);
    else if (e.key === 'ArrowUp') { e.preventDefault(); prevSeg(); } else if (e.key === 'ArrowDown') { e.preventDefault(); nextSeg(); }
  });

  function mediaSession() {
    if (!('mediaSession' in navigator) || !job) return;
    navigator.mediaSession.metadata = new MediaMetadata({ title: $('plTitle').textContent || job.title, artist: byId(job.item_id)?.book || `Reading shelf, ${vname(job.voice)}`, artwork: [{ src: '/icon-512.png', sizes: '512x512', type: 'image/png' }] });
    const h = { play: resume, pause: hold, seekbackward: d => step(-(d.seekOffset || 15)), seekforward: d => step(d.seekOffset || 15),
      previoustrack: prevSeg, nexttrack: nextSeg, seekto: d => seekTo(d.seekTime) };
    for (const [k, f] of Object.entries(h)) { try { navigator.mediaSession.setActionHandler(k, f); } catch {} }
  }

  /* ---------- reading along ----------
     The page keeps the voice in the upper part of the screen. It moves once the voice passes 60% of the screen,
     so the text does not jump with every sentence. */
  function scrollToCurrent(force) { if (follow || force) scrollToSeg(current, force); }
  function scrollToSeg(i, force) {
    const r = viewing() && rectOf(i); if (!r) return;
    const top = topEdge() + 12, bottom = innerHeight - 24, line = top + (bottom - top) * 0.6;
    if (force || r.top < top || r.bottom > line) { autoScroll = Date.now(); reader.scrollBy({ top: r.top - (top + (bottom - top) * 0.2), behavior: force ? 'auto' : 'smooth' }); }
  }
  let autoScroll = 0, scrollRaf = 0;
  // Scrolling by hand while it plays stops the page from following. Scroll back to the voice and it follows again.
  const userScrolled = () => { if (Date.now() - autoScroll < 900 || !viewing() || audio.paused) return; follow = false; };
  reader.addEventListener('wheel', userScrolled, { passive: true }); reader.addEventListener('touchmove', userScrolled, { passive: true });
  reader.addEventListener('scroll', () => {
    if (scrollRaf || !viewing()) return;
    scrollRaf = requestAnimationFrame(() => {
      scrollRaf = 0; if (!viewing() || current < 0) return;
      const on = onScreen(current);
      if (on && !follow && Date.now() - autoScroll > 900) follow = true;
      const show = !on && !audio.paused;
      $('lFollow').hidden = !show;
      if (show) { const r = rectOf(current), up = r && r.bottom <= topEdge(); $('lFollow').innerHTML = `${ic(up ? 'up' : 'down', 'i sm')}Back to the voice`; }
    });
  }, { passive: true });
  $('lFollow').onclick = () => { follow = true; $('lFollow').hidden = true; scrollToCurrent(true); };

  /* ---------- voice and speed: one sheet ---------- */
  // Samples: fetched once into memory, so a tap plays at once (iPhone does not preload audio by itself).
  const sample = new Audio(), sampleUrl = {};
  function fetchSamples(list) {
    for (const v of list) if (!sampleUrl[v]) {
      sampleUrl[v] = `/api/listen/voices/${v}.mp3`;
      fetch(sampleUrl[v], { credentials: 'same-origin' }).then(r => r.ok ? r.blob() : null).then(b => { if (b) sampleUrl[v] = URL.createObjectURL(b); }).catch(() => {});
    }
  }
  // mode 'switch': the player's sheet, speed plus the voice of what plays. mode 'default': Settings, the voice new audio gets.
  let sheetMode = 'switch';
  async function voiceSheet(mode = viewing() ? 'switch' : 'default') {
    sheetMode = mode;
    const itemId = mode === 'switch' ? job.item_id : null;
    const sp = mode === 'switch' ? `<div class="flabel">Speed</div><div class="speeds">${SPEEDS.map(s => `<button data-lspeed="${s}" aria-pressed="${s === speed()}">${s}×</button>`).join('')}</div>
      <div class="flabel" style="margin-top:20px">Voice</div><p class="hint" style="margin-bottom:6px">Ready voices switch at once. Others are made first. Your spot is kept.</p>`
      : `<p class="hint" style="margin-bottom:6px">New audio, and audio made ahead for new items, uses this voice. You can still pick another one each time you make audio.</p>`;
    openSheet('voice', mode === 'switch' ? 'Voice and speed' : 'Default voice', `${sp}<div class="list" id="lVoices"></div>`);
    voiceRows({ list: Object.keys(VOICES), made: [], cur: () => mode === 'switch' ? job?.voice : defaultVoice(), mark: defaultVoice() });
    refreshVoiceList(itemId, itemId ? null : []);
  }
  async function pickVoice(v) {
    sample.pause();
    if (sheetMode === 'make') { makeVoice = v; paintRows(); const b = $('lMakeBtn'); if (b) b.querySelector('span').textContent = `Make audio in ${vname(v)}`; return; }
    if (sheetMode === 'default') { settings.listenVoice = v; saveSettings(); paintRows(); toast(`New audio uses ${vname(v)}`); setTimeout(closeSheet, 200); return; }
    closeSheet();
    if (!job || job.voice === v) return;
    const at = segAt(audio.currentTime), wasPlaying = !audio.paused;
    try {
      const { job: nj } = await api('POST', '/api/listen/jobs', { from_job: job.id, voice: v });
      toast(nj.status === 'done' ? `Switched to ${vname(v)}` : `Making it in ${vname(v)} too. Your spot is kept.`);
      await openJob(nj.id, { seekSeg: at > 0 ? at : null, play: wasPlaying });
    } catch (err) { toast(err.message); }
  }
  $('plVoice').onclick = () => voiceSheet('switch');

  document.addEventListener('click', async e => {
    // Tap a sentence while the player is open: it plays from there. Selecting text never plays, so it copies as usual.
    if (viewing() && e.target.closest('#rText .prose') && !e.target.closest('a, button, input') && !String(getSelection()).length) {
      const i = segAtPoint(e.clientX, e.clientY);
      if (i === 'rest') return toast('No audio for this part yet', makeRest, 'Make the rest');
      if (i != null) playSeg(i); return;
    }
    const t = e.target.closest('[data-lspeed],[data-lsample],[data-lvoice],[data-lmake],[data-lact]');
    if (!t) return;
    const d = t.dataset;
    if (d.lspeed) {
      settings.listenSpeed = +d.lspeed; saveSettings(); audio.playbackRate = speed(); audio.defaultPlaybackRate = speed();
      $('plSpeed').textContent = `${speed()}×`; document.querySelectorAll('[data-lspeed]').forEach(b => b.setAttribute('aria-pressed', b === t));
    } else if (d.lsample) {
      if (!audio.paused) hold();
      t.innerHTML = '<span class="mono">…</span>';
      sample.src = sampleUrl[d.lsample] || `/api/listen/voices/${d.lsample}.mp3`; sample.playbackRate = speed();
      sample.play().catch(() => toast('Could not play the sample')).finally(() => t.innerHTML = ic('play', 'i sm'));
    } else if (d.lvoice) pickVoice(d.lvoice);
    else if (d.lmake) { t.disabled = true; t.textContent = 'Starting…'; await make(d.lmake, d.ltop !== undefined); }
    else if (d.lact && job) {
      const id = job.id;
      try {
        if (d.lact === 'stop') { const r = await api('POST', `/api/listen/jobs/${id}/stop`); job = r.job; toast('Stopped. What was made can still be played.'); clearInterval(poll); update(); }
        if (d.lact === 'again') { await api('POST', '/api/listen/jobs', { from_job: id, voice: job.voice }); openJob(id); }
        if (d.lact === 'rest') { t.disabled = true; await makeRest(); }
      } catch (err) { toast(err.message); }
    }
  });

  // keep page content, toasts and pills clear of the mini bar, whatever its height
  function setBar() {
    const h = $('player').hidden ? 0 : $('player').offsetHeight, top = document.body.classList.contains('reading');
    document.documentElement.style.setProperty('--bar', (top ? 0 : h) + 'px');
    document.documentElement.style.setProperty('--topbar', (top ? h : 0) + 'px');
  }
  new ResizeObserver(setBar).observe($('player'));

  // Shelf rows: a short note when an item has audio.
  function rowNote(i) {
    const l = i.listen; if (!l) return '';
    if (l.status === 'done') return `<span class="lnote">${icon('headphones', 'i xs')}${mins(Math.max(1, Math.round(l.seconds / 60)))}</span>`;
    if (['queued', 'rendering', 'paused'].includes(l.status)) return `<span class="lnote">${icon('headphones', 'i xs')}${l.status === 'rendering' ? `making ${l.pct}%` : 'audio waiting'}</span>`;
    return '';
  }
  const playingItem = () => job && job.item_id;
  // How far the voice is in what plays, 0 to 1. Null for anything else, or before the file is at its spot.
  const liveFraction = id => job && job.item_id === id && !pendingSeek && srcVersion != null && audio.readyState >= 1 && audio.currentTime > 1 && total() ? Math.min(1, audio.currentTime / total()) : null;
  const forget = list => list.forEach(i => { if (i.listen) store.set(posKey(i.listen.job), 0); });

  setPlayIcon(false);

  return { playItem, toggle, liveFraction, forget, show, start, leave, make, rowNote, playingItem, playing, unfollow: () => { follow = false; }, isOpenFor: id => !!(job && job.item_id === id), close,
    voiceSheet: () => voiceSheet('default'), vname: () => vname(defaultVoice()) };
})();
