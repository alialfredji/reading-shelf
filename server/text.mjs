// Markdown or pasted text -> segments to speak.
// Each segment is one sentence (or a short run of them) inside a paragraph, so the player can highlight
// the sentence being read and start from any sentence.
const MAX = 320;

export function toBlocks(md) {
  let s = String(md).replace(/\r\n?/g, '\n');
  s = s.replace(/```[\s\S]*?```/g, '\n')            // code blocks: skipped
       .replace(/<!--[\s\S]*?-->/g, '')
       .replace(/<\/?(details|summary|div|span|br|p|sup|sub)[^>]*>/gi, '\n');
  const blocks = [];
  let para = [];
  const flush = (kind = 'p') => { const t = clean(para.join(' ')); if (t) blocks.push({ kind, text: t }); para = []; };
  for (const raw of s.split('\n')) {
    const line = raw.trim();
    if (!line) { flush(); continue; }
    if (/^\|?\s*:?-{3,}/.test(line)) continue;                       // table divider
    if (/^#{1,6}\s/.test(line)) { flush(); const t = clean(line.replace(/^#+\s*/, '')); if (t) blocks.push({ kind: 'h', text: t }); continue; }
    if (/^([-*+]|\d+[.)])\s+/.test(line)) { flush(); const t = clean(line.replace(/^([-*+]|\d+[.)])\s+/, '')); if (t) blocks.push({ kind: 'li', text: t }); continue; }
    if (/^\|.*\|$/.test(line)) { flush(); const cells = line.slice(1, -1).split('|').map(clean).filter(Boolean); if (cells.length) blocks.push({ kind: 'li', text: cells.join(', ') + '.' }); continue; }
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(line)) { flush(); continue; }
    if (/^!\[/.test(line)) continue;                                  // image line
    para.push(line.replace(/^>\s?/, ''));
  }
  flush();
  return blocks;
}

function clean(t) {
  return t
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')                // images
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')             // links -> text
    .replace(/<https?:[^>]+>/g, '')
    .replace(/https?:\/\/\S+/g, 'link')
    .replace(/`([^`]*)`/g, '$1')
    .replace(/(\*\*|__)(.*?)\1/g, '$2').replace(/(^|\W)[*_]([^*_]+)[*_](?=\W|$)/g, '$1$2')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .replace(/\s+/g, ' ').trim();
}

const SENT = /[^.!?…]+(?:[.!?…]+["'”’)\]]*|$)\s*/g;
export function sentences(text) {
  const out = []; let m; SENT.lastIndex = 0;
  while ((m = SENT.exec(text)) && m[0]) out.push({ from: m.index, to: m.index + m[0].trimEnd().length });
  // merge pieces that are too short to be sentences ("e.g." "U.S.")
  const merged = [];
  for (const s of out) {
    const prev = merged[merged.length - 1];
    if (prev && (s.to - s.from < 18 || prev.to - prev.from < 12) && s.to - prev.from < MAX) prev.to = s.to;
    else merged.push({ ...s });
  }
  // split very long ones at commas or spaces
  const res = [];
  for (const s of merged) {
    let a = s.from;
    while (s.to - a > MAX) {
      const win = text.slice(a, a + MAX);
      let cut = Math.max(win.lastIndexOf(', '), win.lastIndexOf('; '), win.lastIndexOf(': '));
      if (cut < MAX / 3) cut = win.lastIndexOf(' ');
      if (cut <= 0) cut = MAX;
      res.push({ from: a, to: a + cut + 1 }); a = a + cut + 1;
      while (text[a] === ' ') a++;
    }
    res.push({ from: a, to: s.to });
  }
  return res.filter(s => /[\p{L}\p{N}]/u.test(text.slice(s.from, s.to)));
}

// What the voice should say for a piece of display text. Display text stays as written.
export function speakable(t) {
  return t.replace(/&/g, ' and ').replace(/\s+/g, ' ').trim();
}

export function toSegments(md) {
  const blocks = toBlocks(md);
  const segs = [];
  blocks.forEach((b, para) => {
    for (const s of sentences(b.text)) {
      const text = b.text.slice(s.from, s.to);
      segs.push({ para, kind: b.kind, from: s.from, text, speak: speakable(text) + (b.kind !== 'p' && !/[.!?:]$/.test(text) ? '.' : '') });
    }
  });
  return { blocks, segs };
}
