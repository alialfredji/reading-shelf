# Architecture

Moved from the README.

## Request flow

```
phone / laptop ─▶ Cloudflare Access ─▶ tunnel ─▶ Caddy ─▶ ps-reading-shelf:3000 ─▶ Postgres (reading_shelf)
Claude app / Code ─▶ OAuth (later-auth.zayl.dev/realms/vault) ─▶ reading-mcp host ─▶ same container, /mcp
jobs on the server ─▶ Bearer JOB_TOKEN ─▶ /mcp
```

## Code

- `server/index.mjs` web, API, connector endpoint, copy job
- `server/mcp.mjs` connector tools and the instructions every Claude sees
- `server/auth.mjs` Access token check (web) and Keycloak or job token check (connector)
- `server/fetcher.mjs` readable copies; refuses private network addresses
- `web/` the app (no build step)
- `scripts/export-obsidian.py` + `scripts/import.mjs` one-time move from Obsidian
- `web/books.js` groups chapters into books: the book row, the book page, the chapter list, and going on to the next chapter
