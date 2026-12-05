# First Checks — Primary-Source Legal & Parcel Evidence Ledger

> **Parent:** [AGENTS.md](../AGENTS.md) · **Related:** [IDEOLOGY.md](./IDEOLOGY.md) · [AGENT_WORKFLOW.md](./AGENT_WORKFLOW.md) · [VERIFICATION_DOCTRINE.md](./VERIFICATION_DOCTRINE.md)
>
> **Primary Evidence Files:** [bma_plan_2556.md](./evidence/bma_plan_2556.md) · [building_control_act.md](./evidence/building_control_act.md) · [parcel_and_site.md](./evidence/parcel_and_site.md)
>
> **Gate 1 Status:** `CORRECTED_PER_GOLDFISH_AUDIT` — All findings from Goldfish Gate 1 audit (`BLOCK_GATE_1` → corrected below) have been incorporated: `BMA-FRONT-6-12` (12 m front strip for >3 storeys), MR 33 full 4-conjunct road access + MR 50 B.E. 2540 / MR 69 B.E. 2564 cl.29/1 citations, B.E. 2556 Clause 54 parking exclusion, B.E. 2558/2562/2569 continuity chain, 4 distinct open-space checks (including 50% permeable check), and Goldfish-recomputed golden fixtures. Re-verified at Gate 2.

---

## 1. Key Legal Catches & Statutory Rules (Audited Against Primary Thai Text)

1. **High-Rise (`>= 23.00 m`) & Extra-Large (`>= 10,000 m²`):** Both MR No. 33 cl.1 and BMA Ordinance cl.5(110) classify high-rise at `>= 23.00 m` (construction ground level to roof slab; top of highest wall for gable/hip roofs). MR 33 triggers on high-rise **or** extra-large (`>= 10,000 m²` total floor area on all floors or any single floor of the same building, including balconies and excluding roof decks and external uncovered stairs). Play B (`< 23 m` Low-Rise) must satisfy **both** `height < 23.00 m` and `mr33StatutoryArea < 10,000 m²`.
2. **BMA Clause 52(6) Front Clear Open Space (`BMA-FRONT-6-12`):** Buildings `> 2` storeys or `> 8 m` require `>= 6 m` front clear width; buildings **`> 3` storeys require `>= 12 m` front clear width** over a continuous run `>= 1/6` of exterior perimeter (may include connected side space) connected to a `>= 6 m` internal road to the public way (covered passage clear height `>= 5 m`). This governs rectangular low-rise and tower front setbacks!
3. **MR 33 Road Access Requires 4 Conjuncts (MR 33 cl.2 as replaced by MR 50 B.E. 2540 cl.5):**
   - `<= 30,000 m²` total floor area → `>= 10.00 m` public ROW; `> 30,000 m²` → `>= 18.00 m` public ROW.
   - **All four conjuncts required:** (a) one abutting parcel side `>= 12.00 m`, (b) abutting public road ROW meets tier (`10 m` or `18 m`), (c) continuous public ROW at that tier to another public road meeting the same tier, and (d) clear `>= 12.00 m` land corridor to the building for fire access.
   - **4-State Conjunct Logic:** A **proven failing conjunct establishes `VIOLATED`** even if another conjunct is unknown (`INDETERMINATE`).
4. **MR 33 Setbacks & Fire Access (MR 50 B.E. 2540 cl.6–7 & MR 69 B.E. 2564 cl.29/1):**
   - `MR33-SET-6`: Outermost building edge (above and below ground, foundation excluded) `>= 6.00 m` from other owners' land or public road.
   - `MR33-PERIM-6`: Unobstructed `>= 6.00 m` perimeter fire-truck traffic surface around the building (separate check from setback).
   - `MR69-FIRE-HARDSTAND` (MR 69 **B.E. 2564**, MR 33 **cl.29/1**): Fire-truck bay `>= 3.00 m × 10.00 m`; ambulance bay `>= 2.40 m × 7.00 m` with `>= 2.85 m` clear height and `<= 60 m` walking route.
