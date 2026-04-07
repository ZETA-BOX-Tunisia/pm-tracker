# Writing Reflections

A reflection is read by your future self six weeks from now — someone who has forgotten the details but needs to avoid the same mistakes.

## The four questions

Ask yourself these before writing:

1. **What surprised me?** Something unexpected about the code, the problem, or the approach.
2. **What would I estimate differently?** Did you spend more/less time than expected, and why?
3. **What should I skip next time?** Dead-ends, unnecessary steps, over-engineering.
4. **Does this apply beyond this task?** Patterns worth carrying forward.

You don't need to answer all four. One specific insight beats four generic ones.

## Good vs. bad

**Good — specific, actionable, explains the why:**
> "Safari ignores SameSite=None without Secure; had to add explicit Secure flag to all Set-Cookie headers. Check this first in any auth debugging session on HTTPS."

> "Estimated 5k tokens, used 14k — the schema migration had cascading FK constraints I didn't account for. Next time: count FKs before estimating migrations."

> "JWT decode in this library silently returns null on malformed tokens instead of throwing. Added an explicit null check everywhere — don't assume decode errors surface."

**Bad — zero information value:**
> "Fixed the authentication bug."

> "Completed successfully."

> "Done as requested."

> "Updated the middleware."

## Length

One to three sentences is enough. Long reflections don't get read. A single sharp sentence about the non-obvious thing is better than a paragraph.

## When you're out of ideas

If nothing surprising happened, write:
> "Estimate was accurate (±10%). Approach was straightforward. No gotchas."

That's still useful — it tells future you this area is well-understood.
