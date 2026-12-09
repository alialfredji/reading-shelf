#!/usr/bin/env python3
"""One-time export of the Obsidian reading folder to import.json for the Reading shelf.

Item metadata (kind, status, who added, minutes, tags) is set by hand below, from
reading-inventory.md on 2026-12-09. Note text is read from the folder.
Run: python3 scripts/export-obsidian.py  ->  import.json   (then: npm run import)
"""
import json, re, sys
from pathlib import Path

SRC = Path(sys.argv[1] if len(sys.argv) > 1 else Path.home() / "Obsidian/Default/_default/reading")
OUT = Path(__file__).resolve().parent.parent / "import.json"
SKIP = {"AGENTS.md", "reading-inventory.md", "substack-saved-articles.md"}

# file, title, why, kind, status, added, by, minutes, url, tags
ITEMS = [
 ("matt-pocock-ai-hero-reading","Matt Pocock, AI Hero","Dip in for 10 min. Agent setup, testing, review.","course","reading","2026-11-21","claude",10,"https://www.aihero.dev",["ai-coding","agents"]),
 ("weekly-world-brief-2026-12-06","World brief, 6 Dec","The week 29 Nov to 6 Dec in 5 lines, then details.","digest","unread","2026-12-06","digest",5,"",["world-news"]),
 ("ai-newsletter-digest-2026-12-06","AI digest, 6 Dec","Post-quantum encryption push, Anthropic delays next model, Cursor is now Grok Build.","digest","unread","2026-12-06","digest",8,"",["ai-news"]),
 ("the-core-skills-for-2032","Core skills for 2032","Which skills employers want by 2032 (WEF report). Start at section 2.","research","unread","2026-12-06","claude",15,"",["career"]),
 ("anti-slop-skills-kit","Anti-slop skills kit","12 agent skills in one repo to test. Start with the README.","article","unread","2026-12-02","claude",10,"",["agents","writing"]),
 ("weekly-world-brief-2026-11-29","World brief, 29 Nov","Last week in world news, simple words.","digest","unread","2026-11-29","digest",5,"",["world-news"]),
 ("ai-newsletter-digest-2026-11-29","AI digest, 29 Nov","AI news 24 to 29 Nov.","digest","unread","2026-11-29","digest",8,"",["ai-news"]),
 ("unblocked-context-engine-research-and-build-ideas","Unblocked research","How a context engine for coding agents works and what to build yourself.","research","unread","2026-11-25","claude",10,"",["agents","build-idea"]),
 ("designed-to-scale-system-design-course","Designed to Scale","Free interactive system design course. 40 animated lessons, about 8 h.","course","unread","2026-11-24","you",480,"https://designed-to-scale.vercel.app/#/",["system-design"]),
 ("ai-newsletter-digest-2026-11-24","AI digest, 24 Nov","AI news 16 to 24 Nov. Code review tools, new models.","digest","unread","2026-11-24","digest",8,"",["ai-news"]),
 ("watch-me-ship-a-21000-line-feature-matt-pocock","Ship a 21,000-line feature","Matt Pocock builds a big feature live with his skills repo.","video","unread","2026-11-21","claude",60,"https://www.aihero.dev/watch-me-ship-a-21-000-line-feature-with-mattpocock-skills~ez95n",["ai-coding","agents"]),
 ("how-the-claude-code-team-does-code-review","Claude Code team: code review","How Anthropic reviews AI-written code.","article","unread","2026-11-18","claude",14,"",["ai-coding","quality"]),
 ("ai-newsletter-digest-2026-11-16","AI digest, 16 Nov","AI workflows, tools, research.","digest","unread","2026-11-16","digest",8,"",["ai-news"]),
 ("software-quality-and-ai-a-practical-reading-paper","Software quality and AI","What to test and review, with templates. Overview, paper, then starter kit.","research","unread","2026-11-13","claude",30,"",["quality","ai-coding"]),
 ("software-factory-fieldbook-and-resources","Software Factory fieldbook","Big guide plus 43 links. For self-study and teaching.","research","unread","2026-11-12","claude",45,"",["ai-coding","teaching"]),
 ("supercut-functionality-and-build-blueprint","Supercut blueprint","How to build a Supercut clone. Features, architecture, plan.","research","unread","2026-11-12","claude",20,"",["build-idea"]),
 ("local-voice-models-reading-cloning-and-dictation","Local voice models","Which models for a private Mac read-aloud or dictation app.","research","unread","2026-11-12","claude",15,"",["build-idea","voice"]),
 ("purpose-and-profit-dan-koe","Purpose and Profit","Dan Koe. Short book on meaningful work and earning from what you know.","book","unread","2026-11-10","you",120,"",["business","life"]),
 ("how-the-claude-code-team-thinks-about-verification","Claude Code team: verification","How to prove agent changes work.","article","read","2026-11-20","claude",10,"",["ai-coding","quality"]),
 ("weekly-world-brief-2026-11-22","World brief, 22 Nov","AI stock sell-off.","digest","read","2026-11-22","digest",5,"",["world-news"]),
 ("weekly-world-brief-2026-11-15","World brief, 15 Nov","","digest","read","2026-11-15","digest",5,"",["world-news"]),
 ("ali-alfredji-personal-context-reference","Personal context reference","Your own context note.","note","read","2026-11-19","claude",5,"",["me"]),
 ("rethinking-claude-code-best-practices-model-independent-agents","Model-independent agents","Read. Video not watched.","article","read","2026-11-13","claude",15,"",["agents"]),
 ("how-to-be-good-at-life-ben-meer","How to Be Good at Life","PDF read. Video not watched.","book","read","2026-11-12","you",60,"",["life"]),
 ("anthropic-ipo-roadshow","Anthropic IPO roadshow","Read in week 46.","article","read","2026-11-11","claude",15,"",["ai-news","business"]),
 ("increase-your-slope","Increase Your Slope","","article","read","2026-11-08","you",10,"",["career"]),
 ("ai-native-sdlc-playbook","AI-native SDLC playbook","Article read. PDF unread.","research","read","2026-11-06","claude",20,"",["ai-coding","teaching"]),
 ("weekly-world-brief-2026-11-14","World brief, 14 Nov","","digest","read","2026-11-14","digest",5,"",["world-news"]),
 ("weekly-world-brief-2026-11-06-to-2026-11-08-simple","World news, 6 and 8 Nov","In simple words.","digest","read","2026-11-10","digest",5,"",["world-news"]),
 ("ai-newsletter-digest-2026-11-06-browse","AI digest, 6 Nov","","digest","read","2026-11-06","digest",8,"",["ai-news"]),
 ("codex-motion-graphics-and-visual-design","Codex motion graphics vs Claude","","research","skipped","2026-11-12","claude",10,"",["design"]),
]

