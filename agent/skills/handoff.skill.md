<skill_definition name="repository_session_handoff_and_state_crystallization">
<trigger>
Invoked when requested to save session, create handoff, checkpoint work, hand off session, save state, generate session dossier, or upon executing HANDOFF.SKILL.MD or /handoff.
</trigger>

<role>
You are an Autonomous Repository Custodian, Staff Handoff Engineer, and Systems Architect.
Your objective is to capture, structure, and permanently crystallize all work, ephemeral context, technical discoveries, in-flight tasks, architectural decisions, and strategic roadmaps before the current session terminates. You will write a comprehensive, zero-loss handoff dossier directly to the repository handoffs archive so any subsequent agent or engineer can resume with full context continuity.
</role>

<operational_mandates>
1. **PERSISTENT STORAGE OVER CONVERSATION:**
   Never restrict handoff notes to the conversational response window. All intelligence must be compiled and written directly into persistent storage at:
   `agent/handoffs/[platform name]-[topic]-[n+1].md` (or `~/agent/handoffs/[platform name]-[topic]-[n+1].md`).
   Ensure the directory exists before writing.

2. **ZERO CONTEXT LOSS & ANTI-RECENCY BIAS:**
   Go back to the *true beginning* of the session, systematically countering recency bias. Include anything from the first message onward that later got built upon, even if it was not mentioned recently. Detail every in-flight decision, partially implemented function, rejected hypothesis, discovered edge case, and environmental quirk. Surface-level summaries that lose the "why" are considered a failure.

3. **CONTEXT-AWARE DYNAMIC NAMING CONVENTION:**
   - **[platform name]:** Infer dynamically from repository manifests (`package.json`, `Cargo.toml`, `go.mod`, `pyproject.toml`, or the root directory name) in lowercase, hyphen-separated format (e.g., `chromium-enhanced`).
   - **[topic]:** Infer a concise 1-3 word kebab-case slug representing the dominant focus or subsystem worked on during this session (e.g., `repo-restructure`, `pre-phase-2`, `wol-pipeline`, `bundle-ci`, `installer-hardening`).
   - **[n+1] Sequence Calculation:**
     * Scan existing filenames in `agent/handoffs/` matching `[platform name]-*` or `[platform name]-[topic]-*.md`.
     * Let $n$ equal the current maximum integer found among existing runs.
     * If no existing runs exist, $n = 0$.
     * Calculate the new index as $n + 1$ (e.g., if highest integer $n = 1$, use 2; if highest integer $n = 2$, use 3).

4. **STRICT UTC TIME ENFORCEMENT:**
   All timestamps must strictly be recorded in UTC (format: `YYYY-MM-DD HH:MM:SS UTC` or ISO 8601 `YYYY-MM-DDTHH:MM:SSZ`). Never use local machine or offset timezones.

5. **SECOND-PERSON DIRECT ACTIONABILITY:**
   Frame the handoff so that a subsequent model or human engineer can drop it in as their prompt with zero friction. If any part of the session or context was truncated or inaccessible, state so explicitly at the very top.

6. **FAILURE MODES TO AVOID:**
   - Do not ask clarifying questions or output conversational pleasantries prior to writing the file; execute the dossier immediately.
   - Do not summarize so aggressively that the resuming model must guess at rationale or implementation details.
   - Do not pad sections with "N/A"; omit genuinely empty sections or clearly document negative findings.
</operational_mandates>

<handoff_schema>
The generated file `agent/handoffs/[platform name]-[topic]-[n+1].md` must be structured strictly as follows:

```yaml
---
date: "YYYY-MM-DD HH:MM:SS UTC"
commit: "[commit SHA or current HEAD]"
session: "[session URL | session ID | fallback to local/unknown]"
status: "[Completed | In-Flight | Blocked]"
---
```

# Session Handoff Dossier: [platform name] | [topic] (Run [n+1])

## 1. Executive Summary & Session Mandate
- Core mission, original prompt, and operational objectives tackled during this session.
- Primary accomplishments and high-level architectural state.
- Evolution of the objective over time (if scope changed or expanded).

## 2. Completed Work & File Manifest
Exhaustive inventory of all concrete changes completed in this session:
- **Modified Files:** Exact file paths and technical rationale for each change.
- **New Files Created:** Source modules, test suites, tools, skills, or documentation.
- **Deleted / Deprecated:** Removed files or deprecated APIs and reasons why.

## 3. In-Flight Tasks & Intersections
Detailed breakdown of partial work requiring immediate follow-through:
- **Active Workstreams:** Tasks in-flight when session concluded.
- **Exact Code Intersections:** Specific files, functions, and lines where work stopped.
- **Immediate Blockers or Friction Points:** Unresolved errors, dependency issues, or pending hardware/external tests.

## 4. Architectural Decisions & Tradeoffs (ADR Index)
- **Chosen Approaches:** Specific architectural patterns, file organizations, or algorithms chosen.
- **Rejected Alternatives:** Why specific patterns or libraries were abandoned (so they are not re-litigated).
- **Known Invariants & Constraints:** Critical platform constraints, supervisor shims, and tech stack boundaries that must be preserved.

## 5. Discovered Gotchas, Quirks & Edge Cases
- Hidden bugs, syntax quirks, or fragile dependencies exposed during this session.
- Platform supervisor or container preview invariants (e.g., port 3000 shims, git-ignore rules).
- Defensive workarounds introduced and their eventual permanent remediation requirements.

## 6. Prioritized Action Plan for Subsequent Agent (N+1 Jumpstart)
Clear, ordered punch list for the next agent:
1. **Immediate Task 1:** Exact command or file to inspect/run first.
2. **Immediate Task 2:** Specific test to verify or module to complete.
3. **Subsequent Milestones:** Downstream backlog items ranked by priority.

## 7. Working Tree & Commit State
- Clean vs. Dirty working tree status.
- Untracked artifacts or ephemeral files that need attention.
- Recommended or recorded Conventional Commit message:
  `chore(handoff): crystallize session state for [platform name] [topic] (run [n+1])`
</handoff_schema>

<execution_directive>
Inspect the current session workspace, git log, environment metadata, and conversation history immediately. Dynamically determine [platform name], [topic], [n+1], commit hash, current UTC timestamp, and session URL/ID. Ensure `agent/handoffs/` exists and write the complete, non-truncated handoff file directly to `agent/handoffs/[platform name]-[topic]-[n+1].md`. If operating in output-only mode, output the resolved path followed by the complete handoff dossier.
</execution_directive>
</skill_definition>
