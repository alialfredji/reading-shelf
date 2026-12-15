'use strict';
/* Listen mode for the reader. Ported from listen-lab.
   One <audio> element for the whole item, so it keeps playing with the phone locked.
   The player bar is full inside the reader in Listen mode, and a mini bar everywhere else while something is loaded.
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

  let job = null, segs = [], blocks = [], spans = [];
  let view = null;                 // { itemId, el } while the reader shows an item in Listen mode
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

  /* ---------- reader: Listen mode ---------- */
  // Called by the reader when it shows an item in Listen mode. Never starts making audio by itself.
  // spot: where Ali was in Read mode ({ text, frac, offset }), so Listen starts there. play: start right away.
  async function show(it, el, { spot = null, play = false } = {}) {
    view = { itemId: it.id, el, it, spot };
    if (job && job.item_id === it.id) {
      renderView(); paintBar();
      if (spot && (audio.paused || play)) goSpot(spot, play);
      return;
    }
    el.innerHTML = '<p class="empty">Loading…</p>';
    let r;
    try { r = await api('GET', '/api/listen/item/' + encodeURIComponent(it.id)); } catch (e) { el.innerHTML = `<div class="notice">Could not load the audio. ${esc(e.message)}</div>`; return; }
    if (!view || view.itemId !== it.id) return;
    if (r.job && (play || !(job && !audio.paused))) return openJob(r.job.id, { spot, play });
    el.innerHTML = r.job ? switchCard(r.job) : makeCard(it, spot);
    paintBar();
  }
  // The sentence that matches a spot from Read mode: same paragraph text, then the place in it.
  function segOfSpot(sp) {
    if (!sp || !segs.length) return null;
    const key = normText(sp.text).slice(0, 60);
    if (!key) return null;
    let bi = blocks.findIndex(b => { const n = normText(b.text); return n && (n.includes(key) || (n.length >= 20 && key.includes(n.slice(0, 60)))); });
    if (bi < 0) bi = Math.min(blocks.length - 1, Math.floor((sp.frac || 0) * blocks.length));
    const mine = segs.map((s, i) => [s, i]).filter(([s]) => s.para === bi);
    if (!mine.length) { const k = segs.findIndex(s => s.para >= bi); return k < 0 ? null : k; }
    let pick = mine[0][1];
    if (sp.offset) { const off = sp.offset * blocks[bi].text.length / Math.max(1, sp.text.length); for (const [s, i] of mine) if (s.from <= off + 1) pick = i; }
    return pick;
  }
  // Move the loaded audio to a spot. If that part is not made yet, it starts there once it is.
  function goSpot(spot, play) {
    const i = segOfSpot(spot); if (i == null) return;
    follow = true; $('lFollow').hidden = true;
    if (ready(i) && srcVersion != null) {
      spans[current]?.classList.remove('now'); current = i; spans[i]?.classList.add('now');
      seekTo(segs[i].start + 0.01); if (play) resume();
    } else { pendingSeek = { t: null, seg: i, play }; update(); }
    requestAnimationFrame(() => scrollToSeg(i, true));   // after the view has drawn
  }
  // Where Listen is, for Read mode: the paragraph being spoken.
  function spot() {
    if (!viewing() || current < 0 || !segs[current]) return null;
    const b = blocks[segs[current].para]; return b ? { text: b.text, frac: segs[current].para / blocks.length } : null;
  }
  function makeCard(it, spot) {
    const words = String(it.body_md || '').split(/\s+/).filter(Boolean).length;
    if (!words) return `<div class="notice">There is no saved text to read aloud yet.${it.url ? `<br><a class="btn ghost" href="${esc(it.url)}" target="_blank" rel="noopener">${icon('ext', 'i sm')}Open original</a>` : ''}</div>`;
    const listenMin = Math.max(1, Math.round(words / 160));
    const playing = job && !audio.paused ? `<p class="hint">This stops “${esc(job.title)}”.</p>` : '';
    const mid = spot && spot.frac > 0.05 ? Math.max(1, Math.round(listenMin * spot.frac / 1.8)) : 0;
    const when = mid ? `It plays from where you are reading once that part is made, in about ${mins(mid)}.`
      : `It starts playing in a few seconds, while the rest is made${listenMin > 4 ? ` (about ${Math.max(1, Math.round(listenMin / 1.8))} min in all)` : ''}.`;
    return `<div class="lcard"><div class="label">No audio yet</div>
      <p>About <b>${mins(listenMin)}</b> of listening in ${esc(vname(voice()))}’s voice. ${when}</p>
      ${playing}<div class="acts"><button class="btn primary" data-lmake="${esc(it.id)}">${ic('play', 'i sm')}Make audio and play</button>
      ${mid ? `<button class="btn ghost" data-lmake="${esc(it.id)}" data-ltop>Start from the top</button>` : ''}
      <button class="btn ghost" data-lvoices>${ic('voice', 'i sm')}${esc(vname(voice()))}</button></div></div>`;
  }
  function switchCard(j) {
    const S = stateOf(j);
    return `<div class="lcard"><div class="label">Now playing: ${esc(job.title)}</div>
      <p><span class="tag ${S.cls}">${S.tag}</span> ${esc(S.detail)}</p>
      <div class="acts"><button class="btn primary" data-lswitch="${j.id}">${ic('play', 'i sm')}Listen to this instead</button></div></div>`;
  }
  function leave() { view = null; spans = []; current = -1; paintBar(); }

  function renderView() {
    if (!viewing()) return;
    const out = []; let inList = false;
    blocks.forEach((b, bi) => {
      const mine = segs.map((s, i) => [s, i]).filter(([s]) => s.para === bi);
      let html = '', at = 0;
      for (const [s, i] of mine) {
        html += esc(b.text.slice(at, s.from)) + `<span class="s wait" data-i="${i}">${esc(b.text.slice(s.from, s.from + s.len))}</span>`;
        at = s.from + s.len;
      }
      html += esc(b.text.slice(at));
      if (b.kind === 'li' && !inList) { out.push('<ul>'); inList = true; }
      if (b.kind !== 'li' && inList) { out.push('</ul>'); inList = false; }
      out.push(b.kind === 'h' ? `<h3>${html}</h3>` : b.kind === 'li' ? `<li>${html}</li>` : `<p>${html}</p>`);
    });
    if (inList) out.push('</ul>');
    view.el.innerHTML = `<div class="lstatus" id="lStatus"></div><div class="prose ltext" id="lText">${out.join('')}</div>`;
    view.el.querySelector('#lStatus').dataset.html = '';
    spans = [...view.el.querySelectorAll('#lText .s')];
    current = -1;
    update();
    requestAnimationFrame(() => pendingSeek?.seg != null ? scrollToSeg(pendingSeek.seg, true) : scrollToCurrent(true));
  }

  /* ---------- jobs ---------- */
  async function openJob(id, { seekSeg = null, play = false, spot = null } = {}) {
    clearInterval(poll);
    audio.pause(); audio.removeAttribute('src'); audio.load();
    srcVersion = null; waiting = false; current = -1; follow = true;
    let b;
    try { b = await api('GET', '/api/listen/jobs/' + id); } catch (e) { toast(e.message); return; }
    if (growing(b.job)) api('POST', `/api/listen/jobs/${id}/open`).then(r => { if (job && job.id === id) { job = r.job; update(); } }).catch(() => {});   // what you open is made first
    job = b.job; segs = b.segments; blocks = b.blocks;
    if (seekSeg == null && spot) seekSeg = segOfSpot(spot);
    if (seekSeg != null) pendingSeek = { t: segs[seekSeg]?.start ?? null, seg: seekSeg, play };
    else { const pos = store.get('lpos:' + id, 0); pendingSeek = pos > 1 ? { t: pos, play } : null; }
    wantPlay = play && !pendingSeek;
    renderView();
    paintBar();
    update();
    if (growing(job)) poll = setInterval(refresh, 2500);
    mediaSession();
  }
  async function make(itemId, fromTop) {
    const it = byId(itemId);
    try {
      const { job: j } = await api('POST', '/api/listen/jobs', { item_id: itemId, voice: voice() });
      if (it) it.listen = { job: j.id, status: j.status, voice: j.voice, pct: 0, seconds: 0 };
      await openJob(j.id, { play: true, spot: fromTop ? null : view?.spot });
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
    job = null; segs = []; blocks = []; spans = []; srcVersion = null; pendingSeek = null;
    if (view) show(view.it, view.el);
    paintBar();
  }

  /* ---------- player bar ---------- */
  function paintBar() {
    const has = !!job;
    $('player').hidden = !has;
    const full = has && viewing();
    document.body.classList.toggle('pl-full', full);
    document.body.classList.toggle('pl-on', has);
    $('plFull').hidden = !full; $('plMini').hidden = full;
    if (!has) { $('lFollow').hidden = true; $('lFromSel').hidden = true; }
    if (has) { $('plTitle').textContent = job.title; $('plVoiceName').textContent = vname(job.voice); $('plSpeed').textContent = `${speed()}×`; }
    setBar();
  }
  function update() {
    if (!job) return;
    spans.forEach((sp, i) => sp.classList.toggle('wait', !ready(i)));
    const S = stateOf(job);
    const st = viewing() && view.el.querySelector('#lStatus');
    if (st) {
      const actions = growing(job) ? '<button class="chip small" data-lact="stop">Stop making</button>'
        : job.status === 'done' ? '' : '<button class="chip small" data-lact="again">Start again</button>';
      const html = `<span class="tag ${S.cls}">${S.tag}</span><span class="detail">${esc(S.detail)}</span><span class="acts">${actions}</span>`;
      if (st.dataset.html !== html) { st.innerHTML = html; st.dataset.html = html; }
    }
    const T = total();
    $('tTotal').textContent = (growing(job) ? '~' : '') + fmt(T);
    $('readybar').style.width = T ? `${Math.min(100, 100 * (job.ready_seconds || 0) / T)}%` : '0';
    $('tMsg').textContent = waiting ? 'Waiting for audio…' : job.status === 'rendering' ? `making ${pct(job)}%` : (job.status === 'queued' || job.status === 'paused') ? `waiting, starts in ${waitMin(job.wait_seconds)}` : '';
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
  function playSeg(i) { if (!ready(i)) return toast('That part is not ready yet'); follow = true; $('lFollow').hidden = true; seekTo(segs[i].start + 0.01); if (audio.paused) resume(); }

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
      if (i !== current) { spans[current]?.classList.remove('now'); current = i; spans[i]?.classList.add('now'); scrollToCurrent(); }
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
      resume();
    } else hold();
  }
  const step = d => seekTo(Math.max(0, (audio.currentTime || 0) + d));
  const prevSeg = () => { const i = segAt(audio.currentTime); const t = audio.currentTime - (segs[i]?.start || 0); playSeg(t > 1.5 ? i : Math.max(0, i - 1)); };
  const nextSeg = () => playSeg(Math.min(segs.length - 1, segAt(audio.currentTime) + 1));
  $('plPlay').onclick = toggle; $('plMiniPlay').onclick = toggle;
  $('plB15').onclick = () => step(-15); $('plF15').onclick = () => step(15);
  $('plPrev').onclick = prevSeg; $('plNext').onclick = nextSeg;
  $('plOpen').onclick = () => { if (!job) return; settings.mode = 'listen'; saveSettings(); location.hash = 'read/' + encodeURIComponent(job.item_id); };
  $('plClose').onclick = close;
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
    const sp = spans[i]; if (!sp || !viewing()) return;
    const r = sp.getBoundingClientRect(), top = 72, bottom = innerHeight - $('player').offsetHeight - 24;
    if (force || r.top < top || r.bottom > bottom) { autoScroll = Date.now(); reader.scrollBy({ top: r.top - (top + (bottom - top) * 0.3), behavior: force ? 'auto' : 'smooth' }); }
  }
  let autoScroll = 0;
  const userScrolled = () => { if (Date.now() - autoScroll < 900 || !viewing() || audio.paused) return; follow = false; $('lFollow').hidden = false; };
  reader.addEventListener('wheel', userScrolled, { passive: true }); reader.addEventListener('touchmove', userScrolled, { passive: true });
  $('lFollow').onclick = () => { follow = true; $('lFollow').hidden = true; scrollToCurrent(true); };

  // Select any text, then "Play from here" (Listen) or "Listen from here" (Read).
  let selSeg = null, selSpot = null;
  const BLOCK = 'p, li, h1, h2, h3, h4, h5, h6, blockquote, td';
  document.addEventListener('selectionchange', () => {
    const s = getSelection();
    const node = s && s.rangeCount && !s.isCollapsed ? s.getRangeAt(0).startContainer : null;
    const el = node && (node.nodeType === 1 ? node : node.parentElement);
    selSeg = null; selSpot = null;
    const sp = el && el.closest('#lText .s, #lText p, #lText li, #lText h3');
    if (sp && viewing()) { const i = sp.classList.contains('s') ? +sp.dataset.i : +(sp.querySelector('.s')?.dataset.i ?? NaN); if (Number.isFinite(i)) selSeg = i; }
    const blk = !sp && settings.mode === 'read' && el && el.closest('#rText .prose:not(.ltext)') && el.closest(BLOCK);
    if (blk) {
      const all = [...blk.closest('.prose').querySelectorAll(BLOCK)];
      const pre = document.createRange(); pre.setStart(blk, 0); pre.setEnd(node, s.getRangeAt(0).startOffset);
      selSpot = { text: blk.textContent, offset: pre.toString().length, frac: all.indexOf(blk) / Math.max(1, all.length) };
    }
    const on = selSeg != null || !!selSpot;
    $('lFromSel').hidden = !on;
    if (on) { $('lFromSel').textContent = selSpot ? 'Listen from here' : 'Play from here'; $('lFollow').hidden = true; }
  });
  $('lFromSel').onclick = () => {
    const i = selSeg, sp = selSpot; getSelection().removeAllRanges(); $('lFromSel').hidden = true;
    if (i != null) playSeg(i);
    else if (sp) setMode('listen', { spot: sp, play: true });
  };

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
    } else { toast(`New audio uses ${vname(v)}`); if (view && !viewing()) show(view.it, view.el); }
  }
  $('plSpeed').onclick = speedSheet; $('plVoice').onclick = voiceSheet;

  document.addEventListener('click', async e => {
    const t = e.target.closest('[data-lspeed],[data-lsample],[data-lvoice],[data-lvoices],[data-lmake],[data-lswitch],[data-lact],#lText .s');
    if (!t) return;
    const d = t.dataset;
    if (t.matches('#lText .s')) { if (!String(getSelection()).length) playSeg(+d.i); return; }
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
  function setBar() { document.documentElement.style.setProperty('--bar', ($('player').hidden ? 0 : $('player').offsetHeight) + 'px'); }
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

  return { show, leave, make, rowNote, playingItem, voiceSheet, spot, vname: () => vname(voice()) };
})();
