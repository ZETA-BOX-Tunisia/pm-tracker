---
name: tracking-work
description: Use when starting a task that involves writing, modifying, or debugging code — tracks token costs, decisions, and warnings across sessions so future work learns from current work
---

# Tracking Work

## Overview

Use the pm-tracker MCP tools to record what you did, what it cost, and what to watch out for — so future sessions inherit that knowledge instead of repeating the same mistakes.

**Core principle:** Every task should leave the codebase smarter than you found it.

## When to Use

Run tracking for any task involving code changes, investigation, or design decisions.

**Always:**
- Code features, fixes, refactors, and test writing
- Debugging sessions (especially dead-ends)
- Architecture or approach decisions

**Skip tracking entirely when:**
- Task is trivial: typo fix, single-line config change, renaming a variable
- Tracking overhead would exceed 5% of the task's token budget

**If pm-tracker tools are unavailable:** Skip silently. Mention once that tracking is off.

## Proportionality Rules

Scale tracking effort to task size. Never exceed 5% overhead.

| Task size | Tracking pattern |
|-----------|-----------------|
| < 5k tokens | `estimate` + `done` only. Skip `preflight`, `begin`, and `log`. |
| 5–20k tokens | Add `begin`. Run `preflight` only if a warning exists for the files you'll touch. |
| 20–80k tokens | Full lifecycle. 1–3 `log` entries at meaningful moments. |
| 80k+ tokens | Full lifecycle. Multiple `log` entries. Thorough `preflight`. |

## Lifecycle — the 5-step pattern

```
preflight → estimate → begin → log (during) → done
                                             ↘ abort (if giving up)
```

**preflight:** Before significant work, check if there's relevant history or warnings.
```
preflight({ intent: "describe what you'll do", files: ["paths you'll modify"], tags: ["area"] })
```
- Use `detail: "summary"` (default) for most tasks
- Use `detail: "full"` only when summary shows `danger` severity warnings
- If preflight returns nothing, proceed — there's nothing to learn yet

**estimate:** Before you start, predict the token cost.
```
estimate({ name: "short task name", category: "feature|fix|refactor|test|docs|debug|explore",
           estimated_tokens: 5000, confidence: "low|medium|high", tags: ["area"] })
```
- Round to nearest 1,000
- Check `similar_tasks.suggested_estimate` from preflight first
- Save the `task_id` — you'll need it for all subsequent calls

**begin:** When you actually start the work.
```
begin({ task_id })
```

**log:** During the task, at meaningful moments only.
```
log({ task_id, type: "checkpoint|decision|stuck|note", content: "..." })
```
- `checkpoint` — significant milestone reached
- `decision` — approach chosen (include `alternatives` and `reasoning`)
- `stuck` — dead-end found; set `create_warning: true` + `warning_scope` to warn future sessions
- `note` — anything worth remembering

**done:** After the work is complete.
```
done({ task_id, actual_tokens: 8500, reflection: "...",
       files_touched: ["src/..."], warnings: [...] })
```
Reflection must be specific and actionable. "Completed successfully" is worthless.

**abort:** If you're giving up on the approach.
```
abort({ task_id, reason: "why it failed", tokens_burned: 1200,
        warnings: [{ scope: "src/file.ts", warning: "This approach doesn't work because...", severity: "danger" }] })
```
Always record what you learned so the next session doesn't repeat the same mistake.

## Writing Good Reflections

A reflection is for your future self six weeks from now.

**Ask:** What surprised me? What would I estimate differently? What should I skip next time? Does this apply elsewhere?

**Good:** `"Middleware execution order matters here — session must initialize before auth checks or tokens are stale. Next time add an integration test covering that order."`

**Bad:** `"Fixed the bug."` `"Done."` `"Completed as requested."`

## Managing Warnings

Create warnings for: failed approaches, hidden dependencies, file-level gotchas, known fragile areas.

Don't create for: one-time incidents, style preferences, things already documented.

Scope to a specific file path (`src/auth/callback.ts`) or an area tag (`auth`), never `*`.

Dismiss stale warnings from the dashboard at `http://127.0.0.1:5577`.

## Estimating Token Cost

**Starting point:**
- Context loading: count files you'll read × ~800 tokens each
- Reasoning: 2–5k simple logic, 10–20k complex design
- Code generation: ~10 tokens per line
- Multiply by 1.5× (medium complexity) or 2× (high complexity)

Check `similar_tasks.suggested_estimate` from preflight first — past data beats guessing.

Note: All token counts are self-estimated. Cross-reference with the Anthropic API dashboard for actual billing.

## Common Mistakes

**Logging every line of code** — Log decisions and dead-ends, not actions. `log` has a cost.

**Reflecting with "Done"** — A one-word reflection has zero future value. Write what surprised you.

**Skipping warnings after a dead-end** — If you burned tokens on a failed approach, create a warning so the next session doesn't repeat it.

**Running preflight on every file** — Only check files you're about to modify.

**Forgetting `begin`** — `done` will fail if `begin` was skipped. Call `begin` when you start, not when you estimate.

## Quick Reference

```
recall({ query: "keyword" })                          # search past tasks
cost_check({ period: "today|week|month|all" })        # spending summary
preflight({ intent, files, tags, detail: "summary" }) # context before changes
```

Dashboard: `http://127.0.0.1:5577`

## Techniques

For deeper guidance on specific aspects:
- Token cost estimation → see `techniques/estimating-token-cost.md`
- Writing useful reflections → see `techniques/writing-reflections.md`
- Warning lifecycle → see `techniques/managing-warnings.md`
- Staying within 5% overhead → see `techniques/cost-awareness.md`
