import { createMcpHandler, McpServer } from '@modelcontextprotocol/server';
import * as z from 'zod';
import * as db from './db.mjs';
import { fetchReadable, guessKind, assertPublicUrl } from './fetcher.mjs';

const APP = process.env.PUBLIC_WEB_URL || 'https://read.zayl.dev';

const INSTRUCTIONS = `This is Ali's reading list, also called his reading shelf (${APP}).
It is the only place for things Ali wants to read, watch or listen to later. It replaces the old Obsidian reading folder; never save reading items to Obsidian.
When Ali says "add this to my reading list", "save this to read", "put it on my shelf" or similar, call add_to_reading_list.
When he asks what to read, what he is reading now, or to continue something, use list_reading and get_reading_item.
Rules:
- One item per thing to read. add_to_reading_list already refuses a link that is on the list, so do not add twice.
- "why" is one short plain sentence: what it is and why Ali saved it. No hype.
- For a digest, report or research note you wrote yourself, pass the full text as body_markdown so Ali reads it inside the shelf.
- A book with its text: one item per chapter, all with the same book name, plus book_author, chapter (its name) and chapter_number (1, 2, 3 in reading order). The shelf shows them as one book and plays them in a row. Never save the parts of a book as loose items.
- For a link, the shelf saves a readable copy by itself. Do not paste the article into body_markdown.
- Only change status when Ali says so (started, finished, skip). Never guess that he read something.
- After adding, tell Ali the title and the link the tool returns.`;

const item = it => ({
  id: it.id, title: it.title, why: it.why, kind: it.kind, status: it.status, url: it.url, tags: it.tags,
  added: new Date(it.added_at).toISOString().slice(0, 10), added_by: it.added_by, minutes: it.minutes,
  progress_percent: Math.round((it.progress || 0) * 100), stopped_at: it.place || undefined,
  ...(it.book ? { book: it.book, book_author: it.book_author || undefined, chapter: it.chapter || undefined, chapter_number: it.chapter_no } : {}),
  readable_copy: it.body_status, link: `${APP}/#read/${encodeURIComponent(it.id)}`,
});
const text = obj => ({ content: [{ type: 'text', text: JSON.stringify(obj, null, 1) }] });

const BOOK_FIELDS = {
  book: z.string().max(300).optional().describe('Only for one chapter of a book: the name of the book, the same for every chapter'),
  book_author: z.string().max(300).optional().describe('Who wrote the book'),
  chapter: z.string().max(300).optional().describe('Name of this chapter, e.g. "2. Unexpected"'),
  chapter_number: z.number().int().min(1).max(9999).optional().describe('Place in the book, counted from 1'),
};
const bookPatch = a => ({ ...(a.book !== undefined ? { book: a.book } : {}), ...(a.book_author !== undefined ? { book_author: a.book_author } : {}),
  ...(a.chapter !== undefined ? { chapter: a.chapter } : {}), ...(a.chapter_number !== undefined ? { chapter_no: a.chapter_number } : {}) });

