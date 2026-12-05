# Autonomous Agent Workflow & Meta-Governance

> **Parent:** [AGENTS.md](../AGENTS.md) · **Related:** [IDEOLOGY.md](./IDEOLOGY.md) · [VERIFICATION_DOCTRINE.md](./VERIFICATION_DOCTRINE.md) · [FIRST_CHECKS.md](./FIRST_CHECKS.md)

This document defines the **autonomous execution mechanism**, **gate pipeline**, **3-way failure & `pi` 5-key rotator protocol**, and **self-evolution rules**. Adjustable process knobs live here; protected invariants live in [AGENTS.md](../AGENTS.md).

---

## 1. Autonomous Role Playbooks

### Elephant (Main Orchestrator)
1. Read `AGENTS.md` + current state in `docs/FIRST_CHECKS.md` and the **Decision & Gate Ledger** (Section 7).
2. Break work into bounded tasks with explicit `owner`, `input revision`, `defined write scope`, and `acceptance checks`.
3. Cap concurrent Workforce tasks to review capacity (never let the review queue stall).
4. Review outputs against acceptance checks; bind every gate approval to exact `revision + evidence`.
5. Own root-cause diagnosis after a 2-strike task escalation; trigger **Goldfish** at every major gate and flow amendment.

### Goldfish (`codex` / `gpt-6.2-sol`, `reasoningEffort: medium`)
1. Always invoked with fresh context (no implementation bias).
2. Reviews: **Gate 1** (legal provenance & applicability), **Golden Fixture recomputation** (high-impact/disputed cases), **Gate 2** (engine & zero-pothole verification), **Gate 3** (cross-layer correctness, E2E & perf budgets), and **Flow Amendments**.
3. Strictly independent of implementation — never writes production code.

### Workforce (`pi` / `subq/subq-savant-latest`, `thinking: minimal` or `low`)
- **`thinking: minimal`:** Mechanical, tightly-scoped tasks — single-page/URL lookups, schema-constrained doc updates, boilerplate/scaffolding, formatting, running existing test suites.
- **`thinking: low`:** Moderate-complexity execution — multi-clause primary-source extraction, headless rule/geometry module implementation, unit/fuzz/E2E test authoring, bounded bug fixes with a clear repro.
- Always return a **compact summary** (≤ 10 lines) + exact file paths/evidence links; write detailed outputs to disk, never bloat Elephant's context.

---

## 2. Reopenable Gate Pipeline & Traceability Chain

Maintain explicit links across the full chain:
`Source / Clause` → `Applicability Decision` → `Golden Fixture` → `Engine Rule` → `3D / App Behavior`

| Phase / Gate | Owner | Required Deliverables & Exit Criteria |
|---|---|---|
| **Phase 1: Primary-Source Evidence** | Workforce (`low`) | Populate [FIRST_CHECKS.md](./FIRST_CHECKS.md) for 1 intended use, 1 Bangkok subzone, and 1 real parcel (supporting both Tower & `< 23 m` plays), with structured evidence rows. |
| **Gate 1: Legal Audit** | Goldfish (`medium`) | Verify active B.E. 2556 clauses, corrigenda, comparators, units, exceptions, and parcel/road evidence. Flag unresolved field facts as `INDETERMINATE`. |
| **Phase 2: Golden Fixtures** | Elephant + Goldfish | Independently hand-calculate expected outputs from cited sources *before* implementation (real parcel, below/at/above verified height & road-width cutoffs, missing-road `INDETERMINATE` case). Goldfish recomputes high-impact/disputed cases. |
| **Phase 3: Headless Engine + Early Vertical Slice** | Workforce (`low`/`minimal`) | Build deterministic rules + 2D/3D geometry + typed area-ledger core (`evalId`) and Layer 1–3 tests. **As soon as the engine contract stabilizes**, wire one thin end-to-end real-site 3D path (input → engine → rendered Bangkok site) to surface projection/transform bugs early. |
| **Gate 2: Engine & Zero-Pothole Review** | Goldfish (`medium`) | All Layer 1–3 checks in [VERIFICATION_DOCTRINE.md](./VERIFICATION_DOCTRINE.md) green (including mutation tests & full-polygon containment) + Goldfish sign-off bound to revision. |
| **Phase 4: Real-Site 3D Web App** | Workforce (`low`/`minimal`) | Full interactive polygon drawing/editing, live road/building-type controls, real surrounding 3D buildings/roads, 2+ concept plays, provenance inspector, and Layer 4–5 tests. |
| **Gate 3: Cross-Layer, E2E & Perf Sign-Off** | Goldfish (`medium`) | Verify cross-layer correctness, adversarial E2E, `evalId` race tests, and pre-agreed performance budgets (`p95 ≤ 33 ms` orbit, `< 100 ms` input feedback). |

