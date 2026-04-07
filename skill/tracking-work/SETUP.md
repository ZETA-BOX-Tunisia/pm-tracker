# Setting up tracking-work

This skill requires the pm-tracker MCP server.

## Install

```bash
npm install -g @zetabox/pm-tracker
pm-tracker init --superpowers
```

## What it does

- Tracks your work, token costs, and decisions across sessions
- Dashboard at http://127.0.0.1:5577
- All data stored locally in `.pm-tracker/tracker.db`
- No data leaves your machine

## The MCP server starts automatically

Claude Code will launch pm-tracker when it sees the MCP config that `init` added to `.claude/settings.json`. You can also run `pm-tracker serve` manually to get the dashboard without waiting for Claude.

## Verify it's working

After running `pm-tracker init --superpowers`, start a new Claude Code session and run:

```
cost_check({ period: "today" })
```

If you see a JSON response (even with zeros), the server is running.

## Troubleshooting

**Tools not showing up:** Restart Claude Code after running `init`. The MCP config is read at session start.

**Dashboard not loading:** Run `pm-tracker serve` in a terminal to start it manually.

**Data location:** `.pm-tracker/tracker.db` in your project directory (set by `PM_TRACKER_PROJECT` env var).
