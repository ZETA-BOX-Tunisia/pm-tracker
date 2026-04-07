# Changelog

All notable changes to pm-tracker are documented here.

Format follows [Keep a Changelog](https://keepachangelog.com/en/1.0.0/).
Versioning follows [Semantic Versioning](https://semver.org/).

## [Unreleased]

## [1.0.0] — 2026-04-07

Initial release.

### Added

**MCP server (`@zetabox/pm-tracker`)**
- 8 MCP tools: `estimate`, `begin`, `log`, `done`, `abort`, `preflight`, `recall`, `cost_check`
- SQLite storage via `better-sqlite3` with WAL mode and busy timeout
- Session lifecycle with automatic crash recovery (orphaned sessions >4 hours auto-closed)
- Model-aware cost calculation (40/60 input/output split) with per-model pricing config
- `preflight` keyword scoring against past tasks for suggested estimates

**Local dashboard**
- HTTP server bound to `127.0.0.1:5577` (never `0.0.0.0`)
- Journal view: task timeline, expandable entries, warning dismiss, date range / category / status / search filters
- Costs view: period tabs, estimated-vs-actual bar chart, cost-by-category donut, accuracy trend line chart
- 9 REST endpoints including `PATCH /api/warnings/:id` for dismissal
- Offline — Chart.js bundled locally, no CDN

**CLI**
- `pm-tracker init` — project setup, MCP config injection into Claude Code settings
- `pm-tracker init --superpowers` — Superpowers mode (skips CLAUDE.md modification)
- `pm-tracker serve` — start server manually
- `pm-tracker status` — DB stats summary
- `pm-tracker export [json|csv|md]` — data export
- `pm-tracker reset` — wipe data with confirmation
- `pm-tracker version` — print version
- Legacy `~/.claude.json` settings path support

**Superpowers skill**
- `skill/tracking-work/SKILL.md` — proportionality rules, full lifecycle, formatted for Superpowers framework
- `skill/tracking-work/SETUP.md` — installation guide
- 4 technique files: estimating-token-cost, writing-reflections, managing-warnings, cost-awareness

**Templates**
- `templates/CLAUDE.md` — standalone prompt for non-Superpowers users (<800 tokens)
- `templates/.pm-tracker.json` — default config with sonnet-4 and opus-4 pricing

**Tests**
- 88 tests across 14 test files
- In-memory SQLite isolation per test file
- Full integration test: estimate → begin → log → done → preflight → cost_check → recall

[Unreleased]: https://github.com/ZETA-BOX-Tunisia/pm-tracker/compare/v1.0.0...HEAD
[1.0.0]: https://github.com/ZETA-BOX-Tunisia/pm-tracker/releases/tag/v1.0.0
