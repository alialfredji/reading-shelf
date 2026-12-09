// Saves a clean, readable copy of a web page so it can be read inside the shelf.
import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import { parseHTML } from 'linkedom';
import { Readability } from '@mozilla/readability';
import TurndownService from 'turndown';
import { estimateMinutes } from './db.mjs';

const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140 Safari/537.36 ReadingShelf/1.0';
const MAX_BYTES = 6 * 1024 * 1024;

function privateIp(ip) {
  if (isIP(ip) === 6) {
    const l = ip.toLowerCase();
    if (l === '::1' || l.startsWith('fc') || l.startsWith('fd') || l.startsWith('fe80') || l === '::') return true;
    const m = l.match(/::ffff:(\d+\.\d+\.\d+\.\d+)$/); return m ? privateIp(m[1]) : false;
  }
  const [a, b] = ip.split('.').map(Number);
  return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224;
}

export async function assertPublicUrl(raw) {
  let u; try { u = new URL(raw); } catch { throw new Error('Not a valid link'); }
  if (!/^https?:$/.test(u.protocol)) throw new Error('Only http and https links');
  if (u.username || u.password) throw new Error('Links with passwords are not allowed');
  const host = u.hostname.replace(/^\[|\]$/g, '');
  const addrs = isIP(host) ? [{ address: host }] : await lookup(host, { all: true });
  if (!addrs.length || addrs.some(a => privateIp(a.address))) throw new Error('That address is not on the public internet');
  return u;
}

async function get(url, accept = 'text/html') {
  let current = url;
  for (let hop = 0; hop < 5; hop++) {
    await assertPublicUrl(current);
    const res = await fetch(current, { redirect: 'manual', headers: { 'user-agent': UA, accept }, signal: AbortSignal.timeout(20000) });
    if (res.status >= 300 && res.status < 400 && res.headers.get('location')) { current = new URL(res.headers.get('location'), current).href; continue; }
    if (!res.ok) throw new Error(`The site answered ${res.status}`);
    const len = Number(res.headers.get('content-length') || 0);
    if (len > MAX_BYTES) throw new Error('Page is too large');
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length > MAX_BYTES) throw new Error('Page is too large');
    return { finalUrl: current, type: res.headers.get('content-type') || '', text: buf.toString('utf8') };
  }
  throw new Error('Too many redirects');
}

const td = new TurndownService({ headingStyle: 'atx', codeBlockStyle: 'fenced', bulletListMarker: '-' });
td.remove(['script', 'style', 'noscript', 'iframe', 'form', 'button']);

export function guessKind(url) {
  const u = String(url).toLowerCase();
  if (/youtube\.com|youtu\.be|vimeo\.com|loom\.com/.test(u)) return 'video';
  if (/spotify\.com\/episode|podcasts\.apple|overcast\.fm|pocketcasts/.test(u)) return 'podcast';
  if (/\.pdf($|\?)/.test(u)) return 'research';
  return 'article';
}

/** Returns { title, body_md, body_status, body_note, minutes, kind } and never throws. */
export async function fetchReadable(url) {
  const kind = guessKind(url);
  try {
    if (kind === 'video' && /youtu/.test(url)) {
      const o = await get(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(url)}`, 'application/json');
      const j = JSON.parse(o.text);
      return { title: j.title, body_md: '', body_status: 'none', body_note: `Video by ${j.author_name}. Watch it on YouTube.`, minutes: 0, kind };
    }
    const page = await get(url);
    if (!/html/.test(page.type)) return { title: '', body_md: '', body_status: 'none', body_note: 'Not a web page. Open the original.', minutes: 0, kind };
    const { document } = parseHTML(page.text);
    const base = document.createElement('base'); base.setAttribute('href', page.finalUrl); document.head?.prepend(base);
    const paywalled = !!document.querySelector('.paywall, [data-testid="paywall"], .paywall-title');
    const art = new Readability(document, { charThreshold: 400 }).parse();
    if (!art || !art.content) return { title: document.title || '', body_md: '', body_status: 'failed', body_note: 'Could not find the article text. Open the original.', minutes: 0, kind };
    const { document: d2 } = parseHTML(`<div id="r">${art.content}</div>`);
    d2.querySelectorAll('a[href]').forEach(a => { try { a.setAttribute('href', new URL(a.getAttribute('href'), page.finalUrl).href); } catch {} });
    d2.querySelectorAll('img[src]').forEach(i => { try { i.setAttribute('src', new URL(i.getAttribute('src'), page.finalUrl).href); } catch {} });
    const md = td.turndown(d2.getElementById('r').innerHTML).trim();
    return {
      title: art.title || document.title || '', body_md: md, kind,
      body_status: paywalled ? 'preview' : 'ok',
      body_note: paywalled ? 'Paid post: this is only the free preview. Open the original for the rest.' : '',
      minutes: estimateMinutes(md),
      why: art.excerpt ? String(art.excerpt).slice(0, 200) : '',
    };
  } catch (e) {
    return { title: '', body_md: '', body_status: 'failed', body_note: `Could not save a copy: ${e.message}.`, minutes: 0, kind };
  }
}
