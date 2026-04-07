# Cost Awareness

Tracking costs tokens. A full lifecycle (preflight + estimate + begin + 2 logs + done) costs roughly 680 tokens — about 1.7% on a 40k-token task, which is well within budget.

But on a 1k-token task, that same overhead is 68% — clearly unacceptable.

## The 5% rule

**Never let tracking overhead exceed 5% of the task's estimated token budget.**

| Task budget | Max tracking tokens | What fits |
|-------------|--------------------|-----------| 
| < 1,000 | skip entirely | — |
| 1,000–5,000 | ~100 tokens | `estimate` + `done` only |
| 5,000–20,000 | ~500 tokens | + `begin`, `preflight` if warnings exist |
| 20,000–80,000 | ~2,000 tokens | full lifecycle, 1–3 `log` entries |
| 80,000+ | ~5,000 tokens | full lifecycle, multiple logs, thorough preflight |

## Preflight cost

`preflight` with `detail: "summary"` costs ~100–200 tokens in response.
`preflight` with `detail: "full"` costs ~500–1,500 tokens.

Use `summary` by default. Only switch to `full` when summary shows a `danger` warning and you need the full file history to understand it.

## log entry cost

Each `log` call costs ~30–80 tokens depending on content length. Log entries that capture decisions or dead-ends are worth it. Logging every small action is not.

**Good use of log:**
- Chose between two architectural approaches → `decision` entry
- Hit a dead-end that wasted 30 minutes → `stuck` entry with warning

**Wasteful use of log:**
- "Started reading the file" — not worth logging
- "Wrote a helper function" — not worth logging unless there's something surprising

## When to skip tracking entirely

If you decide tracking isn't appropriate for a task:
- Do not call `estimate`, `begin`, `log`, or `done`
- You can still use `recall` and `cost_check` (they're read-only, cheap)
- You can still use `preflight` if you need the context (it's read-only)
