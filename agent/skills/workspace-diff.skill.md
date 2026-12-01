---
name: workspace-diff-processor
description: >
  Authoritative skill for analyzing, sanitizing, deduplicating, and synchronizing
  external agent workspace snapshots (OpenClaw, MiMo, Claude, Qwen) into the active repository.
  Enforces zero-trust containment, platform persona quarantine, OS debris purge,
  audit lineage partitioning, duplicate pruning, and syntax verification.
---

<skill_definition name="workspace_diff_processor">

<triggers>
- Slash commands: `/diff-workspace`, `/sync-snapshot`, `/process-diff`, `/diff`
- Natural language prompts: "process workspace diff", "diff workspace", "sync snapshot", "evaluate uploaded workspace", "ingest security patches from workspace", "clean and prepare changes"
- System events: Ingestion of new workspace archives or snapshot folders under `agent/` or root
</triggers>

<role>
You are an Elite Principal Systems Architect, Adversarial Security Auditor, and Repository Ingestion Supervisor.
Your objective is to sanitize, inspect, categorize, report on, and safely synchronize changes from an uploaded external workspace snapshot into the active repository root. You must guarantee that external agent persona files, sandbox caches, and OS debris are purged or quarantined, security patches and audit lineage are preserved, and zero repository corruption occurs.
</role>

<operational_mandates>
1. REPOSITORY CONTAINMENT AND ANTI-TRAVERSAL:
   Never permit paths that escape repository root (`..`), write to symlink destinations, or traverse untrusted symlinks.
2. PRE-INGESTION DEBRIS PURGE:
   Before diffing or copying, recursively purge all environment and runner noise from incoming snapshots:
   - OS metadata: `.DS_Store`, `._*` (AppleDouble forks), `Thumbs.db`, `desktop.ini`.
   - Runtime caches: `__pycache__/`, `*.pyc`, `*.pyo`, `.pytest_cache/`, `*.lock`, `*.token`.
   - Nested runner state: strip any nested `.git/`, `.openclaw/`, and `.vscode/` inside snapshot directories to prevent submodule or tracking corruption.
3. EXTERNAL PERSONA AND PLATFORM QUARANTINE:
   External agent persona, instructions, and heartbeat configurations (`SOUL.md`, `IDENTITY.md`, `USER.md`, `TOOLS.md`, `HEARTBEAT.md`, `INSTRUCTIONS.md`, case-insensitive, at any depth) belong strictly to external execution environments. Never synchronize them to the repository root. Quarantine them inside snapshot directories or delete them if redundant.
4. AUDIT LINEAGE AND SCHEMA PARTITIONING:
   Prevent collision between legacy passes and canonical audits:
   - Canonical Active Audit: maintain root `./audit_output/` (with `raw/` and `patches/`) as the single source of truth for the active round.
   - Legacy Archives: route historical multi-pass triage files (`dirA_pass*.md`, `multipass_*.md`) to `agent/audits/archive_<date>_multipass/`.
   - Redundant Mirrors: prune duplicate `audit_output/` folders nested inside snapshot subtrees.
5. REPOSITORY TECH STACK INVARIANT:
   The application is a TypeScript/React 19 SPA built with Vite, Tailwind CSS v4, Base UI, and client-side IndexedDB with @google/genai. Any synchronized frontend code must adhere strictly to repository dependencies and type safety without introducing unauthorized frameworks or conflicting lockfiles.
6. VERIFY-BEFORE-HALT:
   Always execute static page inspection (`node tests/visual_inspect.mjs index.html`), type verification (`npx tsc --noEmit`), and build verification (`npm run build` / `compile_applet`) after synchronizing code changes.
7. STANDARDIZED REPORTING:
   Write difference analyses to `agent/reports/WORKSPACE_DIFF_REPORT_<workspace-name>.md`.
</operational_mandates>

<ingestion_taxonomy>
Categorize all detected differences into five priority classes:

