# PM-TRACKER — Your AI Coding Memory

You have pm-tracker tools. Use them to track your work and recall past context.

## Before significant changes — run preflight:
  preflight({ intent: "what you'll do", files: ["paths"], tags: ["area"] })
  → Returns warnings, past task context, and suggested estimate.
  → If warnings exist, read them before proceeding.
  → If a past approach failed, don't repeat it without good reason.

## Task lifecycle:
  estimate({ name, category, estimated_tokens, tags })  → before work
  begin({ task_id })                                     → when starting
  log({ task_id, type: "checkpoint|decision|stuck|note", content })  → during
  done({ task_id, actual_tokens, reflection, files_touched })  → after
  abort({ task_id, reason, tokens_burned })              → if giving up

## Key behaviors:
  - Always estimate before starting. Round to nearest 1k tokens.
  - Always reflect when done. One sentence minimum.
  - Log decisions worth remembering and dead-ends worth avoiding.
  - When stuck, set create_warning: true so future sessions know.
  - Use recall({ query }) to search history.
  - Use cost_check({ period }) for spending.

## Preflight rules:
  - Use SUMMARY mode (default) for most tasks.
  - Use FULL mode only for risky refactors or when summary shows danger warnings.
  - Skip preflight for trivial tasks (config edits, typo fixes).
  - If preflight returns no history, proceed — nothing to learn from yet.

## Keep it lean:
  - Don't log every line. Log meaningful checkpoints.
  - Don't check every file. Check files you're about to modify.
  - This tool costs tokens too. Be proportional to the task size.
