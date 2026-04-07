# pm-tracker — Memory for Your AI Coding Sessions

**Track what happened. Know what it cost. Remember what works.**

pm-tracker is an open-source developer tool that gives AI coding agents like Claude Code a persistent memory across sessions. It automatically logs your development work, tracks token costs in real time, and builds a searchable history of decisions, approaches, and lessons learned — so every future session is smarter than the last.

---

## The Problem

AI coding tools like Claude Code, Cursor, and GitHub Copilot are transforming how developers build software. But they all share one critical blind spot: **they forget everything between sessions.**

Every time you start a new session, your AI assistant starts from zero. It doesn't know that last week it tried refactoring the auth module and hit a dead end. It doesn't remember the architectural decision you made about JWT signing. It has no idea that debugging webhook timeouts consistently costs 3x more tokens than estimated.

That context disappears — and developers pay for it. In wasted tokens repeating failed approaches. In duplicated effort rediscovering the same constraints. In budget overruns because nobody tracks what AI-assisted development actually costs.

---

## What pm-tracker Does

pm-tracker sits between your AI coding agent and a local database, passively recording the work that happens during each session. It captures task estimates, progress checkpoints, design decisions, dead ends, and completion data — all with token cost tracking built in.

### For Developers Using Claude Code

pm-tracker integrates directly with Claude Code as an MCP (Model Context Protocol) server. Once installed, Claude Code automatically:

- **Estimates token cost before starting work** — giving you budget awareness before a single token is spent
- **Checks past context before making changes** — surfacing warnings, past decisions, and failed approaches from previous sessions
- **Logs meaningful checkpoints** — architectural decisions, blockers, pivots, and progress milestones
- **Records actual token usage on completion** — with a reflection note for your future self
- **Tracks estimation accuracy over time** — so estimates get better the more you use it

### For Teams Using the Superpowers Framework