**Reopening Rule:** If new evidence or a contract change invalidates any upstream link, immediately reopen the **earliest affected gate**, invalidate dependent approvals in the ledger, and continue unrelated independent work.

---

## 3. Task Handoff Contract (Mandatory on Every Delegation)

Every Workforce assignment must specify:
- **Task ID & Owner**
- **Input Revision** (git commit / doc version / `evalId` schema version)
- **Defined Write Scope** (exact files or isolated worktree; no overlapping writers on the same files)
- **Model Setting** (`pi` / `subq/subq-savant-latest`, `minimal` or `low`)
- **Acceptance Checks** (exact commands, test targets, or evidence row schema)
- **Return Format** (≤ 10-line summary + changed/created file paths + check output)

---

## 4. 3-Way Failure Classification & `pi` 5-Key Rotator Protocol

`pi` is configured with a **5-key rotator** (single-key credit exhaustion auto-rotates to the next key; only full 5-key exhaustion requires the human to load the next batch of 5 keys). Never conflate provider interruptions with task failures.

| Class | Strike Impact | Detection & Exact Action |
|---|---|---|
| **A. Task / Acceptance Failure** | **+1 strike** (max 2) | A required check demonstrably fails on an identified revision due to task output. After **2 failed attempts** on the same acceptance check for the same task, **stop redispatching**. Elephant receives the minimal repro, inputs, revision, and attempted fixes, owns diagnosis, and delegates a bounded follow-up. Already-proven strikes persist across provider pauses; interrupted/unrun checks earn **0 strikes**. |
| **B. Rotation / Provider Interruption** | **0 strikes** | `pi` owns single-key rotation. Single-key credit errors, generic `429`, timeouts, `5xx`, auth errors, or mixed errors earn **0 strikes**. On an ambiguous stop, run **at most one** shared, time-bounded, tool-free probe through the same `pi` pool/model after any indicated backoff. If ambiguity persists, pause dispatch to that pool and log a **provider incident** (do *not* send a refill alert). |
| **C. Confirmed 5-Key Pool Exhaustion** | **0 strikes** | Requires either (1) a documented `pi` rotator terminal status proving all 5 configured slots are out of credits, or (2) fresh redacted rotator telemetry showing credit exhaustion across all 5 distinct opaque slots in the same pool. *(5 errors, generic "no available keys", or a failed probe alone is insufficient.)* |

### Pause & Recovery Procedure (on Confirmed 5-Key Exhaustion)
1. **Pause & Alert Once:** Stop new dispatches to the affected `pi` pool and send **one** alert per outage asking the user to load the next 5 keys in `pi`. Log redacted evidence, pool ID, blocked tasks, and last verified checkpoints (zero credentials).
2. **Protect In-Flight Work:** Let active attempts settle where possible; record each task's owner, input revision, write scope, and observed diff. Preserve partial work and keep its write scope locked until the old writer is confirmed stopped and Elephant reconciles the diff. Independent non-Workforce work may continue; interrupted checks stay `PENDING`.
3. **Probe & Resume:** After refill, run one successful tool-free probe through `pi` / `subq/subq-savant-latest`, revalidate inputs and write-scope ownership, and resume from the last verified checkpoint. Reopen the earliest affected gate if inputs changed. Prior proven task strikes remain intact.
4. **Release Condition for Automatic Refill Alerts:** Automatic refill alerts remain **disabled** (ambiguous stops log a provider incident) until the live `pi` → T3 signal is verified against 4 controlled cases: (i) 1 depleted key → auto-rotates & succeeds, (ii) all 5 keys depleted, (iii) mixed provider errors, (iv) interruption mid-task after a file write — verifying one refill alert *only* in case (ii) and zero provider-caused strikes in all four cases.

---

## 5. Objective Tripwires (When to Open a Process Review)

A tripwire opens a **process review** — not an automatic edit. *If an existing control was simply skipped, enforce it and continue. Amend the flow only when the workflow's design caused the recurrence.*

