# Product Ideology & System Contract

> **Parent:** [AGENTS.md](../AGENTS.md) · **Related:** [AGENT_WORKFLOW.md](./AGENT_WORKFLOW.md) · [VERIFICATION_DOCTRINE.md](./VERIFICATION_DOCTRINE.md) · [FIRST_CHECKS.md](./FIRST_CHECKS.md)

## 1. Business-First Mental Model (HNWI & Developer Reality)

A Bangkok developer or high-net-worth buyer screening a land deal does not want a 3D toy. They work backwards from **deal-killers, legal yield, and risk** to answer three questions in 60 seconds:

1. **Can I build my intended use here?** (Zone permission, road-width triggers, plot viability after setbacks.)
2. **What single rule caps my yield — and how much sellable area do I actually get?** (FAR vs. geometric envelope vs. OSR vs. height cap, plus which constraint is currently **Binding** vs. **Slack**.)
3. **What are my distinct strategic plays — and what must my surveyor verify on-site?** (e.g., **Play A: Max-Yield Tower** vs. **Play B: `< 23 m` Low-Rise** to stay strictly below BMA's `>= 23 m` high-rise threshold, rendered in 3D alongside real neighboring buildings and roads.)

Every UI control, table row, and 3D mesh exists to answer those three questions with **confidence through causality**.

---

## 2. Compiler Architecture (Single Source of Truth)

The application is designed as a **Legal-Geometry Compiler**:

- **Headless Deterministic Core (`engine`):** Pure, zero-UI, zero-WebGL TypeScript modules responsible for:
  1. Regulatory rule evaluation & applicability tracing.
  2. Local-meter coordinate projection (WGS84 ↔ local tangent plane in meters at Bangkok latitude ~13.75°N — never Web Mercator for area/distance math).
  3. 2D polygon offsetting / setback computation & 3D allowable envelope slicing (including sloped setback planes).
  4. Parametric concept massing (stacked real floor plates) & typed area-ledger reconciliation.
- **Atomic Revision Commits (`evalId`):** Every user edit (plot vertex, road width, frontage edge, building type) creates an immutable `evalId`. The 3D scene, area ledger, rule findings, and compliance checklist commit **together** under one `evalId`. Out-of-order async computations are dropped so stale numbers can never sit next to fresh geometry.
- **Dumb Projection Layer (`ui` / `3d`):** WebGL rendering and UI panels have **zero authority** to compute legal limits or floor areas. It is architecturally impossible for the 3D massing, area ledger, and pass/fail checklist to disagree.

---

## 3. Radical Provenance & 4-State Verdicts

No serious buyer trusts a black box. Every constraint and rule finding must carry:

- **Legal Basis:** Exact instrument, version/effective date, clause/page, short Thai excerpt, and English gloss (traced to [FIRST_CHECKS.md](./FIRST_CHECKS.md)).
- **Active vs. Draft Separation:** Active **Bangkok Comprehensive Plan B.E. 2556** (including published amendments/corrigenda) is strictly separated from the **4th Revision draft**. Draft rules are never mixed into active compliance.
- **Binding Status:** `BINDING` (actively capping yield/envelope), `TIED_BINDING` (co-binding with another rule), or `SLACK`.
- **4-State Verdict:**
  - `SATISFIED` — Provably compliant from verified inputs and geometry.
  - `VIOLATED` — Provably non-compliant, with exact quantitative delta.
  - `INDETERMINATE` — Material field or legal fact is missing/unverified (e.g., continuous legal public right-of-way width to the main road). *Hard rule: an assumption never upgrades the quality of evidence.*
  - `NOT_APPLICABLE` — Trigger condition does not apply to this plot/building type/height class.

---

## 4. Typed Area Ledger & Honest Failure Modes

Never lump building areas into one ambiguous "Floor Area" number. Every evaluation reconciles a **Typed Area Ledger**:

1. **Plot Area** (`m²` and Thai `sq.wah` / `rai-ngan-wah`)
2. **Statutory FAR Allowance** (max legally permitted FAR-counted area)
3. **Modeled FAR-Counted Area** (actual sum of concept floor plates counted under FAR)
4. **Constructed Gross Area** (total physical built floor area including non-FAR exclusions where applicable)
5. **Net Sellable / Leasable Area (NSA / NLA)** (explicitly labeled modeling efficiency assumption, never presented as law)
6. **Qualifying Open Space (OSR)** (verified against statutory OSR basis)

**Honest Failure Modes:** If a plot is self-intersecting, collapses to zero buildable footprint after setbacks, or has an `INDETERMINATE` road width that blocks a determinate yield cap, the engine **never** silently clamps, fakes geometry, or hides the uncertainty. It renders the exact setback/envelope state and explicitly reports *why* no compliant footprint or determinate cap exists.