pm-tracker ships as a composable skill for the [Superpowers](https://github.com/obra/superpowers) framework. It hooks into the existing Superpowers workflow — brainstorming, planning, subagent-driven development, TDD, code review — and instruments each stage with cost tracking and persistent context. No workflow changes required.

---

## Key Features

### Developer Work Journal

Every task, decision, and dead end is logged in a structured, searchable timeline. Open the local dashboard and see exactly what happened during any session — which files were touched, what decisions were made, what approaches failed, and why.

Unlike `git log`, which shows *what changed*, pm-tracker shows *why it changed* and *what was tried before it worked*.

### Token Cost Analytics

AI-assisted development has a real cost, and most developers have no visibility into it. pm-tracker tracks estimated vs. actual token spend per task, broken down by category (feature, fix, refactor, debug, test, docs). The dashboard shows cost trends, estimation accuracy over time, and where your tokens actually go.

Developers report that debugging tasks consistently cost 2–4× their initial estimates. Knowing that pattern saves real money.

### Persistent Context Across Sessions

The `preflight` tool is the core innovation. Before Claude Code touches any file or code area, it checks the journal: Has this file been modified before? Are there any warnings? Did a previous session try this approach and fail? What did similar tasks actually cost?

This turns every session into an informed session. The AI doesn't repeat mistakes because it checks for them first.

### Warning System

When Claude Code hits a dead end — a library that doesn't support a feature, an ORM that breaks on edge cases, a race condition in concurrent code — that failure gets logged as a warning scoped to the specific file or code area. Future sessions see that warning before they make the same mistake.

Warnings accumulate into institutional knowledge that survives across sessions, developers, and time.

### Local-First Architecture

Everything runs on your machine. SQLite database, localhost dashboard, no cloud dependency. Your code history, cost data, and development decisions never leave your laptop. The dashboard works fully offline — no CDN dependencies, no external API calls.

---

## How It Works

```bash
npm install -g @zetabox/pm-tracker
pm-tracker init
```

That's it. pm-tracker adds itself to your Claude Code MCP configuration and starts tracking automatically. Open `http://127.0.0.1:5577` for the dashboard.

### The Workflow

1. **You ask Claude Code to build something.** pm-tracker's `preflight` checks past context — warnings, similar tasks, historical costs.

2. **Claude Code estimates the work.** Token cost prediction with confidence level, informed by historical accuracy data.

3. **Work happens.** Meaningful checkpoints, decisions, and blockers are logged as the task progresses.

4. **Task completes.** Actual token usage is recorded alongside a reflection — a note from Claude Code to its future self about what it learned.

5. **Next session benefits.** The journal, warnings, and cost data are available to every future session. Estimates improve. Mistakes aren't repeated. Context isn't lost.

### Token Budget

pm-tracker adds less than 2% token overhead to a typical task. For a 40,000-token task, tracking costs roughly 680 tokens — the equivalent of a few lines of code. The system scales tracking proportionally: trivial tasks get minimal logging, complex tasks get thorough context checks.

### Example Session

```
preflight({ intent: "add rate limiting middleware", files: ["src/router.ts"] })
  → ⚠ "Token refresh broken in Safari" (from auth-fix, 3d ago)

estimate({ name: "Add rate limiting", category: "feature",
           estimated_tokens: 8000, confidence: "medium" })
  → { task_id: "abc-123", estimated_cost_usd: 0.1224 }

begin({ task_id: "abc-123" })

log({ task_id: "abc-123", type: "decision",
      content: "Used sliding window instead of fixed",
      alternatives: ["fixed window", "token bucket"],
      reasoning: "Simpler to reason about under load" })

log({ task_id: "abc-123", type: "stuck",
      content: "Redis TTL precision only 1s — breaks sub-second windows",
      create_warning: true, warning_scope: "src/rate-limit.ts",
      warning_severity: "caution" })

done({ task_id: "abc-123", actual_tokens: 11200,
       reflection: "Redis TTL gotcha added 3k tokens. Use Lua scripts for
                    atomic check-and-set next time.",
       files_touched: ["src/rate-limit.ts"] })
```

---

## The 8 MCP Tools

| Tool | When to call |
|------|-------------|
| `preflight` | Before significant changes — returns warnings, similar past tasks, suggested estimate |
| `estimate` | Before starting — predict token cost and record the task |
| `begin` | When you actually start work |
| `log` | During work — checkpoints, decisions, dead-ends, notes |
| `done` | After completing — record actual tokens and a reflection |
| `abort` | If giving up — record tokens burned and create warnings |
| `recall` | Search past tasks and entries by keyword |
| `cost_check` | Spending summary for today / week / month / all time |

---

## Dashboard

```
http://127.0.0.1:5577
```

**Journal** — task timeline grouped by date, expandable log entries, warning dismiss, filters for category / status / date range / keyword search. Reflection always visible on every task card.

**Costs** — period selector (today / week / month / all), summary cards, estimated-vs-actual bar chart, cost-by-category donut, accuracy trend line chart, best and worst estimate callouts.

Fully offline. Chart.js is bundled locally — no CDN, no external requests.

---

## Install

```bash
# Install globally
npm install -g @zetabox/pm-tracker

# Initialize in your project
cd your-project
pm-tracker init

# For Superpowers users
pm-tracker init --superpowers

# Start the dashboard manually (Claude Code auto-starts it)
pm-tracker serve
```

## CLI Reference

```bash
pm-tracker init              # Set up in current project
pm-tracker init --superpowers  # Superpowers mode (skips CLAUDE.md)
pm-tracker serve             # Start MCP + dashboard server
pm-tracker status            # Print DB stats summary
pm-tracker export json       # Export all data (json | csv | md)
pm-tracker reset             # Wipe all data (confirmation required)
pm-tracker version           # Print version
```

## Configuration

`.pm-tracker.json` in your project root (created by `init`):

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

---

## Who Is This For

**Solo developers using AI coding tools** — You want to know where your tokens go, why your estimates are always off, and what happened in that session from two weeks ago. pm-tracker is your personal development journal with cost analytics built in.

**Teams evaluating AI-assisted development** — You're piloting Claude Code or similar tools and need to understand the real cost-per-feature. pm-tracker gives you per-task, per-category cost data that maps directly to your engineering budget.

**Developers using the Superpowers framework** — You already use Superpowers for structured AI development workflows. pm-tracker adds cost tracking and persistent memory to the workflow you're already using, without changing any of it.

**MCP tool and plugin authors** — In future versions, pm-tracker will benchmark MCP plugin performance, measuring how different tools affect token cost per task. If you build MCP tools, pm-tracker will be how developers measure whether your tool saves them money.

---

## Technical Details

| | |
|--|--|
| Language | TypeScript (strict mode) |
| Storage | SQLite with WAL mode (concurrent-safe) |
| Protocol | Model Context Protocol (MCP) over stdio |
| Dashboard | Single HTML file, vanilla JS, Chart.js bundled locally |
| Database | 5 tables — sessions, tasks, entries, file_history, warnings |
| MCP tools | 8 — estimate, begin, log, done, abort, preflight, recall, cost_check |
| Overhead | <2% token cost on average, <5% maximum |
| Security | Binds to 127.0.0.1 only, no external network calls at runtime |
| Compatibility | Claude Code, Superpowers framework |
| License | MIT |

### Architecture

```
src/
├── index.ts              # Boot: DB → HTTP → signal handlers → MCP (blocks)
├── mcp/
│   ├── server.ts         # McpServer, 8 tools registered via registerTool()
│   ├── session.ts        # Session lifecycle + crash recovery
│   └── tools/            # One file per tool
├── db/
│   ├── store.ts          # SQLite singleton (WAL mode, busy_timeout=5000)
│   ├── migrations.ts     # Schema versioning
│   └── schema.sql        # 5 tables + indexes
├── dashboard/
│   ├── server.ts         # node:http on 127.0.0.1 only
│   ├── api.ts            # 9 REST endpoints
│   └── static/           # index.html + chart.min.js (bundled)
└── utils/
    ├── config.ts         # .pm-tracker.json reader
    ├── cost.ts           # Token → USD (model-aware, 40/60 I/O split)
    └── export.ts         # JSON, CSV, Markdown export
```

---

## Roadmap

### v1 — Personal Journal *(current)*
Local SQLite, 8 MCP tools, 2-view dashboard, Superpowers skill integration. Everything runs locally. Free and open source.

### v2 — Ecosystem Benchmarks
Transparent MCP proxy that measures how every plugin affects token costs. Plugin authors get performance data. Developers make informed tool choices.

### v3 — Team Dashboards
Shared backend for team-wide cost visibility. Same plugin, same tools — just a config change from local to remote storage.

---

## Development

```bash
git clone https://github.com/ZETA-BOX-Tunisia/pm-tracker.git
cd pm-tracker
npm install

# Download Chart.js (required once)
curl -o src/dashboard/static/chart.min.js \
  https://cdnjs.cloudflare.com/ajax/libs/Chart.js/4.4.1/chart.umd.min.js

npm run build   # tsc → dist/
npm test        # 88 tests
```

See [CONTRIBUTING.md](CONTRIBUTING.md) for full development guide.

---

## FAQ

**Does pm-tracker read my code?**
No. It only records metadata — task names, token counts, decisions, and file paths. It never reads or stores your source code.

**How accurate are the token estimates?**
Token counts are self-estimated by the AI agent, not metered from the API. They're directionally accurate and improve over time as the system learns from historical data. Cross-reference with your Anthropic API dashboard for exact billing figures.

**Does it work without Superpowers?**
Yes. pm-tracker works as a standalone Claude Code plugin. Superpowers integration is optional and adds workflow-aware tracking.

**Will it slow down my Claude Code sessions?**
No. Tracking adds less than 2% token overhead on average. The preflight context check typically uses 200 tokens — roughly the cost of one line of generated code.

**Is my data shared anywhere?**
No. Everything is local by default. A future opt-in benchmark sharing feature is planned for v2, but it will use anonymized data and require explicit consent.

---

## Links

- **npm:** [npmjs.com/package/@zetabox/pm-tracker](https://npmjs.com/package/@zetabox/pm-tracker)
- **Superpowers:** [github.com/obra/superpowers](https://github.com/obra/superpowers)
- **MCP Protocol:** [modelcontextprotocol.io](https://modelcontextprotocol.io)

---

## License

MIT — see [LICENSE](LICENSE).

*Built by [ZetaBox](https://zetabox.dev) — AI tooling for developers who care about what their tools actually cost.*