5. **Four Distinct Open-Space Checks (Never Conflate Denominators):**
   - `R-OSR-01` (B.E. 2556 `ย.9` cl.16 para.3(2) & cl.4): Qualifying uncovered open space `>= 4.5% × statutoryTotalFloorArea`.
   - `R-OSR-PERM` (B.E. 2556 `ย.9` cl.16 para.3(2)): Permeable planting area `>= 50% × qualifyingOpenSpace`. *(Critical trap: an impermeable 6 m fire-truck ring can consume permeable budget!)*
   - `MR33-OS-30` (MR 33 cl.6(1), MR 50 B.E. 2540 cl.7) & `BMA-OS-30` (BMA Ord. cl.52(1)): `>= 30% × siteLandArea` (applies to residential high-rise/XL under MR 33 and residential buildings under BMA Ord.).
   - `MR55-OS-30` (MR 55 cl.33(1)): `>= 30% × largestSingleFloorArea`.
6. **`ย.9` Use, Base FAR & Clause 54 Parking Exclusion:** B.E. 2556 cl.16 (`ย.9`) does not prohibit `อาคารอยู่อาศัยรวม`. Base FAR `<= 7.0` (`totalFloorArea / siteArea`, cumulative across subdivision/transfer). Clause 57 caps aggregate FAR bonuses at `<= 20%` (kept separate from Base FAR). Clause 54 expressly excludes qualifying *additional* public/transit parking from FAR and OSR.
7. **Active Plan Continuity & Draft Exclusion:** Operative B.E. 2556 plan continuity runs via Town Planning Act (No. 4) B.E. 2558 §14 → Town Planning Act B.E. 2562 §111 → BMA Ordinance B.E. 2569 (amending factory wording in cl.16 only). 4th Revision draft is strictly excluded (`UNVERIFIED`). Clause 36's road-width matrix applies to *exempted* activities; applicability to an unlisted `ย.9` condo remains `INDETERMINATE` in engine metadata.

---

## 2. Consolidated Primary-Source Rule Table (Locked for Engine)