function build() {
  const s = new McpServer({ name: 'reading-shelf', version: '1.0.0' }, { capabilities: { tools: {} }, instructions: INSTRUCTIONS });

  s.registerTool('add_to_reading_list', {
    title: 'Add to reading list',
    description: 'Save a link, book, video or a note you wrote to Ali\'s reading list. Give url for anything online. Give title alone for a book or offline item. Give body_markdown only for text you wrote (digests, research notes).',
    inputSchema: z.object({
      url: z.string().url().optional().describe('Link to the article, video, podcast, PDF or course'),
      title: z.string().max(300).optional().describe('Title. Optional when url is given: the page title is used'),
      why: z.string().max(500).optional().describe('One short sentence: what it is and why Ali saved it'),
      kind: z.string().max(24).optional().describe('article, video, podcast, course, research, book, digest, note, or another one-word kind'),
      tags: z.array(z.string().max(40)).max(12).optional().describe('Short lowercase tags, e.g. agents, career'),
      start_reading: z.boolean().optional().describe('True only if Ali says he is starting it now'),
      body_markdown: z.string().max(400000).optional().describe('Full text in Markdown, only for something you wrote'),
      ...BOOK_FIELDS,
      added_by: z.enum(['claude', 'digest', 'you']).optional().describe('digest for scheduled digests, you when Ali typed it himself, otherwise claude'),
    }),
  }, async (a) => {
    if (!a.url && !a.title) return { ...text({ error: 'Give a url or a title.' }), isError: true };
    if (a.url) {
      try { await assertPublicUrl(a.url); } catch (e) { return { ...text({ error: e.message }), isError: true }; }
      const dup = await db.findByUrl(a.url);
      if (dup) return text({ already_on_list: true, item: item(dup) });
    }
    let fetched = null;
    if (a.url && !a.body_markdown) fetched = await fetchReadable(a.url);
    const id = await db.addItem({
      title: a.title || fetched?.title || a.url, why: a.why || '', kind: a.kind || fetched?.kind || (a.url ? guessKind(a.url) : 'book'),
      status: a.start_reading ? 'reading' : 'unread', url: a.url || '', added_by: a.added_by || 'claude',
      tags: a.tags || [], body_md: a.body_markdown || fetched?.body_md || '', minutes: fetched?.minutes || 0,
      body_status: a.body_markdown ? 'ok' : (fetched ? fetched.body_status : 'none'), body_note: fetched?.body_note || '', ...bookPatch(a),
    });
    return text({ added: true, item: item(await db.getItem(id)) });
  });

  s.registerTool('list_reading', {
    title: 'List reading list',
    description: 'List items on Ali\'s reading list. status "reading" = what he is reading now; "open" = unread plus reading.',
    inputSchema: z.object({
      status: z.enum(['open', 'unread', 'reading', 'read', 'skipped', 'all']).optional().describe('Default open'),
      tag: z.string().optional(), query: z.string().max(200).optional().describe('Words to find in title, note, link or tags'),
      limit: z.number().int().min(1).max(200).optional().describe('Default 50'),
    }),
    annotations: { readOnlyHint: true },
  }, async (a) => {
    const rows = await db.listItems({ status: a.status || 'open', tag: a.tag, query: a.query, limit: a.limit || 50 });
    return text({ count: rows.length, items: rows.map(item) });
  });

  s.registerTool('get_reading_item', {
    title: 'Get one reading item',
    description: 'Get one item, optionally with its saved readable text (to discuss or quiz Ali on it).',
    inputSchema: z.object({ id: z.string(), include_text: z.boolean().optional() }),
    annotations: { readOnlyHint: true },
  }, async (a) => {
    const it = await db.getItem(a.id);
    if (!it) return { ...text({ error: 'No item with that id' }), isError: true };
    return text({ item: item(it), text: a.include_text ? it.body_md.slice(0, 120000) : undefined });
  });

  s.registerTool('update_reading_item', {
    title: 'Update a reading item',
    description: 'Change status, tags, kind, note, stopping point, or which book and chapter it is. Only change status when Ali says so.',
    inputSchema: z.object({
      id: z.string(),
      status: z.enum(['unread', 'reading', 'read', 'skipped']).optional(),
      add_tags: z.array(z.string()).max(12).optional(), remove_tags: z.array(z.string()).max(12).optional(),
      kind: z.string().max(24).optional(), title: z.string().max(300).optional(), why: z.string().max(500).optional(),
      ...BOOK_FIELDS,
      stopped_at: z.string().max(200).optional().describe('Heading, page or minute where Ali stopped'),
    }),
  }, async (a) => {
    const it = await db.getItem(a.id);
    if (!it) return { ...text({ error: 'No item with that id' }), isError: true };
    const patch = bookPatch(a);
    for (const k of ['status', 'kind', 'title', 'why']) if (a[k] !== undefined) patch[k] = a[k];
    if (a.stopped_at !== undefined) patch.place = a.stopped_at;
    if (a.add_tags || a.remove_tags) {
      const rm = new Set((a.remove_tags || []).map(db.cleanTag));
      patch.tags = [...it.tags.filter(t => !rm.has(t)), ...(a.add_tags || [])];
    }
    return text({ updated: true, item: item(await db.updateItem(a.id, patch)) });
  });

  s.registerTool('remove_from_reading_list', {
    title: 'Remove from reading list',
    description: 'Remove an item only when Ali asks. It can be restored from the server if needed.',
    inputSchema: z.object({ id: z.string() }),
    annotations: { destructiveHint: true },
  }, async (a) => text({ removed: await db.removeItem(a.id) }));

  return s;
}

export const mcpHandler = createMcpHandler(build);
