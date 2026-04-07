# pm-tracker

> AI coding journal — track what happened, what it cost, what works.

pm-tracker runs as an MCP server alongside Claude Code. It records token costs, decisions, dead-ends, and warnings across sessions so future work learns from current work.

## How it works

```
Claude Code  ──MCP──►  pm-tracker server  ──SQLite──►  .pm-tracker/tracker.db
                                │
                           HTTP dashboard
                        http://127.0.0.1:5577
```

Every coding session gets tracked: what you estimated, what you actually spent, what surprised you, and what to warn future sessions about. The dashboard shows your history and cost trends.

## Installation

**Requires Node.js 18+**

```bash
npm install -g @zetabox/pm-tracker
```

Then run `init` in your project:

```bash
cd your-project
pm-tracker init
```

This:
- Creates `.pm-tracker.json` (config) and `.pm-tracker/` (data directory)
- Injects the MCP server config into `.claude/settings.json`
- Appends the tracking prompt to `CLAUDE.md`

Restart Claude Code. The MCP server starts automatically.

### With Superpowers

If you use the [Superpowers](https://github.com/obra/superpowers) framework:

```bash
pm-tracker init --superpowers
```

Then copy the `skill/tracking-work/` directory into your Superpowers skills folder.

## The 8 MCP Tools

| Tool | When to call |
|------|-------------|
| `preflight` | Before significant changes — returns warnings, similar past tasks, suggested estimate |
| `estimate` | Before starting — predict token cost and record the task |
| `begin` | When you actually start work |
| `log` | During work — checkpoints, decisions, dead-ends |
| `done` | After completing — record actual tokens and a reflection |
| `abort` | If giving up — record tokens burned and create warnings |
| `recall` | Search past tasks and entries by keyword |
| `cost_check` | Get spending summary for today / week / month / all time |

### Typical session

```
preflight({ intent: "add rate limiting middleware", files: ["src/router.ts"] })
  → ⚠ Token refresh broken in Safari (from auth-fix, 3d ago)

estimate({ name: "Add rate limiting", category: "feature", estimated_tokens: 8000, confidence: "medium" })
  → { task_id: "abc-123", estimated_cost_usd: 0.1224 }

begin({ task_id: "abc-123" })

log({ task_id: "abc-123", type: "decision", content: "Used sliding window instead of fixed",
      alternatives: ["fixed window", "token bucket"], reasoning: "Simpler to reason about" })

log({ task_id: "abc-123", type: "stuck",
      content: "Redis TTL precision only 1s — breaks sub-second windows",
      create_warning: true, warning_scope: "src/rate-limit.ts", warning_severity: "caution" })

done({ task_id: "abc-123", actual_tokens: 11200, reflection: "Redis TTL gotcha added 3k tokens.
      Use Lua scripts for atomic check-and-set next time.", files_touched: ["src/rate-limit.ts"] })
```

## Dashboard

```bash
open http://127.0.0.1:5577
```

**Journal tab** — task timeline grouped by date, expandable entries, warning badges with dismiss button, filter by category / status / date range / search.

**Costs tab** — period selector (today / week / month / all), summary cards, estimated-vs-actual bar chart, cost-by-category donut, accuracy trend line chart, best/worst estimate callouts.

Fully offline — no CDN, no external requests.

## CLI

```bash
pm-tracker init              # Set up in current project
pm-tracker init --superpowers  # Skip CLAUDE.md (Superpowers mode)
pm-tracker serve             # Start MCP + dashboard manually
pm-tracker status            # Print DB stats
pm-tracker export json       # Export all data (json | csv | md)
pm-tracker reset             # Wipe all data (confirmation required)
pm-tracker version           # Print version
```

## Configuration

`.pm-tracker.json` in your project root:

```json
{
  "project": "my-app",
  "dashboard_port": 5577,
  "db_path": ".pm-tracker/tracker.db",
  "default_model": "claude-sonnet-4",
  "model_pricing": {
    "claude-sonnet-4": { "input_per_1k": 0.003, "output_per_1k": 0.015 },
    "claude-opus-4":   { "input_per_1k": 0.015, "output_per_1k": 0.075 }
  },
  "tags_preset": ["backend", "frontend", "database", "auth", "testing", "devops"]
}
```

The environment variable `PM_TRACKER_PROJECT` overrides the project directory (set automatically by `init`).

> **Note:** Token counts are AI-estimated. Cross-reference with the Anthropic API dashboard for actual billing.

## Data

All data is stored locally in `.pm-tracker/tracker.db` (SQLite). Nothing leaves your machine. The `.pm-tracker/` directory is gitignored by default.

Five tables: `sessions`, `tasks`, `entries`, `file_history`, `warnings`.

## Development

```bash
git clone https://github.com/ZETA-BOX-Tunisia/pm-tracker.git
cd pm-tracker
npm install
npm run build       # tsc → dist/
npm test            # vitest run (88 tests)
npm run dev         # tsc --watch
```

Download Chart.js for the dashboard (required once):

```bash
curl -o src/dashboard/static/chart.min.js \
  https://cdnjs.cloudflare.com/ajax/libs/Chart.js/4.4.1/chart.umd.min.js
```

## Architecture

```
src/
├── index.ts              # Boot: DB → HTTP → signal handlers → MCP (blocks)
├── mcp/
│   ├── server.ts         # McpServer, registerTool for all 8 tools
│   ├── session.ts        # Session lifecycle + crash recovery
│   └── tools/            # One file per tool
├── db/
│   ├── store.ts          # SQLite singleton (WAL mode, busy_timeout=5000)
│   ├── migrations.ts     # Schema versioning
│   └── schema.sql        # 5 tables + indexes
├── dashboard/
│   ├── server.ts         # node:http on 127.0.0.1 only
│   ├── api.ts            # REST endpoints
│   └── static/           # index.html + chart.min.js
└── utils/
    ├── config.ts         # .pm-tracker.json reader
    ├── cost.ts           # Token → USD (model-aware, 40/60 split)
    └── export.ts         # JSON, CSV, Markdown export
```

**Critical boot constraint:** The MCP server takes over stdout for the JSON-RPC protocol. All logging uses `console.error` (stderr). The HTTP dashboard must start before MCP connects.

## License

MIT — see [LICENSE](LICENSE).
