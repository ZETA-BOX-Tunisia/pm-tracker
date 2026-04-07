# Estimating Token Cost

Before calling `estimate`, arrive at a number. Here's how.

## Building blocks

| Component | Rule of thumb |
|-----------|---------------|
| Context loading | Files you'll read × ~800 tokens each |
| Reasoning (simple) | 2,000–5,000 tokens |
| Reasoning (complex) | 10,000–20,000 tokens |
| Code generation | ~10 tokens per line written |
| Iteration multiplier | ×1.5 medium complexity, ×2.0 hard |

**Add them up. Round to nearest 1,000.**

## Start with past data

Before doing the math above, check preflight:

```
preflight({ intent: "your task description" })
```

If `similar_tasks.suggested_estimate` is non-null, use that as your starting point. Past actuals beat gut estimates.

## Example

Task: "Add a rate-limiting middleware to the Express router"

- Context: 3 files to read (router, middleware, tests) = 3 × 800 = 2,400
- Reasoning: moderate complexity = 5,000
- Code: ~100 lines = 1,000
- Multiplier: ×1.5 (unfamiliar area) = 12,600 → **round to 13,000**

## Confidence calibration

| Confidence | When to use |
|------------|-------------|
| `high` | You've done this exact thing before, past data matches |
| `medium` | Similar to past work, some uncertainty |
| `low` | First time, ambiguous scope, or high complexity |

## Note on accuracy

Token counts are self-estimated — the model cannot directly observe its own token usage. Cross-reference with the Anthropic API dashboard for actual billing figures. The `cost_check` accuracy metric shows how well your estimates track over time.
