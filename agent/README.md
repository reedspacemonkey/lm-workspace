# Agent Workspace Documentation

This directory is the central operational index for autonomous agents executing in the **LM Workspace (Universal Agentic Workspace)** repository.

## 1. Governance Architecture
* `.system-instruction.md` - Injected system instructions and operational directives for active AI agents.
* `tasks.md` - Active, pending `[ ]` work items only (binary execution states; move completed `[x]` items immediately to `completed_tasks.md`).
* `completed_tasks.md` - Permanent append-only ledger of verified `[x]` milestones and receipts.
* `USER_DECISION_PROTOCOL.md` - Mandatory schema for user decision requests.
* `skills/` - Standardized, flat catalog of executable skills (*.skill.md).
* `docs/` - Architectural blueprints, design specifications, and RFC proposals.
* `handoffs/` - Session handoff dossiers and state crystallization archives.

## 2. Substructure & Monorepo Documentation Guide
When operating in repositories with distinct submodules, packages, or services (e.g., `frontend/`, `backend/`, `packages/*`, `services/*`):
* **Do Not Clutter Root:** Do not place subsystem-specific implementation notes in root `AGENTS.md` or this directory.
* **Local Substructure README:** Maintain a concise `README.md` within each substructure root explaining:
  1. Subsystem role and boundary.
  2. Local build, test, and run commands.
  3. Internal file mappings.
* **Cross-Cutting Systems:** Architectural designs spanning multiple substructures must be authored as formal specifications under `agent/docs/<SPEC_NAME>.md`.

## 3. Initialization & Bootstrap Protocol
When an agent arrives in an unprofiled workspace (where `AGENTS.md` indicates `BOOTSTRAP_STATE: Active`):
1. **Phase 1: Deep Reconnaissance**
   - Survey the repository tree to identify languages, package managers, and configuration files.
   - Detect build scripts, linters, and entry points.
2. **Phase 2: Test Fabric Verification**
   - Inspect `/tests/` and identify existing test frameworks.
   - If no test harness exists, configure baseline verification according to `/tests/README.md`.
3. **Phase 3: Populate Repository Profile**
   - Edit `AGENTS.md`: replace UNCONFIGURED markers with verified technical facts.
   - Document main directory roles in Section 2 of `AGENTS.md`.
   - Update `BOOTSTRAP_STATE` from `Active` to `Configured`.
4. **Phase 4: Seed Task Ledger**
   - Populate `agent/tasks.md` with active tasks or initial development goals requested by the user.

## 4. Maintenance Policy
Do not update this index for routine task execution. Modify this document ONLY when adding, removing, or fundamentally restructuring agent directories, core governance files, or skill modules.
