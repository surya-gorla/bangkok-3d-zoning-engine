# Bangkok 3D Zoning & Feasibility Engine (`ย.9` Subzone)

An interactive, browser-based **3D zoning and feasibility compiler** for Bangkok’s High-Density Residential subzone (**`ย.9` / `ย.9-23`**, Khlong Tan, Khlong Toei), built on primary-source Thai building regulations and real 3D surrounding Bangkok OpenStreetMap geometry.

**Live Demo:** [https://bangkok-3d-zoning-engine.vantagewave-qa.workers.dev](https://bangkok-3d-zoning-engine.vantagewave-qa.workers.dev)

## Key Capabilities

- **Any Plot Shape, Live in 3D:** Draw arbitrary convex or concave parcels directly on the Bangkok map, drag/insert/delete vertices, and click any parcel edge to toggle road frontage — with zero page reloads.
- **Real Surrounding Bangkok Context:** Sits among **248 real 3D OSM neighboring buildings** in the source bundle (active-parcel buildings are filtered dynamically on render) and **86 local roads** (Soi Saengchai / Sukhumvit Soi 38 & 36) rendered with hardware-accelerated MapLibre GL `fill-extrusion` layers.
- **Primary-Source Thai Regulatory Compiler (`src/engine/`):** Pure, deterministic, zero-UI legal & geometry core grounded in:
  - **Bangkok Comprehensive Plan B.E. 2556** (Royal Gazette Vol. 130 Part 41 ก, corrigendum Part 91 ก, continuity via B.E. 2558 §14 → B.E. 2562 §111 → BMA Ord. B.E. 2569; 4th Revision draft explicitly excluded): `ย.9` Base FAR `≤ 7:1`, Minimum OSR `≥ 4.5%` of total floor area, and `≥ 50%` permeable planting area.
  - **Building Control Act B.E. 2522, MR No. 33 (as amended by MR 50 B.E. 2540 & MR 69 B.E. 2564), MR No. 55 (through MR 68), and BMA Building Control Ordinance B.E. 2544:** `≥ 23.00 m` high-rise / `≥ 10,000 m²` extra-large triggers, 4-conjunct `10 m` / `18 m` ROW access tiers, `6 m` MR 33 setbacks & perimeter fire road, `1:2` sloped height-to-opposite-road-boundary setback plane, `BMA cl.52(6)` `6 m / 12 m` front clear open space, and four distinct open-space denominator checks.
- **Honest 4-State Verdicts & Atomic Snapshots (`evalId`):** Every rule evaluates to `SATISFIED` | `VIOLATED` | `INDETERMINATE` | `NOT_APPLICABLE` with full Thai primary excerpts and Royal Gazette links. Unverified legal ROW or cadastral boundaries stay `INDETERMINATE` alongside clear scenario fit under stated inputs.
- **Three Distinct Residential Concept Plays:**
  - **Play A:** Max-Yield High-Rise Tower (`≥ 23 m`, MR 33)
  - **Play B:** `< 23 m` Low-Rise Fast Exit (`< 23.00 m` & `< 10,000 m²`, MR 55 + BMA Ord.)
  - **Play C:** `< 23 m` Boutique 5-Storey Low-Rise (deeper uniform setback, higher open space)

## Quick Start

```bash
npm install
npm run dev
```

## Verification & Testing

```bash
# Typecheck
npm run typecheck

# Unit, primary-source golden fixtures, legal mutation, 2D fuzz/invariance & 3D full-polygon containment tests (77 tests)
npm run test:run

# Production build
npm run build

# Live headless Chromium E2E, visual & latency verification (19 checks)
node scripts/verify-browser.mjs
```

## Architecture & Provenance Docs

- [docs/IDEOLOGY.md](./docs/IDEOLOGY.md) — Developer mental model, compiler architecture (`evalId`), 4-state verdicts, typed area ledger.
- [docs/FIRST_CHECKS.md](./docs/FIRST_CHECKS.md) — Consolidated primary-source Bangkok rule ledger & hand-calculated golden fixtures.
- [docs/evidence/](./docs/evidence/) — Primary Royal Gazette Thai excerpts & BMA ArcGIS / OSM site records.
- [docs/VERIFICATION_DOCTRINE.md](./docs/VERIFICATION_DOCTRINE.md) — 5-layer zero-pothole verification standard.
