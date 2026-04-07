# Managing Warnings

Warnings are persistent notes attached to a file path or tag that surface automatically in future `preflight` calls.

## When to create a warning

**Create for:**
- A failed approach that looks appealing but doesn't work
- A file with hidden state or surprising behavior
- An unexpected dependency between two components
- A known fragile area that needs extra care
- An approach that burned significant tokens without working

**Don't create for:**
- One-time incidents unlikely to repeat
- Style preferences or aesthetic opinions
- Things already documented in README or inline comments
- Environment-specific issues (your local setup only)

## Scoping

```
warning_scope: "src/auth/callback.ts"   ✅ specific — shows up when touching that file
warning_scope: "auth"                    ✅ area tag — shows up when preflight tags include "auth"
warning_scope: "*"                       ❌ never — too broad, creates noise
```

Prefer file paths for code-level gotchas. Use tags for architectural or area-wide concerns.

## Severity guide

| Severity | When |
|----------|------|
| `info` | Nice to know, doesn't block anything |
| `caution` | Pay attention — there's a risk but it's manageable |
| `danger` | Stop and read this before proceeding |

When in doubt, use `caution`. Reserve `danger` for things that have actually burned tokens or caused bugs.

## Creating warnings mid-task

During a `log` call with `type: "stuck"`:

```
log({ task_id, type: "stuck",
      content: "PKCE code_verifier must be exactly 43-128 chars; too short fails silently",
      create_warning: true,
      warning_scope: "src/auth/pkce.ts",
      warning_severity: "danger" })
```

Or during `done` / `abort` via the `warnings` array — useful for end-of-task retrospective warnings.

## Dismissing stale warnings

When a warning is no longer relevant (you fixed the underlying issue), dismiss it from the dashboard:

`http://127.0.0.1:5577` → find the warning → click ✕

Dismissed warnings (active=0) are hidden from preflight but preserved in history.

Keep warnings current. Stale warnings that cry wolf make the whole system less trusted.
