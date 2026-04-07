# Contributing to pm-tracker

## Development setup

```bash
git clone https://github.com/ZETA-BOX-Tunisia/pm-tracker.git
cd pm-tracker
npm install
```

Download Chart.js (required once for the dashboard):

```bash
curl -o src/dashboard/static/chart.min.js \
  https://cdnjs.cloudflare.com/ajax/libs/Chart.js/4.4.1/chart.umd.min.js
```

## Commands

```bash
npm run build       # compile TypeScript → dist/
npm run dev         # watch mode
npm test            # run all 88 tests
npm run test:watch  # interactive watch
npx tsc --noEmit    # type-check only
```

## Running a single test file

```bash
npx vitest run test/tools/preflight.test.ts
```

## Project structure

- `src/mcp/tools/` — one file per MCP tool; each exports a factory function
- `src/db/` — SQLite store, migrations, schema (do not add tables without updating migrations)
- `src/dashboard/` — HTTP server, REST API, single-file frontend
- `src/utils/` — config, cost calculation, export
- `test/` — mirrors `src/` structure; all tests use in-memory SQLite

## Code rules

- TypeScript strict mode — no `any` (use `unknown` + type guards at boundaries)
- All SQL through prepared statements — no string interpolation
- All logging via `console.error` (stderr) — stdout is reserved for MCP protocol
- HTTP dashboard binds `127.0.0.1` only — never `0.0.0.0`
- UUIDs via `crypto.randomUUID()`
- Error messages include the ID: `"Task abc123 not found"` not `"Not found"`
- Tool handlers always `try/catch` and return an error object — never throw

## Adding a new MCP tool

1. Create `src/mcp/tools/your-tool.ts` — export a factory function returning `{ name, description, schema, handler }`
2. Export it from `src/mcp/tools/index.ts`
3. Register it in `src/mcp/server.ts` via `registerTool()`
4. Add tests in `test/tools/your-tool.test.ts`
5. Run `npx tsc --noEmit` to verify types before opening a PR

## Database schema changes

Schema changes go through migrations in `src/db/migrations.ts`. The current version is 1. Increment the version, add an `if (currentVersion < N)` block. Migrations must be idempotent (use `IF NOT EXISTS`, `IF NOT EXISTS` columns, etc.).

Do not remove columns — mark them unused in a comment and leave them in place for forward compatibility.

## What's explicitly out of scope for v1

Do not implement:
- WebSocket live dashboard (polling every 3s is intentional)
- Proxy/interception layer for token metering
- FTS5 full-text search (LIKE is sufficient at v1 scale)
- Remote/shared storage
- Authentication on the dashboard (localhost only)
- React/Vue/any framework for the frontend (vanilla JS only)

## Pull requests

- Keep PRs focused — one feature or fix per PR
- All tests must pass (`npm test`)
- No new TypeScript errors (`npx tsc --noEmit`)
- Update `CHANGELOG.md` under `[Unreleased]`
