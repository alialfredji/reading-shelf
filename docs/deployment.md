# Deploy, connect and roll back

Moved from the README. This is the owner's own setup.

## Deploy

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
