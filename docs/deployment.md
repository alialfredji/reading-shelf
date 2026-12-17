# Deploy, connect and roll back

Moved from the README. This is the owner's own setup on a home server that runs Docker Compose, Caddy and Postgres.

## Deploy

Checkout: `~/dev/personal-server/apps/reading-shelf` on the server.

```bash
git push
# on the server
cd ~/dev/personal-server/apps/reading-shelf && git pull --ff-only
~/dev/personal-server/scripts/deploy-compose.sh reading-shelf app
```

The deploy takes about a minute.

Routes: `sites/read.caddy` and `sites/reading-mcp.caddy` → `ps-reading-shelf:3000`.
Secrets: `secrets/apps/reading_shelf.env` (database) and `secrets/apps/reading-shelf.app.env` (see `.env.example`), written by `CF_ACCESS_AUD=… ALLOWED_EMAILS=… python3 scripts/setup-mac13.py` on the server. The connector's client secret is in `secrets/reading-shelf/client_secret`.
Backups: the platform's daily Postgres dump covers the `reading_shelf` database.

## Connect Claude

- Claude app (web, desktop, phone): Settings › Connectors › Add custom connector › `https://reading-mcp.zayl.dev/mcp`, advanced: client id `claude-reading` and its secret. Sign in with your Keycloak user.
- Claude Code: `claude mcp add --transport http --scope user reading https://reading-mcp.zayl.dev/mcp --client-id claude-reading --client-secret --callback-port 33418`, then `/mcp` to sign in.
- Jobs on the server: header `Authorization: Bearer $JOB_TOKEN`.

## Rollback

- App down: remove `sites/read.caddy` and `sites/reading-mcp.caddy`, validate and reload Caddy.
- Code: `git checkout <previous sha>` in the server checkout, then deploy again.
- Data: restore `reading_shelf` from the platform's Postgres backup. Removed items are soft-deleted (`removed_at`) and can be restored with `POST /api/items/<id>/restore`.
- The original Obsidian folder is in the vault at `_default/archive/reading/`.
