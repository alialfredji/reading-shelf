# Reading shelf

Ali's reading list. One place to read, watch and listen later, on phone and desktop.
Claude adds to it through a connector. It replaced the Obsidian reading folder on 2026-12-09.

- App: https://read.zayl.dev (Cloudflare Access, Ali only)
- Connector for Claude: https://reading-mcp.zayl.dev/mcp (Keycloak login, realm `vault`)

```
phone / laptop ─▶ Cloudflare Access ─▶ tunnel ─▶ Caddy ─▶ ps-reading-shelf:3000 ─▶ Postgres (reading_shelf)
Claude app / Code ─▶ OAuth (later-auth.zayl.dev/realms/vault) ─▶ reading-mcp host ─▶ same container, /mcp
jobs on mac13 ─▶ Bearer JOB_TOKEN ─▶ /mcp
```

## What it does

- Shelf: Reading now on top, then Up next. Filter by kind or tag, sort, search everything.
- Reader: notes and saved copies of web pages, read in the app. Remembers where you stopped.
- Links get a readable copy saved in the background (Readability). Paid posts keep the free preview. YouTube keeps the title.
- Settings (text size, font, spacing, width, theme) are stored on the server, so phone and desktop match.
- Item menu: ⋯, right-click, or long-press.

## Code

- `server/index.mjs` web, API, connector endpoint, copy job
- `server/mcp.mjs` connector tools and the instructions every Claude sees
- `server/auth.mjs` Access token check (web) and Keycloak or job token check (connector)
- `server/fetcher.mjs` readable copies; refuses private network addresses
- `web/` the app (no build step)
- `scripts/export-obsidian.py` + `scripts/import.mjs` one-time move from Obsidian

## Run locally

```bash
npm ci
export DATABASE_URL=postgres://reading@127.0.0.1:55432/reading AUTH_DEV=1 COPY_JOB=0 PORT=8818
npm run migrate && npm start      # http://localhost:8818
npm test
```

## Deploy (mac13)

Checkout: `/Users/admin/dev/personal-server/apps/reading-shelf`.

```bash
git push
python3 ~/.agents/skills/mac13-personal-server/scripts/mac13ctl.py deploy-app reading-shelf app
```

On mac13 itself this runs `personal-server/scripts/deploy-compose.sh reading-shelf app` directly (about a minute).
From another Mac, pull on mac13 first: `ssh mac13 'cd ~/dev/personal-server/apps/reading-shelf && git pull --ff-only'`.

Routes: `sites/read.caddy` and `sites/reading-mcp.caddy` → `ps-reading-shelf:3000`.
Secrets: `secrets/apps/reading_shelf.env` (database) and `secrets/apps/reading-shelf.app.env` (see `.env.example`), written by `CF_ACCESS_AUD=… ALLOWED_EMAILS=… python3 scripts/setup-mac13.py` on mac13. The connector's client secret is in `secrets/reading-shelf/client_secret`.
Backups: the platform's daily Postgres dump covers the `reading_shelf` database.

## Connect Claude

- Claude app (web, desktop, phone): Settings › Connectors › Add custom connector › `https://reading-mcp.zayl.dev/mcp`, advanced: client id `claude-reading` and its secret. Sign in as `ali`.
- Claude Code: `claude mcp add --transport http --scope user reading https://reading-mcp.zayl.dev/mcp --client-id claude-reading --client-secret --callback-port 33418`, then `/mcp` to sign in.
- Jobs on mac13: header `Authorization: Bearer $JOB_TOKEN`.

## Rollback

- App down: remove `sites/read.caddy` and `sites/reading-mcp.caddy`, validate and reload Caddy.
- Code: `git checkout <previous sha>` in the mac13 checkout, then `deploy-app reading-shelf app`.
- Data: restore `reading_shelf` from the platform's Postgres backup. Removed items are soft-deleted (`removed_at`) and can be restored with `POST /api/items/<id>/restore`.
- The original Obsidian folder is in the vault at `_default/archive/reading/`.