1. **Repeated handoff failure:** `2 of the last 5` comparable tasks return for the same missing input, ownership ambiguity, or unclear acceptance criterion → inspect handoff template & write-scope rules.
2. **Review congestion:** `3 completed tasks` wait for review, or the review queue grows across `2 consecutive checkpoints` → reduce WIP concurrency or batch compatible reviews.
3. **Repeated late discovery:** `2 independent defects` escape the same gate during a milestone due to the same omitted evidence class → move that check earlier and rerun affected approvals.
4. **Untraceable impact:** `1 changed source or shared contract` leaves Elephant unable to identify which approvals remain valid → freeze affected approvals and repair traceability immediately.
5. **Repeated execution failure:** `2 failed attempts` on one task triggers Elephant diagnosis; if the same failure pattern recurs on a **2nd comparable task**, review task decomposition and `minimal` vs. `low` routing.

---

## 6. 5-Step Bounded-Trial Amendment Protocol (Adjustable Knobs Only)

Applies only to adjustable process knobs in this file (task size/order, write scopes, concurrency, handoff templates, Workforce `minimal` vs. `low` routing, escalation thresholds, phase overlap). Protected rules in [AGENTS.md](../AGENTS.md) require explicit human approval.

1. **Log the trigger:** Record affected tasks/gates, recurrence count, suspected workflow cause, and a measurable success condition.
2. **Propose the smallest reversible change:** Name the exact clause, trial scope & expiry, evidence to collect, rollback condition, and confirm zero conflict with [AGENTS.md](../AGENTS.md).
3. **Fresh Goldfish review:** Confirm evidence supports a workflow change, no gate is weakened in practice, and the trial can distinguish real improvement from noise. Resolve objections first.
4. **Run a bounded trial:** Record the temporary rule and expiry in Section 8 below; apply to the next **3 comparable tasks** or **1 gate cycle**. Preserve prior evidence and mark any approvals requiring rerun.
5. **Ratify or revert:** Make permanent only if the success condition is met and Goldfish confirms invariants held; otherwise revert at expiry and log the outcome.

---

## 7. Decision & Gate Ledger

| Gate / Decision ID | Status | Bound Revision | Evidence / Link | Goldfish Sign-Off |
|---|---|---|---|---|
| `GATE-0-CONSTITUTION` | `ACTIVE` | Initial setup | `AGENTS.md`, `docs/*.md` | [Goldfish Flow Audit](t3-thread://v2/d09f1b2b-218f-4aa2-a933-0aab61a1fef0/thread:delegated-task:command%3Amcp%3Ae4b4c362-050c-4e33-836b-ea641b6aaaf3%3Adelegate-task%3Aa7ebdc88-7957-4673-8efd-886973de2ca5) · [Goldfish Pi Rotator Review](t3-thread://v2/d09f1b2b-218f-4aa2-a933-0aab61a1fef0/thread:delegated-task:command%3Amcp%3Ae4b4c362-050c-4e33-836b-ea641b6aaaf3%3Adelegate-task%3Abbbb9473-7b14-4bcb-b40d-f3081181c4fa) |
| `PI-ROTATOR-SIGNAL` | `PENDING_VERIFICATION` | — | Auto-refill alerts disabled until 4-case `pi` → T3 signal check passes | Pending |
| `GATE-1-LEGAL` | `CORRECTED_PER_GOLDFISH_AUDIT` | Post-Gate-2-Audit & EGM-Reckoning | Gate 1 audit (`BLOCK_GATE_1` → corrected): [FIRST_CHECKS.md](./FIRST_CHECKS.md) §1–3 · [bma_plan_2556.md](./evidence/bma_plan_2556.md) · [building_control_act.md](./evidence/building_control_act.md) | Re-verified at Gate 2 |
| `GATE-2-ENGINE` | `BLOCKED_FIXING` | Post-Gate-2-Audit & EGM-Reckoning | Gate 2 audit + EGM reckoning: [FIRST_CHECKS.md](./FIRST_CHECKS.md) §1–3 · [VERIFICATION_DOCTRINE.md](./VERIFICATION_DOCTRINE.md) | Pending |
| `GATE-3-APP` | `PENDING` | — | Layer 4–5 tests + perf budgets | Pending |

---

## 8. Flow Amendment Changelog & Active Trials

*(Empty — log all bounded trials, ratifications, and reverts here per Section 6.)*
