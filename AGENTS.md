# AGENTS.md — Repository Constitution & Operating Index

> **Status:** Protected Root Constitution. Any modification to the protected invariants or model-tier rules in this file requires **explicit human approval**. Adjustable workflow mechanics live in [docs/AGENT_WORKFLOW.md](./docs/AGENT_WORKFLOW.md).

## 1. Mission & Product Standard

Build an institutional-grade **Bangkok 3D Zoning & Feasibility Engine** in the browser — a real decision tool for developers and high-net-worth buyers, not a 3D toy or prototype.

- **Quality bar:** Zero silent lies, zero hallucinated legal rules, zero unverified assumptions, and zero unhandled geometry/UX potholes.
- **Core ideology:** See [docs/IDEOLOGY.md](./docs/IDEOLOGY.md).
- **Assignment brief:** See [ASSIGNMENT_BRIEF.md](./ASSIGNMENT_BRIEF.md).

---

## 2. 3-Tier Agent & Model Discipline (Protected)

Every agent operating in this repository must respect these strict role boundaries:

| Tier | Provider / Model / Setting | Mandate | Hard Prohibitions |
|---|---|---|---|
| **Elephant** *(Main Orchestrator)* | Primary session orchestrator | Continuity, strategy, synthesis, task decomposition, root-cause diagnosis after escalation, gatekeeping, and ledger ownership. | Do not hold raw logs/diffs in chat memory; do not silently substitute Workforce or Goldfish models. |
| **Goldfish** *(Fresh-Context Reviewer)* | **ALWAYS** `codex` / `gpt-6.2-sol`, `reasoningEffort: medium` | Independent strategic, legal, architectural, and adversarial review at major gates and flow amendments. | **Never** assign SubQ or another model to Goldfish. Goldfish stays strictly independent of implementation. If Goldfish is unavailable, the affected gate stays `PENDING`. |
| **Workforce** *(Execution Muscle)* | `pi` / `subq/subq-savant-latest`, `thinking: minimal` or `low` only | Low-cost execution: primary-source web checks, code implementation, test authoring/running, and doc updates. | **Never** silently switch Workforce to an expensive model or higher thinking tier without explicit human authorization. |

---

## 3. Protected Invariants (Human Approval Required to Relax)

1. **Primary-Source Legal Provenance:** Lock zone rules, thresholds, comparators, and parcel inputs only after primary-source evidence is recorded in [docs/FIRST_CHECKS.md](./docs/FIRST_CHECKS.md). Strictly separate active **Bangkok Comprehensive Plan B.E. 2556** (with amendments/corrigenda) from the **4th Revision draft**.
2. **4-State Verdicts & Honest Uncertainty:** Every rule evaluates to `SATISFIED` | `VIOLATED` | `INDETERMINATE` | `NOT_APPLICABLE`. An assumption never upgrades the quality of evidence.
3. **Headless Compiler & Atomic Snapshots (`evalId`):** All legal math, 2D polygon offsetting, 3D envelope slicing, concept generation, and area-ledger accounting live in a pure, deterministic headless core. The 3D viewport and UI are dumb projections committed atomically per `evalId`.
4. **Independently Derived Golden Fixtures:** Derive expected legal/math values from cited primary sources *before* inspecting implementation output. High-impact or disputed cases require independent Goldfish recomputation.
5. **Zero-Pothole Verification Gates:** All 5 verification layers in [docs/VERIFICATION_DOCTRINE.md](./docs/VERIFICATION_DOCTRINE.md) are required. Waiving a failing check, quarantining it to pass a gate, or altering expected outputs without new primary evidence requires explicit human authorization.
6. **Reopenable Gates & Traceability:** Maintain `Source/Clause → Applicability → Golden Fixture → Engine Rule → 3D/App Behavior` links. When upstream evidence changes, reopen the earliest affected gate and invalidate dependent approvals.
7. **Provider Interruptions Earn Zero Strikes:** Never count `pi` key-rotation, credit-exhaustion, or transient API/infra errors toward the 2-strike task-escalation rule or execution-failure tripwire. Follow the 3-way failure and pause/recovery protocol in [docs/AGENT_WORKFLOW.md](./docs/AGENT_WORKFLOW.md).
8. **Secrets & Submission Hygiene:** Never commit, log, or include private access keys, credentials, or `.start_assignment_response.json` in code, docs, alerts, or public artifacts.

---

## 4. Autonomous Agent Entry Point (Read Order)

Before acting, load only the documents required for your role:

1. **Product Contract & Mental Model:** [docs/IDEOLOGY.md](./docs/IDEOLOGY.md) — developer questions, compiler architecture, 4-state verdicts, typed area ledger.
2. **Autonomous Execution & Meta-Governance:** [docs/AGENT_WORKFLOW.md](./docs/AGENT_WORKFLOW.md) — phase gates, Decision & Gate Ledger, task handoff schema, 3-way failure & `pi` 5-key rotator protocol, process-review tripwires, and 5-step bounded-trial amendment protocol.
3. **Zero-Pothole Testing Standard:** [docs/VERIFICATION_DOCTRINE.md](./docs/VERIFICATION_DOCTRINE.md) — 5 verification layers, mutation tests, full-polygon containment, CRS checks, and pre-agreed performance budgets.
4. **Living Evidence & Golden Fixtures:** [docs/FIRST_CHECKS.md](./docs/FIRST_CHECKS.md) — primary-source Bangkok rule ledger, parcel/site facts, known legal traps, and golden fixture templates.
