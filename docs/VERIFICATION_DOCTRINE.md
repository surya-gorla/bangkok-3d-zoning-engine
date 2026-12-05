# Zero-Pothole Verification Doctrine (5-Layer Standard)

> **Parent:** [AGENTS.md](../AGENTS.md) · **Related:** [IDEOLOGY.md](./IDEOLOGY.md) · [AGENT_WORKFLOW.md](./AGENT_WORKFLOW.md) · [FIRST_CHECKS.md](./FIRST_CHECKS.md)

Every release gate requires passing evidence across all five layers below. **Waiving a failing check, quarantining it to pass a gate, or altering expected outputs without new primary-source evidence requires explicit human authorization.**

---

## Layer 1 — Legal & Domain Golden Fixtures + Mutation Testing

- **Independently Derived Fixtures:** Hand-calculate canonical Bangkok test cases from primary sources in [FIRST_CHECKS.md](./FIRST_CHECKS.md) *before* inspecting engine output:
  1. Real Bangkok parcel baseline (both Tower and `< 23 m` Low-Rise plays).
  2. Road-width threshold triplets: strictly below, exactly at, and strictly above each verified statutory cutoff.
  3. Height classification boundary: strictly below (`< 23 m`), exactly at (`= 23 m`), and above (`> 23 m`).
  4. Constraint-binding variety: FAR-bound, height/envelope-bound, OSR-bound, and tied-binding cases.
  5. Missing-road-record / unverified-frontage `INDETERMINATE` case.
- **Tolerance:** Area totals must match hand calculations within `<= 0.01 m²`.
- **Legal Mutation Testing:** Deliberately mutate key operators (`>=` ↔ `>`, swap OSR denominator, disable a road-width trigger, drop a setback plane). The test suite **must fail** on every mutation.

---

## Layer 2 — 2D Geometry Fuzzing, Invariance & Cross-Library Checks

- **Seeded Property / Fuzz Suite:** Run deterministic seeded fuzzing across adversarial polygons:
  - Concave L-, U-, C-, and T-shapes; acute spikes (`< 15°`); collinear/duplicate vertices; self-intersecting inputs; sliver lots that collapse to zero buildable area under setback; multi-edge road frontages.
- **Zero-Crash & Validity Guarantees:** Zero `NaN`s, zero uncaught exceptions, valid non-self-intersecting inset polygons (proper polygon offsetting — never naive centroid scaling), and explicit unbuildable diagnostics when footprint collapses.
- **Symmetry & Invariance:** Reversing winding order (CW ↔ CCW), rotating vertex index order, or translating coordinates in local meters must yield **identical** areas, setbacks, and envelopes.
- **Cross-Library Sanity Check:** Cross-check critical polygon areas and setback insets against a second independent geometry library in tests.

---

## Layer 3 — Full-Polygon 3D Containment & Typed Area-Ledger Conservation

- **Full-Polygon Difference Containment (Not Just Vertices):** On concave plots, vertices can lie inside an envelope while an edge cuts across a notch or breaches a sloped setback plane. Assert exact 2D polygon difference `floorPlate \ envelopeSlice === ∅` (within geometric epsilon) at **every elevation breakpoint** where setbacks, sloped planes (e.g., 1:2 road-width plane), or height caps change.
- **Area-Ledger Conservation:** Assert `Σ(floorPlate[i].area) === modeledGFA` within `<= 0.01 m²`, and verify consistent reconciliation across `Plot Area → Statutory FAR → Modeled FAR-Counted → Constructed Gross → Net Sellable → Qualifying OSR`.
- **Monotonicity:** Tightening any setback or lowering any height cap can never increase envelope volume or allowed GFA; widening the road can never decrease statutory capacity.
- **Compliance Honesty:** Every `SATISFIED` concept must pass every rule check; deliberately oversized test concepts must trigger exact `VIOLATED` reasons and deltas.

---

## Layer 4 — Georeferencing, Real-Site 3D Fidelity & Performance Budgets

- **CRS / Metric Accuracy:** Verify local tangent-plane meter projection at Bangkok latitude (~13.75°N) against geodesic ground truth (e.g., a known 50 m × 40 m parcel computes exact `2,000 m²` without Web Mercator latitude distortion).
- **Real-Site Context:** Verify the plot aligns with real surrounding Bangkok roads and 3D neighboring buildings (not an empty grid, no floating masses, no Z-fighting, zero WebGL/console errors).
- **Pre-Agreed Performance Budgets (Gate 3):**
  - Orbit/camera `p95` frame time: **`<= 33 ms`** (≥ 30 fps) on a standard laptop.
  - Interactive edit feedback `p95` latency (vertex drag / road-width change / building-type switch): **`< 100 ms`**.

---

## Layer 5 — Adversarial E2E Reactivity & `evalId` Race-Condition Tests

- **Hostile User Flows (Playwright):**
  - Rapidly drag polygon vertices across valid, concave, sliver, and self-intersecting shapes.
  - Scrub road width and height across exact statutory cutoffs (`< 23 m` ↔ `>= 23 m`, road-width boundaries).
  - Switch building types and concept plays rapidly with zero page reload and zero console/WebGL errors.
- **Atomic `evalId` Concurrency Test:** Inject artificial out-of-order async delays during rapid edits and assert that stale revisions are discarded — the 3D scene, area ledger, and compliance checklist **always** display the same latest `evalId`.
