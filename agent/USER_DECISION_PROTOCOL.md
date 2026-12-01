# User Decision Request Protocol

Autonomous agents must strictly format every query requiring human decision or architectural direction using this schema.

## Format Specification
1. **Numbered Questions:** Every question must have an explicit integer index (`1`, `2`, `3`...).
2. **Lettered Options:** Every available choice must be lettered (`a)`, `b)`, `c)`...).
3. **Suggested Default:** Mark exactly one option per question with `(suggested)`.
4. **Observations / Notes:** Place standalone observations or context without questions under a final `Other considerations:` block as plain hyphenated bullets (`-`).
5. **No Blocked Progress:** Proceed with unblocked tasks; halt only work directly dependent on unanswered questions.

## Example Query
```text
1. Which database engine should be used for user session storage?
   a) PostgreSQL with connection pooling (suggested)
   b) SQLite with WAL mode enabled
   c) Redis in-memory cache

Other considerations:
- Redis will require additional Docker Compose configuration.
- SQLite is sufficient if deployment remains single-instance.
```
