# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

---

## What This Is

**pm-tracker** (`@zetabox/pm-tracker`) — a developer work journal that runs as:
1. An **MCP server** (8 tools, SQLite storage, local HTTP dashboard) — in `src/`
2. A **Superpowers skill** (`tracking-work`) — in `skill/` (markdown only, no code)

The skill references MCP tools. The MCP server knows nothing about Superpowers.

---

## Commands

```bash
npm install          # Install dependencies
npm run build        # tsc → dist/
npm run dev          # tsc --watch
npm run test         # vitest run (all tests)
npm run test:watch   # vitest (interactive)
npm run serve        # node ./dist/index.js (MCP + HTTP)

# Run a single test file
npx vitest run test/tools/estimate.test.ts

# Type-check only (no emit)
npx tsc --noEmit

# One-time: download Chart.js for offline dashboard
curl -o src/dashboard/static/chart.min.js \
  https://cdnjs.cloudflare.com/ajax/libs/Chart.js/4.4.1/chart.umd.min.js
```

---

## Process Architecture

One process, three layers started in this exact order (order is mandatory):

```
main() in src/index.ts
  1. initDB()                          — everything depends on this
  2. startDashboard() [ASYNC]          — HTTP on 127.0.0.1:5577, catches EADDRINUSE silently
  3. register SIGINT/SIGTERM handlers  — before MCP blocks
  4. startMCPServer() [BLOCKS]         — takes over stdin/stdout for MCP protocol
```

**Critical constraint:** Nothing may write to stdout except MCP protocol messages. All logging uses `console.error` (stderr). Violating this breaks the MCP connection.

---

## MCP Server Implementation

Check the installed SDK version before implementing `src/mcp/server.ts`:

```bash
ls node_modules/@modelcontextprotocol/sdk/dist/server/
```

The codebase targets `McpServer` from `@modelcontextprotocol/sdk/server/mcp.js` with Zod schemas. If that class doesn't exist in the installed version, fall back to `Server` from `@modelcontextprotocol/sdk/server/index.js` with `setRequestHandler`.

Tool handlers always return:
```typescript
// Success
{ content: [{ type: 'text', text: JSON.stringify(result) }] }
// Error
{ content: [{ type: 'text', text: JSON.stringify({ error: msg }) }], isError: true }
```

All 8 tools are in `src/mcp/tools/` and exported as an array from `tools/index.ts`.

---

## Database Layer

- **Engine:** `better-sqlite3` (synchronous, single-writer)
- **WAL mode + busy_timeout=5000** — required for dual-process access (MCP + CLI)
- **Schema:** exactly 5 tables — `sessions`, `tasks`, `entries`, `file_history`, `warnings`
- **Migrations** tracked in a `_meta` table; idempotent (safe to run multiple times)
- **JSON arrays** stored as TEXT (tags, files_touched, alternatives) — always `JSON.stringify`/`JSON.parse`
- **Singleton pattern** in `store.ts` — `initDB()` sets module-level `db`, `getDB()` throws if not initialized

Session lifecycle:
- On MCP server startup: close orphaned sessions older than 4 hours, create new session
- On SIGINT/SIGTERM: `closeSession()` aggregates totals → `closeDB()`

---

## 8 MCP Tools — Key Behaviors

| Tool | State transition | Key side effects |
|------|-----------------|-----------------|
| `estimate` | → `estimated` | Creates task row |
| `begin` | `estimated` → `active` | Sets `started_at` |
| `log` | (active only) | Creates `entries` row; optionally creates `warnings` row |
| `done` | `active` → `done` | Calculates deltas, updates session totals, creates `file_history` + `warnings` |
| `abort` | `estimated\|active` → `abandoned` | Records tokens burned, creates `warnings`, updates session totals |
| `preflight` | read-only | Queries file history, area warnings, similar tasks by keyword scoring |
| `recall` | read-only | LIKE search across tasks + entries, scored by keyword matches |
| `cost_check` | read-only | Aggregates actual tokens/cost; accuracy formula: `100 * (1 / (1 + avg_error/100))` |

`preflight` similar-task scoring: split intent into words >3 chars, LIKE-match each against `name`, `tags`, `description`, score by distinct keyword count, suggest estimate from avg of top matches (null if <2 matches).

