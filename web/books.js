'use strict';
/* Books: chapters are normal items that share a book name. This file groups them, draws the book row, the book page
   and the chapter list, and moves the voice from one chapter to the next. Nothing about a book is stored: it is all counted
   from its chapters.
   Uses app.js (items, S, byId, patch, esc, icon, api, toast, openSheet) and Listen. */
const Books = (() => {
  const isCh = i => !!(i && i.book);
  const done = i => i.status === 'read';
  const chaptersOf = name => items.filter(i => i.book === name).sort((a, b) => a.chapter_no - b.chapter_no || a.title.localeCompare(b.title));
  const chName = i => i.chapter || i.title;
  const time = d => d ? new Date(d).getTime() : 0;

  /* ---------- numbers, in seconds of listening at the chosen speed ---------- */
  const rate = () => +settings.listenSpeed || 1;
  // Real length when the audio is made, else a guess from the words (230 a minute read, 160 a minute spoken).
  const dur = i => (i.listen && i.listen.status === 'done' && i.listen.seconds ? i.listen.seconds : i.minutes * 60 * 230 / 160) / rate();
  const frac = i => done(i) ? 1 : Math.min(1, Math.max(0, Listen.liveFraction(i.id) ?? (i.progress || 0)));
  const sum = (l, f) => l.reduce((a, i) => a + f(i), 0);
  const total = b => sum(b.ch, dur), left = b => sum(b.ch, i => dur(i) * (1 - frac(i)));
  const finished = b => b.ch.every(done);
  const pctOf = b => finished(b) ? 100 : Math.min(99, Math.round(100 * (1 - left(b) / Math.max(1, total(b)))));
  const len = s => mins(Math.max(1, Math.round(s / 60)));

  function get(name) {
    const ch = chaptersOf(name); if (!ch.length) return null;
    const open = ch.some(i => i.status === 'unread' || i.status === 'reading');
    const status = ch.every(done) ? 'read' : !open ? 'skipped' : ch.some(i => i.status === 'reading') ? 'reading' : 'unread';   // in Up next a book keeps its progress
    const late = f => ch.map(i => i[f]).filter(Boolean).sort((a, b) => time(b) - time(a))[0] || null;
    return { ch, id: 'book:' + name, book: name, title: name, author: ch[0].book_author, why: ch[0].book_author, kind: 'book', status, url: '',
      tags: [...new Set(ch.flatMap(i => i.tags))], added_at: late('added_at'), opened_at: late('opened_at'), finished_at: late('finished_at'),
      added_by: ch[0].added_by, started: ch.some(i => done(i) || i.progress > .004), minutes: Math.max(1, Math.round(sum(ch.filter(i => !done(i)), i => i.minutes))), progress: 0 };
  }
  // The shelf shows loose items and books, never loose chapters.
  const units = () => [...items.filter(i => !isCh(i)), ...[...new Set(items.filter(isCh).map(i => i.book))].map(get)];

  // The first open chapter after this one. Chapters you jumped over stay open but are not pulled in.
  const nextOpen = (ch, from) => ch.slice(from).find(i => !done(i)) || null;
  const nextAfter = it => { const ch = chaptersOf(it.book); return nextOpen(ch, ch.findIndex(i => i.id === it.id) + 1); };
  // Where "Continue" goes: what plays, else the chapter you were last in, else the one after the last you finished.
  function resume(b) {
    const p = b.ch.find(i => i.id === Listen.playingItem() && !done(i)); if (p) return p;
    const r = b.ch.filter(i => i.status === 'reading').sort((x, y) => time(y.opened_at) - time(x.opened_at))[0]; if (r) return r;
    const p2 = b.ch.filter(i => !done(i) && i.progress > .004).sort((x, y) => time(y.opened_at) - time(x.opened_at))[0]; if (p2) return p2;
    const d = b.ch.filter(done).sort((x, y) => time(y.finished_at) - time(x.finished_at))[0];
    return (d && nextOpen(b.ch, b.ch.indexOf(d) + 1)) || nextOpen(b.ch, 0) || b.ch[0];
  }

  /* ---------- live values: they move while it plays, without redrawing the buttons under your finger ---------- */
  const on = id => Listen.playing() && Listen.playingItem() === id;
  const playsBook = b => Listen.playing() && b.ch.some(i => i.id === Listen.playingItem());
  const LIVE = {
    pct: b => pctOf(b) + '%',
    left: b => finished(b) ? 'Finished' : len(left(b)) + ' left',
    now: b => { const c = resume(b); return finished(b) ? 'All chapters done' : `${esc(chName(c))}, ${len(dur(c) * (1 - frac(c)))} left`; },
    all: b => `${b.ch.length} chapters, ${len(total(b))} in all${rate() !== 1 ? ` at ${rate()}×` : ''}`,
    cta: b => finished(b) ? `${icon('undo')}<span>Start the book over</span>`
      : `${icon(playsBook(b) ? 'pause' : 'playf')}<span>${playsBook(b) ? 'Pause' : !b.started && pctOf(b) === 0 ? 'Listen to the whole book' : 'Continue listening'}<small>${LIVE.now(b)}</small></span>`,
    bookbtn: b => icon(playsBook(b) ? 'pause' : 'playf'),
    whole: b => `<span>Whole book: ${pctOf(b)}%, ${finished(b) ? 'finished' : len(left(b)) + ' left'}</span>`,
  };
  const LIVE_CH = {
    ch: i => { const f = frac(i), d = dur(i); return done(i) ? `Done, ${len(d)}` : f > .004 ? `${Math.max(1, Math.round(f * 100))}%, ${len(d * (1 - f))} left of ${len(d)}` : len(d); },
    chbtn: i => icon(on(i.id) ? 'pause' : 'playf'),
  };
  const live = (k, key, cls = '') => { const c = k in LIVE_CH, v = c ? byId(key) : get(key); return `<span class="${cls}" data-live="${k}" data-key="${esc(key)}">${v ? (c ? LIVE_CH : LIVE)[k](v) : ''}</span>`; };
  function paint() {
    const seen = {}, book = n => seen[n] ??= get(n);
    document.querySelectorAll('[data-live]').forEach(e => {
      const k = e.dataset.live, c = k in LIVE_CH, v = c ? byId(e.dataset.key) : book(e.dataset.key); if (!v) return;
      const h = (c ? LIVE_CH : LIVE)[k](v); if (e.dataset.was !== h) { e.innerHTML = h; e.dataset.was = h; }
      if (k === 'chbtn' || k === 'bookbtn') { const a = (c ? on(v.id) : playsBook(v)) ? 'Pause' : 'Play', b = e.closest('button'); if (b) b.setAttribute('aria-label', `${a} ${c ? chName(v) : v.title}`); }
    });
    document.querySelectorAll('[data-fill]').forEach(e => { const i = byId(e.dataset.fill); if (i) e.style.setProperty('--v', frac(i) * 100 + '%'); });
  }

  /* ---------- pieces ---------- */
  const segs = b => `<div class="segs" role="img" aria-label="${pctOf(b)}% of the book done">${b.ch.map(i => `<i style="flex:${Math.max(1, Math.round(dur(i) / 60))} 1 0"><b data-fill="${esc(i.id)}" style="--v:${frac(i) * 100}%"></b></i>`).join('')}</div>`;
  const href = name => 'book/' + encodeURIComponent(name);
  function row(b) {
    const fin = finished(b), fresh = !b.started && b.status !== 'reading';
    return `<div class="rowwrap bookrow" data-row="${esc(b.id)}"><div class="rowin"><button class="row" data-book="${esc(b.book)}"><div class="t">${isNew(b) ? '<i class="dot" title="New"></i>' : ''}<span>${esc(b.title)}</span></div>
      <div class="w">${fresh ? esc(b.author) : live('now', b.book)}</div>${fresh ? '' : segs(b)}
      <div class="meta"><span>${b.ch.length} chapters</span>${fresh || fin ? '' : live('pct', b.book)}${fin ? `<span>${len(total(b))}</span>` : live('left', b.book)}</div></button>
      ${fin ? '' : `<button class="pl-play sm" data-bookplay="${esc(b.book)}" aria-label="${playsBook(b) ? 'Pause' : 'Play'} ${esc(b.title)}">${live('bookbtn', b.book, 'ico')}</button>`}</div></div>`;
  }
  function list(b, cur, inSheet) {
    return b.ch.map(i => {
      const d = done(i), ring = `<span class="ring${d ? ' full' : ''}" data-fill="${esc(i.id)}" style="--v:${frac(i) * 100}%">${d ? icon('check', 'i sm') : ''}</span>`;
      return `<div class="ch${i.id === cur ? ' cur' : ''}${d ? ' done' : ''}"${inSheet ? '' : ` data-row="${esc(i.id)}"`}>${inSheet ? ring : `<button class="ringb" data-tick="${esc(i.id)}" aria-pressed="${d}" aria-label="Mark ${esc(chName(i))} as done">${ring}</button>`}
        <button class="open" ${inSheet ? `data-jump="${esc(i.id)}"` : `data-read="${esc(i.id)}"`}${i.id === cur ? ' aria-current="true"' : ''}><span class="t">${esc(chName(i))}</span>${live('ch', i.id, 's')}</button>
        ${inSheet ? '' : `<button class="pl-play sm ghost" data-chplay="${esc(i.id)}" aria-label="${on(i.id) ? 'Pause' : 'Play'} ${esc(chName(i))}">${live('chbtn', i.id, 'ico')}</button>`}</div>`;
    }).join('');
  }
  function page(name) {
    const b = get(name); if (!b) return '<p class="empty">This book is not on your shelf.</p>';
    const fin = finished(b);
    return `<div class="book"><h2>${esc(b.title)}</h2>${b.author ? `<p class="by">${esc(b.author)}</p>` : ''}
      <div class="big"><div class="nums"><b>${live('pct', name)} done</b>${live('left', name)}</div>${segs(b)}<div class="sub">${live('all', name)}</div></div>
      <div class="cta"><button class="btn ${fin ? 'ghost' : 'primary'}" ${fin ? `data-bookact="over" data-name="${esc(name)}"` : `data-bookplay="${esc(name)}"`}>${live('cta', name, 'ctain')}</button></div>
      <section><div class="sechead"><span class="label">Chapters</span></div>${list(b, fin ? null : resume(b).id)}</section></div>`;
  }

  /* ---------- in the reader ---------- */
  function readerHead(it) {
    const ch = chaptersOf(it.book), n = ch.findIndex(i => i.id === it.id) + 1;
    return `<button class="crumb" data-book="${esc(it.book)}">${esc(it.book)}</button><h1>${esc(chName(it))}</h1><p class="why">Chapter ${n} of ${ch.length}, ${live('ch', it.id)}</p>`;
  }
  function readerEnd(it) {
    const ch = chaptersOf(it.book), at = ch.findIndex(i => i.id === it.id), next = ch[at + 1], prev = ch[at - 1];
    return `<div class="ends">${done(it) ? '' : `<button class="btn primary block" data-chdone="${esc(it.id)}">${icon('check', 'i sm')}<span>Done with this chapter</span></button>`}
      ${[['Next chapter', next], ['Previous chapter', prev]].map(([t, i]) => i ? `<button class="coll" data-jump="${esc(i.id)}"><div class="body"><div class="s">${t}</div><div class="t">${esc(chName(i))}</div></div>${icon('chev', 'i sm')}</button>` : '').join('')}</div>`;
  }
  // The Chapters button in the reader bar, and the whole-book line under the player.
  function readerBar(it) {
    const c = isCh(it); $('rChap').hidden = !c; $('rBook').hidden = !c;
    $('rBook').innerHTML = c ? live('whole', it.book) + `<span class="go">${icon('list', 'i sm')}Chapters</span>` : '';
  }
  function chapterSheet() {
    const it = S.readId && byId(S.readId); if (!isCh(it)) return; const b = get(it.book);
    openSheet('chapters', b.title, list(b, it.id, true));
    const c = $('shBody').querySelector('.cur'); if (c) $('shBody').scrollTop = Math.max(0, c.offsetTop - $('shBody').offsetTop - 140);
  }
  const go = (id, listen) => { closeSheet(); if (S.readId === id) return; S.listenNext = !!listen; location.hash = 'read/' + encodeURIComponent(id); };
  // Jump to a chapter. If the voice was reading the one you leave, it goes with you.
  const jump = id => go(id, Listen.playing() && Listen.isOpenFor(S.readId));

  /* ---------- playing ---------- */
  const markReading = it => { if (done(it)) return; const f = { status: 'reading', opened_at: new Date().toISOString() }; Object.assign(it, f); api('PATCH', '/api/items/' + encodeURIComponent(it.id), f).catch(() => {}); };
  function playChapter(id) {
    const it = byId(id); if (!it) return;
    if (Listen.playingItem() === id) return Listen.toggle();
    markReading(it); render(); Listen.playItem(id);
  }
  const playBook = name => { const b = get(name); if (b) playChapter(resume(b).id); };
  // Called when a chapter has been heard to the end. Returns the chapter to go on with.
  function heard(id) {
    const it = byId(id); if (!isCh(it)) return null;
    const keep = nextAfter(it) ? null : keepGoing(it); if (keep) markReading(keep);
    if (!done(it)) { Object.assign(it, { status: 'read', progress: 1, finished_at: new Date().toISOString() }); api('PATCH', '/api/items/' + encodeURIComponent(id), { status: 'read' }).catch(e => toast('Not saved: ' + e.message)); }
    const next = nextAfter(it);
    if (next) { markReading(next); toast(`Next: ${chName(next)}`); }
    else toast(finished(get(it.book)) ? `${it.book} is finished` : 'That was the last chapter. Some earlier ones are still open.');
    return next;
  }

  /* ---------- marking, with undo ---------- */
  async function setMany(list, f, msg) {
    if (!list.length) return;
    const prev = list.map(i => ({ id: i.id, f: { status: i.status, progress: i.progress || 0 } }));
    const send = async todo => {
      todo.forEach(x => { const it = byId(x.id); if (it) Object.assign(it, x.f); }); refresh();
      try { const r = await Promise.all(todo.map(x => api('PATCH', '/api/items/' + encodeURIComponent(x.id), x.f))); r.forEach(x => Object.assign(byId(x.item.id) || {}, x.item)); refresh(); return true; }
      catch (e) { toast('Not saved: ' + e.message); load(); return false; }
    };
    if (await send(list.map(i => ({ id: i.id, f: { ...(typeof f === 'function' ? f(i) : f) } })))) toast(msg, () => send(prev));
  }
  const FRESH = { status: 'unread', progress: 0 }, READ = { status: 'read', progress: 1 };
  function tick(id) {
    const it = byId(id); if (!it) return;
    const next = done(it) ? null : keepGoing(it);
    if (done(it)) { Listen.forget([it]); setMany([it], { status: get(it.book).status === 'unread' ? 'unread' : 'reading', progress: 0 }, `${chName(it)} is open again`); }
    else setMany(next ? [it, next] : [it], i => i === it ? READ : { status: 'reading' }, `${chName(it)} is done`);
  }
  // The only chapter you were in is done: the next open one takes over, so the book stays under Reading now.
  function keepGoing(it) {
    const ch = chaptersOf(it.book); if (it.status !== 'reading' || ch.some(i => i !== it && i.status === 'reading')) return null;
    return nextAfter(it) || ch.find(i => i !== it && !done(i)) || null;
  }
  function restart(id) {
    const it = byId(id); if (!it) return;
    if (Listen.playingItem() === id) Listen.close(false);
    Listen.forget([it]);
    setMany([it], { status: get(it.book).status === 'unread' ? 'unread' : 'reading', progress: 0 }, `${chName(it)} starts from the top`);
    if (S.readId === id) reader.scrollTop = 0;
  }
  function act(what, name) {
    const b = get(name); if (!b) return; closeSheet();
    const mine = b.ch.some(i => i.id === Listen.playingItem());
    if (what === 'finish') { if (mine) Listen.close(false); setMany(b.ch.filter(i => !done(i)), READ, `${name} is finished`); }
    if (what === 'over') { if (mine) Listen.close(false); Listen.forget(b.ch); setMany(b.ch, i => i === b.ch[0] && b.status !== 'unread' ? { status: 'reading', progress: 0 } : FRESH, 'Back to the start'); }
    if (what === 'later') { if (mine) Listen.close(); setMany(b.ch.filter(i => i.status === 'reading' || i.status === 'skipped'), { status: 'unread' }, 'Moved to Up next'); }
    if (what === 'now') { const c = resume(b); setMany([c], { status: 'reading' }, 'Moved to Reading now'); }
    if (what === 'remove') { if (mine) Listen.close(); removeBook(b); }
    if (what === 'skip') { if (mine) Listen.close(false); setMany(b.ch.filter(i => !done(i)), { status: 'skipped' }, `${name} is skipped`); }
  }
  // Same as Remove on a note: the server keeps it, and Undo brings it back.
  async function removeBook(b) {
    const ids = b.ch.map(i => i.id), each = (m, x) => Promise.all(ids.map(id => api(m, '/api/items/' + encodeURIComponent(id) + x)));
    items = items.filter(i => !ids.includes(i.id)); if (S.book === b.book) location.hash = 'shelf'; else render();
    try { await each('DELETE', ''); toast('Removed', async () => { await each('POST', '/restore').catch(e => toast(e.message)); await load(); }); }
    catch (e) { toast('Not removed: ' + e.message); load(); }
  }
  const SEP = '<div class="msep"></div>';
  // Long press, right click or the 3 dots on a book.
  function menuItems(name) {
    const b = get(name); if (!b) return ''; const n = esc(name), fin = finished(b), mi = (a, ic, t, cls = '') => `<button class="mi${cls}" data-bookact="${a}" data-name="${n}">${icon(ic, 'i sm')}${t}</button>`;
    return (fin ? '' : b.status === 'reading' ? mi('later', 'shelf', 'Move to Up next') : mi('now', 'play', 'Move to Reading now'))
      + (b.status === 'skipped' ? mi('later', 'shelf', 'Move to Up next') : '') + (fin ? '' : mi('finish', 'check', 'Mark as finished') + (b.status === 'skipped' ? '' : mi('skip', 'skip', 'Skip')))
      + (b.started || fin ? SEP + mi('over', 'undo', 'Start the book over') : '') + SEP + mi('remove', 'trash', 'Remove', ' danger');
  }
  // The same for one chapter.
  function chMenuItems(it) {
    const id = esc(it.id), here = S.readId === it.id;
    return (here ? '' : `<button class="mi" data-chplay="${id}">${icon(on(it.id) ? 'pause' : 'headphones', 'i sm')}${on(it.id) ? 'Pause' : 'Listen'}</button><button class="mi" data-read="${id}" data-as="read">${icon('read', 'i sm')}Read</button>` + SEP)
      + `<button class="mi" data-tick="${id}">${icon(done(it) ? 'undo' : 'check', 'i sm')}${done(it) ? 'Mark as not done' : 'Mark as done'}</button>`
      + (!done(it) && frac(it) > .004 ? `<button class="mi" data-restart="${id}">${icon('undo', 'i sm')}Start this chapter over</button>` : '');
  }

  document.addEventListener('click', e => {
    const t = e.target.closest('[data-book],[data-bookplay],[data-chplay],[data-tick],[data-restart],[data-jump],[data-chdone],[data-bookact],#rChap,#rBook,#bookMore'); if (!t) return;
    const d = t.dataset;
    if (Date.now() - swallow < 350 && t.closest('[data-row]')) return;   // the finger lifting after a long press
    if (t.matches('.mi')) { closePop(); closeSheet(); }
    if (d.book) { closeSheet(); S.searching = false; location.hash = href(d.book); }
    else if (d.bookplay) playBook(d.bookplay);
    else if (d.chplay) playChapter(d.chplay);
    else if (d.tick) tick(d.tick);
    else if (d.restart) restart(d.restart);
    else if (d.jump) jump(d.jump);
    else if (d.chdone) { const it = byId(d.chdone), n = nextAfter(it), k = n ? null : keepGoing(it); if (k) patch(k.id, { status: 'reading' }); patch(it.id, { status: 'read' }); if (Listen.isOpenFor(it.id)) Listen.close(); if (n) { markReading(n); go(n.id); } else location.hash = href(it.book); toast(n ? `Next: ${chName(n)}` : finished(get(it.book)) ? `${it.book} is finished` : 'Some chapters are still open'); }
    else if (d.bookact) act(d.bookact, d.name);
    else if (t.id === 'bookMore') openMenu('book:' + S.book, t);
    else chapterSheet();
  });

  return { menuItems, chMenuItems, units, get, isCh, chName, row, page, readerHead, readerEnd, readerBar, paint, heard, nextAfter, left: name => LIVE.left(get(name)), href };
})();
