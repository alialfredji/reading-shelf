-- Reading shelf schema. One row per thing to read; extra notes linked from items live in docs.
create table if not exists items (
  id          text primary key,
  title       text not null,
  why         text not null default '',
  kind        text not null default 'article',
  status      text not null default 'unread' check (status in ('unread','reading','read','skipped')),
  url         text not null default '',
  added_by    text not null default 'you',      -- you | claude | digest | substack | import
  added_at    timestamptz not null default now(),
  minutes     integer not null default 10,
  tags        text[] not null default '{}',
  body_md     text not null default '',          -- readable copy shown in the reader
  body_status text not null default 'none' check (body_status in ('none','pending','ok','failed','preview')),
  body_note   text not null default '',          -- why a copy is missing or partial
  progress    real not null default 0,           -- 0..1 scroll position in the reader
  place       text not null default '',          -- "stopped at" written by Ali
  opened_at   timestamptz,
  finished_at timestamptz,
  removed_at  timestamptz,                       -- soft delete so Undo and recovery work
  updated_at  timestamptz not null default now()
);
create index if not exists items_status on items (status) where removed_at is null;
create index if not exists items_tags on items using gin (tags);

create table if not exists docs (
  slug    text primary key,                      -- linked notes such as a digest's full version
  title   text not null,
  body_md text not null
);

create table if not exists settings (
  key   text primary key,
  value jsonb not null
);

create table if not exists schema_migrations (name text primary key, applied_at timestamptz not null default now());