| Rule ID | Parameter | Instrument & Clause | Exact Comparator & Units | Status |
|---|---|---|---|---|
| `R-USE-01` | Residential Condo in `ย.9` | B.E. 2556 cl.16 (pp. 33–35) | Unlisted in `ย.9` prohibited-use list (no cl.16 condo area cap) | `VERIFIED` |
| `R-FAR-01` | Base FAR (`ย.9`) | B.E. 2556 cl.16 para.3(1) & cl.4 | `statutoryTotalFloorArea / siteArea <= 7.0` | `VERIFIED` |
| `R-OSR-01` | Minimum OSR (`ย.9`) | B.E. 2556 cl.16 para.3(2) & cl.4 | `qualifyingOpenSpace / statutoryTotalFloorArea >= 0.045` (4.5%) | `VERIFIED` |
| `R-OSR-PERM` | Permeable Planting Area | B.E. 2556 cl.16 para.3(2) | `permeableArea >= 0.50 × qualifyingOpenSpace` | `VERIFIED` |
| `R-CL36-EX` | Clause 36 Road Matrix (Exempted Uses) | B.E. 2556 cl.36 + 9 Oct 2556 corr. (p. 82) | Applicability to unlisted `ย.9` condo unresolved → `INDETERMINATE` | `VERIFIED_TEXT` |
| `MR33-HR-DEF` | High-Rise Classification | MR 33 cl.1; BMA Ord. cl.5(110) | `height >= 23.00 m` (construction ground to roof slab) | `VERIFIED` |
| `MR33-XL-DEF` | Extra-Large Classification | MR 33 cl.1; BMA Ord. cl.5(102) | `mr33Area >= 10,000 m²` (all floors or any one floor) | `VERIFIED` |
| `MR33-ROAD-10` | MR 33 Road Access (`<= 30,000 m²`) | MR 33 cl.2 (MR 50 B.E. 2540 cl.5) | Frontage `>= 12 m` AND abutting ROW `>= 10 m` AND continuous ROW `>= 10 m` to `>= 10 m` receiving road AND `>= 12 m` clear land corridor | `VERIFIED` |
| `MR33-ROAD-18` | MR 33 Road Access (`> 30,000 m²`) | MR 33 cl.2 (MR 50 B.E. 2540 cl.5) | Same 4 conjuncts at `>= 18.00 m` ROW (`<= 30,000 m²` uses 10 m tier) | `VERIFIED` |
| `MR33-SET-6` | MR 33 Boundary & Road Setback | MR 33 cl.4 (MR 50 B.E. 2540 cl.7) | `>= 6.00 m` from other owners' land & public roads (above/below grade, excl. foundation) | `VERIFIED` |
| `MR33-PERIM-6` | MR 33 Perimeter Fire-Truck Road | MR 33 cl.3 (MR 50 B.E. 2540 cl.6) | `>= 6.00 m` unobstructed traffic surface around building | `VERIFIED` |
| `MR69-FIRE-HARDSTAND` | Fire & Ambulance Bays | MR 69 B.E. 2564 (MR 33 cl.29/1) | Fire bay `>= 3.00 × 10.00 m`; ambulance bay `>= 2.40 × 7.00 m`, clear height `>= 2.85 m`, walk `<= 60 m` | `VERIFIED` |
| `MR33-OS-30` | Residential Open Space (MR 33) | MR 33 cl.6(1) (MR 50 B.E. 2540 cl.7) | `qualifyingOpenSpace / siteArea >= 0.30` (30%) | `VERIFIED` |
| `BMA-OS-30` | Residential Open Space (BMA Ord.) | BMA Ord. B.E. 2544 cl.52(1) | `qualifyingOpenSpace / siteArea >= 0.30` (30%) | `VERIFIED` |
| `MR55-OS-30` | Residential Open Space (MR 55) | MR 55 cl.33(1) | `qualifyingOpenSpace / largestFloorArea >= 0.30` (30%) | `VERIFIED` |
| `BMA-FRONT-6-12` | Front Clear Open Space | BMA Ord. B.E. 2544 cl.52(6) | `> 2` fl / `> 8 m`: `>= 6 m`; `> 3` fl: `>= 12 m` over `>= 1/6` perimeter + `>= 6 m` internal access road (`>= 5 m` clear height if covered) | `VERIFIED` |
| `MR55-ROAD-CAT` | Road Setback (`> 2` fl / `> 8 m`) | MR 55 cl.41; BMA Ord. cl.50 | `W < 10 m`: `>= 6 m` from CL (`max(0, 6 - W/2)` straight abutting); `10 <= W <= 20 m`: `>= W / 10` from boundary; `W > 20 m`: `>= 2 m` from boundary | `VERIFIED` |
| `MR55-SIDE-OPEN` | Side / Rear Openings & Balconies | MR 55 cl.50; BMA Ord. cl.54 | `H <= 9 m` (fl ≤ 2): `>= 2.00 m`; `9 < H < 23 m` (or fl ≥ 3): `>= 3.00 m` | `VERIFIED` |
| `MR55-SLOPE-12` | 1:2 Sloped Height-to-Road Plane | MR 55 cl.44; BMA Ord. cl.49 | `H(point) <= 2 × d(opposite legal road boundary)` (`max(0, H/2 - W)` straight abutting) | `VERIFIED` |
| `BMA-PERIM-1-2` | Perimeter Open Space | BMA Ord. B.E. 2544 cl.55 | `H <= 15 m`: `>= 1.00 m`; `H > 15 m`: `>= 2.00 m` | `VERIFIED` |

---

## 3. Goldfish-Recomputed Golden Fixtures (Locked for Layer 1 Tests)