---

## Config Resolution

`src/utils/config.ts` reads config in this order:
1. `PM_TRACKER_PROJECT` env var → project directory
2. `.pm-tracker.json` in that directory
3. Defaults (port 5577, model `claude-sonnet-4`, db at `.pm-tracker/tracker.db`)

Cost calculation in `src/utils/cost.ts` assumes 40%/60% input/output split. Model resolution order: explicit param → session model → config default → `claude-sonnet-4`.

---

## Dashboard

- HTTP server binds `127.0.0.1` only — never `0.0.0.0`
- Path traversal prevented: reject requests where resolved path doesn't start with `staticDir`
- **No external network requests** — Chart.js must be bundled locally at `src/dashboard/static/chart.min.js`
- Single-file UI (`index.html`), vanilla JS, polls `/api/tasks` every 3s
- Scroll position and expanded task state preserved across polls using `expandedTasks = new Set()` and `currentScrollY`
- PATCH `/api/warnings/:id` with `{ active: false }` dismisses a warning; returns 404 if not found

---

## CLI (`bin/pm-tracker.js`)

Six commands: `init`, `serve`, `status`, `export`, `reset`, `version`.

`init` command injects MCP config into Claude Code settings. Search order for settings file:
1. `{projectDir}/.claude/settings.json` (preferred — project-scoped)
2. `~/.claude/settings.json`
3. `~/.claude.json`

Always merge into existing `mcpServers` — never overwrite the whole file. Also append to `allowedMCPServers[]` if that key exists.

`init --superpowers` skips CLAUDE.md modification and prints a note instead.

`init` (without flag) appends `templates/CLAUDE.md` content to project CLAUDE.md using markers:
```
<!-- pm-tracker start -->
{content}
<!-- pm-tracker end -->
```

---

## Superpowers Skill Format

**Before writing any skill files**, read actual examples from the local installation:

```
/Users/mohamedfahfakh/Workspace/skill-factory/superpowers/skills/writing-skills/SKILL.md
/Users/mohamedfahfakh/Workspace/skill-factory/superpowers/skills/using-superpowers/SKILL.md
/Users/mohamedfahfakh/Workspace/skill-factory/superpowers/skills/brainstorming/SKILL.md
```

Key format rules:
- Frontmatter has exactly two fields: `name` (alphanumeric + hyphens only) and `description`
- `description` **must** start with "Use when..." describing triggering conditions, not the workflow
- Use `<HARD-GATE>` / `<EXTREMELY-IMPORTANT>` / `<SUBAGENT-STOP>` tags for critical instructions
- Flowcharts (graphviz dot syntax) only for non-obvious decisions

The `tracking-work` skill defines proportionality rules:
- <5k tokens: `estimate` + `done` only
- 5–20k: add `begin`, `preflight` only if warnings exist
- 20–80k: full tracking, 1–3 log entries
- 80k+: full tracking, multiple logs, thorough preflight
- Never exceed 5% tracking overhead
- If MCP tools unavailable: skip silently, mention once

---

## Test Structure

Tests use in-memory SQLite (each file gets its own instance via `isolate: true`). `better-sqlite3` is excluded from Vite bundling (native module).

```
test/tools/          — one file per MCP tool
test/db/             — store + migrations
test/dashboard/      — REST API endpoints
test/integration/    — full estimate→begin→log→done workflow
```

Integration test must verify: all status transitions, session total updates, file_history creation, warning creation and preflight retrieval, cost_check reflection.

---

## What's Explicitly Deferred (Do Not Implement)

WebSocket live updates, proxy/interception for token metering, FTS5 full-text search, dependency tracking between files, shared/remote storage, authentication on dashboard, React/Vue framework, `tokens_at_point` on entries.

---

## Code Conventions

- TypeScript strict — no `any`; use `unknown` + type guards at boundaries
- All SQL via prepared statements — no string interpolation
- UUIDs via `crypto.randomUUID()`
- Error messages include the ID: `"Task abc123 not found"` not `"Not found"`
- Tool handlers: always `try/catch`, return error object, never throw
- All logging: `console.error` — stdout is reserved for MCP protocol