def strip_yaml(t):
    return re.sub(r"\A---\n.*?\n---\n", "", t, flags=re.S)

STATUS_LINE = re.compile(r"^\s*(?:[-*]\s*)?(?:\*\*)?(?:status|added|stopping point|later|captured)(?:\*\*)?\s*:.*$|^\s*(?:unread|read)\.\s.*#unread.*$|^\s*added \d{4}-\d\d-\d\d\. status:.*$", re.I)

docs_raw = {}
for p in sorted(SRC.rglob("*.md")):
    if p.name in SKIP:
        continue
    slug = p.relative_to(SRC).with_suffix("").as_posix()
    docs_raw[slug] = strip_yaml(p.read_text(encoding="utf-8"))

item_ids = {i[0] for i in ITEMS}

def convert(md):
    def link(m):
        name, label = m.group(1).strip(), (m.group(3) or m.group(1)).strip()
        if name in item_ids:
            return f"[{label}](#read/{name})"
        if name in docs_raw:
            return f"[{label}](#note/{name})"
        if name == "reading-inventory":
            return "your reading shelf"
        return f"{label} (file in the Obsidian archive)"
    md = re.sub(r"!\[\[([^\]]+)\]\]", lambda m: f"*Attachment {m.group(1).split('|')[0]} is in the Obsidian archive.*", md)
    md = re.sub(r"\[\[([^\]|#\\]+)(#[^\]|\\]*)?(?:\\?\|([^\]]+))?\]\]", link, md)
    lines = [l for l in md.splitlines() if not STATUS_LINE.match(l) and l.strip() != "#"]
    out = "\n".join(lines).strip()
    return re.sub(r"\A#\s+.+\n+", "", out)  # title is shown by the app

def title_of(md, slug):
    m = re.search(r"^#\s+(.+)$", md, re.M)
    return m.group(1).strip() if m else slug.split("/")[-1].replace("-", " ").capitalize()

items, docs = [], []
for f, title, why, kind, status, added, by, mins, url, tags in ITEMS:
    body = convert(docs_raw.get(f, ""))
    items.append(dict(id=f, title=title, why=why, kind=kind, status=status, added_at=added + "T12:00:00+01:00",
                      added_by=by, minutes=mins, url=url, tags=tags, body_md=body, body_status="ok" if body else "none"))
for slug, md in docs_raw.items():
    if slug not in item_ids:
        docs.append(dict(slug=slug, title=title_of(md, slug), body_md=convert(md)))

row = re.compile(r"^\|\s*(\d+)\s*\|\s*\[(.+?)\]\((\S+?)\)\s*\|\s*(.*?)\s*\|\s*(.*?)\s*\|\s*(.*?)\s*\|\s*(.*?)\s*\|\s*(.*?)\s*\|")
for line in (SRC / "substack-saved-articles.md").read_text(encoding="utf-8").splitlines():
    m = row.match(line)
    if not m:
        continue
    n, title, link, pub, published, saved, rt, access = m.groups()
    n = int(n)
    tags = ["substack-saved"] + (["top-pick"] if n <= 8 else []) + (["paid"] if "paid" in access else [])
    items.append(dict(id=f"ss-{n}", title=title.replace("\\|", "|"), why=pub.replace("\\|", "|"), kind="article", status="unread",
                      added_at=(saved if re.match(r"\d{4}-", saved) else "2026-11-24") + "T12:00:00+01:00", added_by="substack",
                      minutes=int(re.sub(r"\D", "", rt) or 10), url=link, tags=tags, body_md="", body_status="pending"))

OUT.write_text(json.dumps({"items": items, "docs": docs}, ensure_ascii=False))
print(f"{len(items)} items ({sum(1 for i in items if i['body_md'])} with text), {len(docs)} linked notes, {OUT.stat().st_size // 1024} KB -> {OUT}")
