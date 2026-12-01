# Active Task Queue

Status: **ACTIVE**.
Format Rules: Strict binary states (`[ ]` pending only in this file; NEVER use `[~]`). Whenever a task finishes verification, move its `[x]` entry immediately into `agent/completed_tasks.md` with completion date, measured test/build receipts, and ref rather than leaving completed items inline here.

## Active Backlog
- [ ] `ai-resources` Knowledge Base, Eval & Map Convergence: Ingest `ai-resources` partner handoff `output.md` (prompted via `/prompt.md`) and design non-destructive TypeScript/Zod adapters bridging papers, benchmarks, evals, license taxonomy, and resource map search/chat into LM Workspace (`uaw-db` + `VectorRAG` + `BenchmarkLabView`).

## Blocked / Awaiting Decision
<!-- List tasks waiting on user clarification (cite USER_DECISION_PROTOCOL format). -->