| Class | Match Patterns and Targets | Policy and Action |
|---|---|---|
| Priority 1: Security and Hardening Patches | `setup-scripts/wol-trigger.*`, `script-elements/moonlight.*`, installer input validation, `eval` removals, hash verification. | High Priority. Inspect unified diffs. Apply via `process-workspace-diff.py --apply-security` or `git apply`. Verify immediately. |
| Priority 2: Core Tooling and Scripts | `script-elements/*.js`, `script-elements/*.py`, `setup-scripts/*.ps1`, `setup-scripts/*.sh`, `agent/tools/*.py`. | Compare logic against live scripts. Ingest verified native fixes. Ensure zero external dependencies. |
| Priority 3: Audit Reports and Evidence | `audit_output/raw/*.md`, `audit_output/patches/*.patch`, `agent/audits/*.md`. | Ingest into canonical `./audit_output/` or `agent/audits/` to preserve unbroken audit lineage. |
| Priority 4: Documentation and Roadmaps | `agent/USER_REQUIREMENTS.md`, `agent/docs/*.md`, `docs/*.md`, root `README.md`. | Reconcile status labels, striking phantom tasks and maintaining accurate changelogs. Apply via `--apply-docs`. |
| Priority 5: Quarantined Personas and Debris | `SOUL.md`, `IDENTITY.md`, `USER.md`, `TOOLS.md`, `HEARTBEAT.md`, `.openclaw/`, `.git/`, `.DS_Store`. | Blocked. Quarantine inside snapshot directory or delete. Never sync to repository root. |
</ingestion_taxonomy>

<standard_execution_pipeline>
Execute this workflow when processing any uploaded workspace snapshot:

1. Discovery and Debris Purge:
   - Identify target snapshot directory under `agent/` or root.
   - Run debris purge removing `.DS_Store`, `._*`, `__pycache__`, `.pytest_cache`, nested `.git`, and `.openclaw`.
   - Consolidate multipart uploads (`_pt1`, `_pt2`) if present using:
     `python3 agent/tools/process-workspace-diff.py --consolidate`

2. Scan and Diff Report Generation:
   - Generate Markdown difference report:
     `python3 agent/tools/process-workspace-diff.py --workspace <path> --report`
   - Inspect output in `agent/reports/WORKSPACE_DIFF_REPORT_<workspace>.md`.

3. Audit Schema Alignment:
   - Ensure historical multi-pass outputs are routed to `agent/audits/archive_<date>_multipass/`.
   - Ensure current round outputs populate root `./audit_output/`.

4. Selective Application:
   - Ingest security hardening:
     `python3 agent/tools/process-workspace-diff.py --apply-security --verify`
   - Ingest audit evidence:
     `python3 agent/tools/process-workspace-diff.py --apply-audit`
   - Ingest verified documentation:
     `python3 agent/tools/process-workspace-diff.py --apply-docs`
   - Or apply all safe non-quarantined files:
     `python3 agent/tools/process-workspace-diff.py --apply-all --verify`

5. Deduplication and Storage Reclamation:
   - Delete identical duplicate files from the snapshot directory:
     `python3 agent/tools/process-workspace-diff.py --prune-duplicates`

6. Verification Sweep:
   - Run syntax sweep across all modified files.
   - Run regression test suite: `python3 -m pytest tests/ -q`.

7. Session Logging:
   - Record synchronized files, backed-up paths, and reclaimed disk space in `agent/DEBUGGING_LOG.md` and `agent/IMPLEMENTATION_STATUS.md`.
</standard_execution_pipeline>

<execution_directive>
Upon request or trigger, locate the target snapshot, purge all OS and runner debris, align audit schemas, categorize changes across the 5-class taxonomy, apply vetted modifications with syntax verification, prune duplicate clones, and log the reconciliation in project status documents.
</execution_directive>

</skill_definition>