| Fixture ID | Scenario & Inputs | Goldfish-Recomputed Expected Values | Expected Verdicts & Binding Rule | Goldfish Recomputed? |
|---|---|---|---|---|
| `FIX-01-RECT-TOWER-12M` | 50 m × 40 m (`2,000 m²` / `500 sq.wah`) `ย.9`; verified `12.0 m` continuous ROW + `>= 12 m` corridor + `50 m` frontage; full-width 12 m front strip (`BMA-FRONT-6-12`), 6 m side/rear (`MR33-SET-6`), `floorToFloor = 3.2 m` | Base FAR allowance = **`14,000 m²`**. Plate = `38 × 22 =` **`836 m²`**; raw residual = **`1,164 m²`** (`58.2%` of land `>= 30%`). Frontage 1:2 plane reaches **`48 m`** (`2 × (12 + 12)`). 15 full storeys (`48.0 m`) + 2 stepped storeys = `15×836 + 775.20 + 714.40 =` **`14,029.60 m²`** geometric capacity → **FAR `14,000 m²` binds!** Permeable trap: if `864 m²` fire ring is impermeable, only `300 m²` permeable vs `582 m²` required → `R-OSR-PERM`: `VIOLATED` (or `SATISFIED` if permeable fire-paver surface qualifies). | `MR33-ROAD-10`: `SATISFIED`; `R-FAR-01`: `BINDING` (`14,000 m²`); `R-OSR-PERM` flips on surface permeability! | `YES` |
| `FIX-02-RECT-LOWRISE-6M5` | Same `2,000 m²` plot; verified `6.5 m` ROW; `50 m` frontage; Low-Rise (`floorToFloor = 3.0 m`, 7 storeys = `21.0 m < 23.00 m`), full-width `12 m` front strip (`BMA-FRONT-6-12`), `3 m` side/rear (`MR55-SIDE-OPEN`) | `MR55-ROAD-CAT` = `2.75 m`; 1:2 plane at 21 m = `4.00 m`; **`BMA-FRONT-6-12` (`12 m`) governs front setback!** Plate = `44 × 25 =` **`1,100 m²`**; 7 storeys = **`7,700 m²`** (`< 10,000 m²`). Raw residual = **`900 m²`** (`>= 600 m²` BMA 30%, `>= 330 m²` MR55 30%, `>= 346.50 m²` zoning OSR 4.5%; requires `>= 450 m²` permeable). Front run `44 m >= 138/6 = 23 m`. | Play A Tower: `VIOLATED` (`MR33-ROAD-10`); Play B Low-Rise: `MR33-*`: `NOT_APPLICABLE`, `BMA-FRONT-6-12` & `MR33-HR-DEF` binding, `7,700 m²` | `YES` |
| `FIX-03-HEIGHT-XL-BOUNDARY` | (a) Height triplet (`area < 10,000 m²`, verified `6.5 m` ROW): `22.99 / 23.00 / 23.01 m`. (b) Extra-large triplet (`H = 21.0 m < 23 m`, verified `6.5 m` ROW): `9,999.99 / 10,000.00 / 10,000.01 m²`. | Both triplets yield exact sequence `NOT_APPLICABLE / VIOLATED / VIOLATED` for `MR33-ROAD-10`, activating MR33 setbacks & fire access at exact equality (`23.00 m` and `10,000.00 m²`). | Exact inclusive `>= 23.00 m` & `>= 10,000.00 m²` | `YES` |
| `FIX-04-ROAD-BOUNDARY` | (a) `28 m`, `12,000 m²` tower: verified continuous ROW `9.99 / 10.00 / 10.01 m`. (b) `30,000.00 m²` vs `30,000.01 m²` at `10.00 m` & `17.99 / 18.00 / 18.01 m`. (c) Missing continuity or `< 12 m` corridor. (d) MR55 road bands at `5.99 / 6.00 / 9.99 / 10.00 / 20.00 / 20.01 m`. | `9.99 → VIOLATED`, `10.00/10.01 → SATISFIED`. `30,000.00 m²` stays in `10 m` tier; `30,000.01 m²` flips to `18 m` tier (`17.99 → VIOLATED`, `18.00 → SATISFIED`). Corridor `< 12 m` → `VIOLATED` even if continuity is unknown! | Exact boundary & conjunct logic | `YES` |
| `FIX-05-SW38-INDETERMINATE` | Real **SW38 Place** (`2,572.21 m²`, `643.05 sq.wah`, perimeter `261.64 m`, 12 vertices; `roadWidthVerified: false`, `cadastralVerified: false`, interactive default `6.5 m`) | Legal abutment, cadastral area, public-road status, ROW width & continuity remain `INDETERMINATE` while scenario geometry renders cleanly under the same `evalId` with explicit assumption badges. | `INDETERMINATE` on unverified ROW/cadastral rules | `YES` |
