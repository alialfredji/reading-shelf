'use strict';
/* Listen mode for the reader. Ported from listen-lab.
   One <audio> element for the whole item, so it keeps playing with the phone locked.
   One view: the reader always shows the normal text. Listen adds a player at the top and lights the spoken
   sentence with a CSS highlight, so the page itself is never rebuilt and selecting text still copies.
   The bar is full at the top of the reader for the item it plays, and a mini bar everywhere else.
   Uses helpers from app.js: $, esc, icon, api, toast, openSheet, closeSheet, settings, saveSettings, byId, patch, reader. */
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
    b15: '<path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/>',
    f15: '<path d="M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/>',
    prev: '<path d="M19 20 9 12l10-8zM5 19V5"/>', next: '<path d="m5 4 10 8-10 8zM19 5v14"/>',
    voice: '<path d="M2 10v3M6 6v11M10 3v18M14 8v7M18 5v13M22 10v3"/>',
    x: '<path d="M18 6 6 18M6 6l12 12"/>', check: '<path d="M20 6 9 17l-5-5"/>',
  };
  const ic = (n, c = 'i') => `<svg class="${c}" viewBox="0 0 24 24" aria-hidden="true">${LP[n]}</svg>`;
  const fmt = s => { s = Math.max(0, Math.floor(s || 0)); const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, x = String(s % 60).padStart(2, '0'); return h ? `${h}:${String(m).padStart(2, '0')}:${x}` : `${m}:${x}`; };
  const vname = v => VOICES[v] || (v ? v.replace(/^[a-z]{2}_/, '').replace(/^./, c => c.toUpperCase()) : '');
  const store = { get: (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } }, set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} } };
  const voice = () => settings.listenVoice || 'af_heart';
  const speed = () => +settings.listenSpeed || 1;

  let job = null, segs = [], blocks = [], ranges = [], idx = [];   // ranges[i]: where sentence i sits in the page text
  let view = null;                 // { itemId, el, it } while the reader shows an item
  let srcVersion = null;           // segments made when the current src was loaded, or 'final'
  let waiting = false;             // played everything made so far
  let pendingSeek = null, wantPlay = false;
  let current = -1, follow = true, poll = null, seeking = false;

  const growing = j => ['queued', 'rendering', 'paused'].includes(j.status);
  const pct = j => Math.round(100 * j.done_segments / Math.max(1, j.total_segments));
  const nth = n => n === 1 ? 'next' : n === 2 ? '2nd in line' : n === 3 ? '3rd in line' : `${n}th in line`;
  const waitMin = s => s < 90 ? 'under 2 min' : `~${Math.round(s / 60)} min`;
  const ready = i => segs[i] && segs[i].end != null;
  const viewing = () => !!(view && job && view.itemId === job.item_id);
  function stateOf(j) {
    if (j.status === 'done') return { tag: 'Ready', cls: 'ok', detail: `${fmt(j.audio_seconds)}, ${vname(j.voice)}` };
    if (j.status === 'rendering') return { tag: `Making ${pct(j)}%`, cls: 'live', detail: `${fmt(j.ready_seconds)} ready to play, ${vname(j.voice)}` };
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
  // The Listen button in the reader header.
  async function start() {
    if (!view) return;
    const it = view.it;
    let r;
    try { r = await api('GET', '/api/listen/item/' + encodeURIComponent(it.id)); } catch (e) { toast(`Could not load the audio. ${e.message}`); return; }
    if (!view || view.itemId !== it.id) return;
    if (r.job) return openJob(r.job.id, { play: true, fromScreen: true });
    openSheet('listen', 'Listen', makeCard(it));
  }
  function makeCard(it) {
    const words = String(it.body_md || '').split(/\s+/).filter(Boolean).length;
    if (!words) return `<p class="hint">There is no saved text to read aloud yet.</p>`;
    const listenMin = Math.max(1, Math.round(words / 160));
    const playing = job && !audio.paused ? `<p class="hint">This stops “${esc(job.title)}”.</p>` : '';
    const f = scrolled();
    const mid = f > 0.05 ? Math.max(1, Math.round(listenMin * f / 1.8)) : 0;
    const when = mid ? `It plays from where you are reading once that part is made, in about ${mins(mid)}.`
      : `It starts playing in a few seconds, while the rest is made${listenMin > 4 ? ` (about ${Math.max(1, Math.round(listenMin / 1.8))} min in all)` : ''}.`;
    return `<div class="lcard"><div class="label">No audio yet</div>
      <p>About <b>${mins(listenMin)}</b> of listening in ${esc(vname(voice()))}’s voice. ${when}</p>
      ${playing}<div class="acts"><button class="btn primary" data-lmake="${esc(it.id)}">${ic('play', 'i sm')}Make audio and play</button>
      ${mid ? `<button class="btn ghost" data-lmake="${esc(it.id)}" data-ltop>Start from the top</button>` : ''}
      <button class="btn ghost" data-lvoices>${ic('voice', 'i sm')}${esc(vname(voice()))}</button></div></div>`;
  }
  const scrolled = () => { const m = reader.scrollHeight - reader.clientHeight; return reader.scrollTop < 60 || m <= 0 ? 0 : reader.scrollTop / m; };
  function leave() { view = null; ranges = []; idx = []; current = -1; paintHL(); paintBar(); }

  // Find each spoken sentence in the page text. Letters and digits only, so markdown, links and spacing do not matter.
  const LN = /[\p{L}\p{N}]/u;
  const nz = t => { let o = ''; for (const c of String(t || '')) if (LN.test(c)) o += c.toLowerCase(); return o; };
  function mapRanges(root) {
    const tw = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, { acceptNode: n => n.parentElement.closest('pre, script, style') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT });
    let norm = ''; const nodes = [], offs = [], ends = [];
    for (let n; (n = tw.nextNode());) {
      const t = n.data; let o = 0;
      for (const c of t) {
        if (LN.test(c)) { const l = c.toLowerCase(); norm += l; for (let k = 0; k < l.length; k++) { nodes.push(n); offs.push(o); ends.push(o + c.length); } }
        o += c.length;
      }
    }
    const out = []; let cur = 0;
    for (const sg of segs) {
      const key = nz(blocks[sg.para]?.text.slice(sg.from, sg.from + sg.len)); let a = key ? norm.indexOf(key, cur) : -1;
      if (a < 0 && key.length > 24) { a = norm.indexOf(key.slice(0, 24), cur); if (a - cur > 4000) a = -1; }
      if (a < 0) { out.push(null); continue; }
      const b = Math.min(norm.length, a + key.length) - 1;
      const r = document.createRange(); r.setStart(nodes[a], offs[a]); r.setEnd(nodes[b], ends[b]);
      out.push(r); cur = a + key.length;
    }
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
    const sig = viewing() && job ? `${job.id}:${job.done_segments}:${job.status}` : '';
    if (sig === waitSig) return; waitSig = sig;
    const wait = sig ? ranges.filter((r, i) => r && !ready(i)) : [];
    if (wait.length) CSS.highlights.set('lwait', new Highlight(...wait)); else CSS.highlights.delete('lwait');
  }
  const topEdge = () => $('rTop').getBoundingClientRect().bottom + (document.body.classList.contains('reading') && !$('player').hidden ? $('player').offsetHeight : 0);
  const rectOf = i => ranges[i] ? ranges[i].getBoundingClientRect() : null;
  const onScreen = i => { const r = rectOf(i); return !r || (r.bottom > topEdge() && r.top < innerHeight - 16); };
  // First sentence on screen: where "play" starts when you scrolled away from the voice.
  function firstOnScreen() {
    if (!idx.length) return null;
    const top = topEdge() + 4; let lo = 0, hi = idx.length - 1, ans = null;
    while (lo <= hi) { const m = (lo + hi) >> 1; if (rectOf(idx[m]).bottom > top) { ans = idx[m]; hi = m - 1; } else lo = m + 1; }
    return ans;
  }
  // The sentence under a tap.
  function segAtPoint(x, y) {
    let n, o;
    if (document.caretPositionFromPoint) { const p = document.caretPositionFromPoint(x, y); n = p?.offsetNode; o = p?.offset; }
    else if (document.caretRangeFromPoint) { const r = document.caretRangeFromPoint(x, y); n = r?.startContainer; o = r?.startOffset; }
    if (!n || !idx.length) return null;
    let lo = 0, hi = idx.length - 1, ans = null;
    while (lo <= hi) {
      const m = (lo + hi) >> 1; let c;
      try { c = ranges[idx[m]].comparePoint(n, o); } catch { return null; }
      if (c === 0) return idx[m];
      if (c > 0) { ans = idx[m]; lo = m + 1; } else hi = m - 1;
    }
    return ans;
  }

  /* ---------- jobs ---------- */
  async function openJob(id, { seekSeg = null, play = false, fromScreen = false } = {}) {
    clearInterval(poll);
    audio.pause(); audio.removeAttribute('src'); audio.load();
    srcVersion = null; waiting = false; current = -1; follow = true;
    let b;
    try { b = await api('GET', '/api/listen/jobs/' + id); } catch (e) { toast(e.message); return; }
    if (growing(b.job)) api('POST', `/api/listen/jobs/${id}/open`).then(r => { if (job && job.id === id) { job = r.job; update(); } }).catch(() => {});   // what you open is made first
    job = b.job; segs = b.segments; blocks = b.blocks;
    if (viewing()) mapView();
    if (seekSeg == null && fromScreen && scrolled() > 0) seekSeg = firstOnScreen();
    if (seekSeg != null) pendingSeek = { t: segs[seekSeg]?.start ?? null, seg: seekSeg, play };
    else { const pos = store.get('lpos:' + id, 0); pendingSeek = pos > 1 ? { t: pos, play } : null; }
    wantPlay = play && !pendingSeek;
    paintBar();
    if (viewing()) indexView(false); else update();
    if (growing(job)) poll = setInterval(refresh, 2500);
    mediaSession();
  }
  async function make(itemId, fromTop) {
    const it = byId(itemId);
    try {
      const { job: j } = await api('POST', '/api/listen/jobs', { item_id: itemId, voice: voice() });
      if (it) it.listen = { job: j.id, status: j.status, voice: j.voice, pct: 0, seconds: 0 };
      closeSheet();
      await openJob(j.id, { play: true, fromScreen: !fromTop });
      if (j.status !== 'done') toast('Making the audio. It plays as soon as the first part is ready.');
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
      update();
      if (!growing(job)) clearInterval(poll);
    } catch {}
  }
  function close() {
    clearInterval(poll);
    if (job) store.set('lpos:' + job.id, audio.currentTime);
    audio.pause(); audio.removeAttribute('src'); audio.load();
    job = null; segs = []; blocks = []; ranges = []; idx = []; current = -1; srcVersion = null; pendingSeek = null;
    paintHL(); paintBar();
  }

  /* ---------- player bar ---------- */
  function paintBar() {
    const has = !!job;
    $('player').hidden = !has;
    const full = has && viewing();
    document.body.classList.toggle('pl-full', full);
    document.body.classList.toggle('pl-on', has);
    $('plFull').hidden = !full; $('plMini').hidden = full;
    $('rListen').hidden = full || !view;
    if (view) { const l = byId(view.itemId)?.listen; $('rListen').classList.toggle('has', !!(l && l.status === 'done')); }
    if (!has || !full) $('lFollow').hidden = true;
    if (has) { $('plTitle').textContent = job.title; $('plVoiceName').textContent = vname(job.voice); $('plSpeed').textContent = `${speed()}×`; }
    setBar();
  }
  function update() {
    if (!job) return;
    paintHL();
    const S = stateOf(job);
    const st = $('lStatus');
    st.hidden = job.status === 'done';
    if (!st.hidden) {
      const actions = growing(job) ? '<button class="chip small" data-lact="stop">Stop making</button>'
        : job.status === 'done' ? '' : '<button class="chip small" data-lact="again">Start again</button>';
      const html = `<span class="tag ${S.cls}">${S.tag}</span><span class="detail">${esc(S.detail)}</span><span class="acts">${actions}</span>`;
      if (st.dataset.html !== html) { st.innerHTML = html; st.dataset.html = html; }
    }
    const T = total();
    $('tTotal').textContent = (growing(job) ? '~' : '') + fmt(T);
    $('readybar').style.width = T ? `${Math.min(100, 100 * (job.ready_seconds || 0) / T)}%` : '0';
    $('tMsg').textContent = waiting ? 'Waiting for audio…' : '';
    if (job.status !== 'done') $('plSub').textContent = S.tag;

    // a spot we are waiting for (voice switch, or resume) is now ready
    if (pendingSeek) {
      if (pendingSeek.t == null && ready(pendingSeek.seg)) pendingSeek.t = segs[pendingSeek.seg].start;
      if (pendingSeek.t != null && job.audio && (!growing(job) || job.ready_seconds > pendingSeek.t + 1)) {
        const p = pendingSeek; pendingSeek = null; loadSrc(p.t, !!p.play); tick(); return;
      }
      if (job.audio) $('tMsg').textContent = 'Your spot is not ready yet';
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
    if (srcVersion === 'final' || t <= maxT) { audio.currentTime = Math.max(0, t); return; }
    if (job.ready_seconds && t < job.ready_seconds - 0.5) { loadSrc(t, !audio.paused); return; }
    toast('That part is not ready yet');
  }
  function playSeg(i) { if (!ready(i)) return toast('That part is not ready yet'); follow = true; $('lFollow').hidden = true; current = i; paintHL(); seekTo(segs[i].start + 0.01); if (audio.paused) resume(); }

  /* ---------- play that survives the lock screen ----------
     iPhone can drop the audio of a page that sat paused in the background. Then play() does nothing or fails.
     So: if the file is gone or play does not move the time within 4 s, load the file again at the same spot and play. */
  let intent = false, reloads = 0, reloadAt = 0, wd = null;
  const lost = () => !!audio.error || audio.readyState === 0 || audio.networkState === 3;
  const lastPos = () => audio.currentTime || store.get('lpos:' + job.id, 0);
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
  function tick() {
    if (!job) return;
    const t = audio.currentTime || 0, T = total();
    $('tNow').textContent = fmt(t);
    if (!seeking) { const p = T ? Math.min(1000, 1000 * t / T) : 0; $('seek').value = p; $('seek').style.setProperty('--p', p / 10 + '%'); }
    $('plMiniBar').style.width = T ? `${Math.min(100, 100 * t / T)}%` : '0';
    if (job.status === 'done') $('plSub').textContent = `${fmt(Math.max(0, (T - t) / speed()))} left`;
    if (segs.length && segs[0].start != null && srcVersion != null && audio.readyState >= 1) {
      const i = segAt(t);
      if (i !== current) { current = i; paintHL(); scrollToCurrent(); }
    }
    // near the end of a growing file: load the longer one
    if (srcVersion !== 'final' && srcVersion != null && !audio.paused && audio.duration && t > audio.duration - 1.5
        && (!growing(job) || job.done_segments > srcVersion)) loadSrc(t, true);
    if ('mediaSession' in navigator && audio.duration && isFinite(audio.duration)) {
      try { navigator.mediaSession.setPositionState({ duration: Math.max(T, t), playbackRate: speed(), position: Math.min(t, Math.max(T, t)) }); } catch {}
    }
  }
  let lastSave = 0, lastProg = 0;
  audio.addEventListener('timeupdate', () => {
    tick();
    if (!job) return;
    if (reloads && audio.currentTime > reloadAt + 1) reloads = 0;   // playing again, so allow new tries later
    if (Date.now() - lastSave > 4000) { lastSave = Date.now(); store.set('lpos:' + job.id, audio.currentTime); }
    // listening counts as reading: progress on the shelf, and "Reading now" after a little while
    if (Date.now() - lastProg > 15000 && total() > 0) {
      lastProg = Date.now();
      const it = byId(job.item_id), f = Math.min(1, audio.currentTime / total());
      if (it && it.status !== 'read' && it.status !== 'skipped') {
        const body = { progress: f }; it.progress = f;
        if (settings.autoReading && it.status === 'unread' && audio.currentTime > 20) { body.status = 'reading'; it.status = 'reading'; it.opened_at = new Date().toISOString(); }
        api('PATCH', '/api/items/' + encodeURIComponent(it.id), body).catch(() => {});
      }
    }
  });
  audio.addEventListener('play', () => { audio.playbackRate = speed(); setPlayIcon(true); if ('mediaSession' in navigator) navigator.mediaSession.playbackState = 'playing'; });
  audio.addEventListener('pause', () => { setPlayIcon(false); if (job) store.set('lpos:' + job.id, audio.currentTime); if ('mediaSession' in navigator) navigator.mediaSession.playbackState = 'paused'; });
  audio.addEventListener('ended', () => {
    if (srcVersion === 'final') { if (job.status === 'done') { store.set('lpos:' + job.id, 0); toast('Finished listening'); } return; }
    if (!growing(job) || job.done_segments > srcVersion) loadSrc(audio.currentTime, true);
    else { waiting = true; update(); }
  });
  function setPlayIcon(on) {
    for (const id of ['plPlay', 'plMiniPlay']) { $(id).innerHTML = ic(on ? 'pause' : 'play'); $(id).setAttribute('aria-label', on ? 'Pause' : 'Play'); }
  }
  function toggle() {
    if (!job) return;
    if (!audio.src) { wantPlay = true; toast('Starts as soon as the first audio is ready'); return; }
    if (audio.paused) {
      if (pendingSeek) { pendingSeek.play = true; toast('Plays as soon as your spot is ready'); return; }
      // You scrolled away from the voice: play from what is on screen.
      if (viewing() && current >= 0 && !onScreen(current)) { const v = firstOnScreen(); if (v != null && ready(v)) { playSeg(v); toast('Playing from where you are'); return; } }
      resume();
    } else hold();
  }
  const step = d => seekTo(Math.max(0, (audio.currentTime || 0) + d));
  const prevSeg = () => { const i = segAt(audio.currentTime); const t = audio.currentTime - (segs[i]?.start || 0); playSeg(t > 1.5 ? i : Math.max(0, i - 1)); };
  const nextSeg = () => playSeg(Math.min(segs.length - 1, segAt(audio.currentTime) + 1));
  $('plPlay').onclick = toggle; $('plMiniPlay').onclick = toggle;
  $('plB15').onclick = () => step(-15); $('plF15').onclick = () => step(15);
  $('plOpen').onclick = () => { if (job) location.hash = 'read/' + encodeURIComponent(job.item_id); };
  $('plClose').onclick = close; $('plHide').onclick = close; $('rListen').onclick = start;
  $('seek').addEventListener('input', e => { seeking = true; const t = e.target.value / 1000 * total(); $('tNow').textContent = fmt(t); e.target.style.setProperty('--p', e.target.value / 10 + '%'); });
  $('seek').addEventListener('change', e => { seeking = false; seekTo(e.target.value / 1000 * total()); });

  addEventListener('keydown', e => {
    if (!job || e.metaKey || e.ctrlKey || e.altKey || /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName) || $('sheet').classList.contains('open')) return;
    if (e.code === 'Space') { e.preventDefault(); toggle(); }
    else if (!viewing()) return;
    else if (e.key === 'ArrowLeft') step(-15); else if (e.key === 'ArrowRight') step(15);
    else if (e.key === 'ArrowUp') { e.preventDefault(); prevSeg(); } else if (e.key === 'ArrowDown') { e.preventDefault(); nextSeg(); }
  });

  function mediaSession() {
    if (!('mediaSession' in navigator) || !job) return;
    navigator.mediaSession.metadata = new MediaMetadata({ title: job.title, artist: `Reading shelf, ${vname(job.voice)}`, artwork: [{ src: '/icon-512.png', sizes: '512x512', type: 'image/png' }] });
    const h = { play: resume, pause: hold, seekbackward: d => step(-(d.seekOffset || 15)), seekforward: d => step(d.seekOffset || 15),
      previoustrack: prevSeg, nexttrack: nextSeg, seekto: d => seekTo(d.seekTime) };
    for (const [k, f] of Object.entries(h)) { try { navigator.mediaSession.setActionHandler(k, f); } catch {} }
  }

  /* ---------- reading along ---------- */
  function scrollToCurrent(force) { if (follow || force) scrollToSeg(current, force); }
  function scrollToSeg(i, force) {
    const r = viewing() && rectOf(i); if (!r) return;
    const top = topEdge() + 12, bottom = innerHeight - 24;
    if (force || r.top < top || r.bottom > bottom) { autoScroll = Date.now(); reader.scrollBy({ top: r.top - (top + (bottom - top) * 0.25), behavior: force ? 'auto' : 'smooth' }); }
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
      $('lFollow').hidden = on;
    });
  }, { passive: true });
  $('lFollow').onclick = () => { follow = true; $('lFollow').hidden = true; scrollToCurrent(true); };

  /* ---------- sheets: speed and voice ---------- */
  function speedSheet() {
    openSheet('speed', 'Speed', `<div class="speeds">${SPEEDS.map(s => `<button data-lspeed="${s}" aria-pressed="${s === speed()}">${s}×</button>`).join('')}</div>`);
  }
  // Samples: fetched once into memory, so a tap plays at once (iPhone does not preload audio by itself).
  const sample = new Audio(), sampleUrl = {};
  function fetchSamples(list) {
    for (const v of list) if (!sampleUrl[v]) {
      sampleUrl[v] = `/api/listen/voices/${v}.mp3`;
      fetch(sampleUrl[v], { credentials: 'same-origin' }).then(r => r.ok ? r.blob() : null).then(b => { if (b) sampleUrl[v] = URL.createObjectURL(b); }).catch(() => {});
    }
  }
  async function voiceSheet() {
    let list = Object.keys(VOICES), made = [];
    const itemId = viewing() ? job.item_id : view?.itemId;
    fetchSamples(list);
    openSheet('voice', 'Voice', `<p class="hint">Tap ${ic('play', 'i xs')} to hear a voice.${itemId ? ' Voices marked Ready switch at once. Others are made first. Your spot is kept.' : ''}</p><div class="list" id="lVoices"></div>`);
    const paint = () => { const cur = job && viewing() ? job.voice : voice(); const el = $('lVoices'); if (!el) return;
      el.innerHTML = list.map(v => { const m = made.find(x => x.voice === v);
        const tag = !m ? '' : m.status === 'done' ? '<span class="tag ok">Ready</span>' : growing(m) ? `<span class="tag live">Making ${m.pct}%</span>` : '';
        return `<div class="vrow"><button class="iconbtn" data-lsample="${v}" aria-label="Hear ${esc(vname(v))}">${ic('play', 'i sm')}</button>
        <button class="pick" data-lvoice="${v}"><b>${esc(vname(v))}</b>${tag}${v === cur ? ic('check', 'i sm') : ''}</button></div>`; }).join(''); };
    paint();
    const [vs, it] = await Promise.all([api('GET', '/api/listen/voices').catch(() => null), itemId ? api('GET', '/api/listen/item/' + encodeURIComponent(itemId)).catch(() => null) : null]);
    if (vs) { list = list.filter(v => vs.voices.includes(v)).concat(vs.voices.filter(v => !VOICES[v])); fetchSamples(list); }
    if (it) made = it.voices || [];
    paint();
  }
  async function pickVoice(v) {
    settings.listenVoice = v; saveSettings(); closeSheet(); sample.pause();
    if (job && viewing() && job.voice !== v) {
      const at = segAt(audio.currentTime), playing = !audio.paused;
      try {
        const { job: nj } = await api('POST', '/api/listen/jobs', { from_job: job.id, voice: v });
        toast(nj.status === 'done' ? `Switched to ${vname(v)}` : `Making it in ${vname(v)} too. Your spot is kept.`);
        await openJob(nj.id, { seekSeg: at > 0 ? at : null, play: playing });
      } catch (err) { toast(err.message); }
    } else { toast(`New audio uses ${vname(v)}`); if ($('sheet').classList.contains('open') && view && !viewing()) openSheet('listen', 'Listen', makeCard(view.it)); }
  }
  $('plSpeed').onclick = speedSheet; $('plVoice').onclick = voiceSheet;

  document.addEventListener('click', async e => {
    // Tap a sentence while the player is open: it plays from there. Selecting text never plays, so it copies as usual.
    if (viewing() && e.target.closest('#rText .prose') && !e.target.closest('a, button, input') && !String(getSelection()).length) {
      const i = segAtPoint(e.clientX, e.clientY); if (i != null) playSeg(i); return;
    }
    const t = e.target.closest('[data-lspeed],[data-lsample],[data-lvoice],[data-lvoices],[data-lmake],[data-lswitch],[data-lact]');
    if (!t) return;
    const d = t.dataset;
    if (d.lspeed) {
      settings.listenSpeed = +d.lspeed; saveSettings(); audio.playbackRate = speed(); audio.defaultPlaybackRate = speed();
      $('plSpeed').textContent = `${speed()}×`; document.querySelectorAll('[data-lspeed]').forEach(b => b.setAttribute('aria-pressed', b === t)); setTimeout(closeSheet, 160);
    } else if (d.lsample) {
      if (!audio.paused) hold();
      t.innerHTML = '<span class="mono">…</span>';
      sample.src = sampleUrl[d.lsample] || `/api/listen/voices/${d.lsample}.mp3`; sample.playbackRate = speed();
      sample.play().catch(() => toast('Could not play the sample')).finally(() => t.innerHTML = ic('play', 'i sm'));
    } else if (d.lvoice) pickVoice(d.lvoice);
    else if (d.lvoices !== undefined) voiceSheet();
    else if (d.lmake) { t.disabled = true; t.textContent = 'Starting…'; await make(d.lmake, d.ltop !== undefined); }
    else if (d.lswitch) openJob(d.lswitch, { play: true });
    else if (d.lact && job) {
      const id = job.id;
      try {
        if (d.lact === 'stop') { const r = await api('POST', `/api/listen/jobs/${id}/stop`); job = r.job; toast('Stopped. What was made can still be played.'); clearInterval(poll); update(); }
        if (d.lact === 'again') { await api('POST', '/api/listen/jobs', { from_job: id, voice: job.voice }); openJob(id); }
      } catch (err) { toast(err.message); }
    }
  });
  // keep page content, toasts and pills clear of the player, whatever its height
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

  setPlayIcon(false);

  return { show, start, leave, make, rowNote, playingItem, voiceSheet, vname: () => vname(voice()) };
})();
