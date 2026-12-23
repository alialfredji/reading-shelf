# Reading shelf

A private reading list you can read, watch and listen to later, on phone and desktop.

- For one person who saves links and notes and wants them in one place.
- Claude can add items through a built-in connector (an MCP endpoint at `/mcp`).
- It is a personal app, set up for its owner. You can run your own copy.

## Quick start

Needs Node 24+ and a Postgres database.

```bash
npm ci
export DATABASE_URL=postgres://reading@127.0.0.1:55432/reading AUTH_DEV=1 COPY_JOB=0 PORT=8818
npm run migrate && npm start      # http://localhost:8818
npm test
```

`AUTH_DEV=1` skips login for local use.
`COPY_JOB=0` turns off the background job that saves readable copies of links.
See `.env.example` for the settings a real deploy needs.

## Usage

- Shelf: Reading now on top, then Up next. Filter by kind or tag, sort, search everything.
- Books: chapters saved with the same book name show as one book, with progress for the book and each chapter. Listening goes on to the next open chapter by itself.
- Reader: notes and saved copies of web pages, read in the app. Remembers where you stopped.
- Links get a readable copy saved in the background. Paid posts keep the free preview. YouTube keeps the title.
- Listen: items can be read aloud by a local voice server (see [voice/README.md](voice/README.md)).
- Settings (text size, font, spacing, width, theme) are stored on the server, so phone and desktop match.
- Item menu: the ⋯ button, right-click, or long-press.

## How it works

- One Node server (`server/`) serves the web app, the API and the Claude connector.
- The web app (`web/`) has no build step.
- Data lives in Postgres. Migrations are in `migrations/`.
- Web login goes through Cloudflare Access. The connector uses OAuth or a job token.

## Docs

- [Architecture and code map](docs/architecture.md)
- [Deploy, connect Claude, roll back](docs/deployment.md)
- [Design notes](DESIGN.md)
- [Voice server](voice/README.md)

Status: personal project, built for one user.
