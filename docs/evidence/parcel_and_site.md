# Parcel & Site Evidence — Primary Preset

> **Task:** `WF-P1-PARCEL` · **Owner:** Workforce (Pi / SubQ Savant, low) · **Date:** 2026-12-05
> **Parent:** [AGENTS.md](../../AGENTS.md) · [FIRST_CHECKS.md](../FIRST_CHECKS.md) · [VERIFICATION_DOCTRINE.md](../VERIFICATION_DOCTRINE.md)

**Verdict of this document:** the BMA zone match and the surrounding OSM 3D-context source are verified. The parcel outline is a **real OSM compound outline, not a DOL cadastral title**, and the frontage road's **legal right-of-way width is `INDETERMINATE`**. No value below is locked as a legal rule.

---

## 0. Selected site

| Item | Value |
|---|---|
| Site | **SW38 Place** residential compound (`landuse=residential`, `residential=apartments`) |
| OSM way | [`1448551501`](https://www.openstreetmap.org/way/1448551501) |
| Location | Off **ซอยแสงชัย (Soi Saengchai)**, Khlong Tan, Khlong Toei, Bangkok |
| BMA zone | **ย.9** — High-Density Residential (Brown), subzone **ย.9-23** |
| Outline area | **2,572.2 m² = 643.1 sq.wah ≈ 1.61 rai** (local-meter computation) |
| Vertices | 12 (irregular, non-rectangular; 261.6 m perimeter) |
| Frontage | Edges **10** and **11** touch a paved service lane; nearest named public soi is **ซอยแสงชัย**, ≈3.8 m beyond |

Why this site: it is a real, named, mid-size residential compound inside a confirmed `ย.9` subzone, with a genuinely irregular outline (5–12-vertex class), a real named soi access, and dense real neighbouring buildings. It is a **proxy outline** until a DOL title/land parcel is obtained.

---

## 1. Exact WGS84 outline (EPSG:4326, `[lng, lat]`)

```json
{
  "type": "Polygon",
  "coordinates": [[
    [100.5773476, 13.7186752],
    [100.5778922, 13.7186738],
    [100.5780724, 13.7186771],
    [100.5781828, 13.7187078],
    [100.5781851, 13.7187777],
    [100.5782742, 13.7187766],
    [100.5783103, 13.7186523],
    [100.5783242, 13.7184486],
    [100.5776469, 13.7184154],
    [100.5775807, 13.7184695],
    [100.5775393, 13.7185033],
    [100.5775056, 13.7185308],
    [100.5773476, 13.7186752]
  ]]
}
```

Vertex order is OSM ring order. Edge `i` connects vertex `i` → `i+1` (edge 11 closes to vertex 0).

| V | lng | lat | Edge from V | Edge length (m) | Bearing (°) |
|---:|---|---|---:|---:|---:|
| 0 | 100.5773476 | 13.7186752 | 0 | 58.9 | 90.2 |
| 1 | 100.5778922 | 13.7186738 | 1 | 19.5 | 88.9 |
| 2 | 100.5780724 | 13.7186771 | 2 | 12.4 | 74.1 |
| 3 | 100.5781828 | 13.7187078 | 3 | 7.7 | 1.8 |
| 4 | 100.5781851 | 13.7187777 | 4 | 9.6 | 90.7 |
| 5 | 100.5782742 | 13.7187766 | 5 | 14.3 | 164.1 |
| 6 | 100.5783103 | 13.7186523 | 6 | 22.6 | 176.2 |
| 7 | 100.5783242 | 13.7184486 | 7 | 73.3 | 267.1 |
| 8 | 100.5776469 | 13.7184154 | 8 | 9.3 | 309.9 |
| 9 | 100.5775807 | 13.7184695 | 9 | 5.8 | 309.8 |
| 10 | 100.5775393 | 13.7185033 | **10 (frontage)** | **4.7** | 309.8 |
| 11 | 100.5775056 | 13.7185308 | **11 (frontage)** | **23.4** | 313.1 |

**Area basis:** shoelace on a local equirectangular projection at latitude 13.7186 (`kx = 111,320·cos φ`, `ky = 110,540`), OSM ring vertices. Accuracy for a 2,572 m² polygon at this latitude is within ~0.1 %; it is not a surveyed cadastral area. `sq.wah = m² / 4`.

---

## 2. Structured site-fact ledger

| Fact ID | Field | Source & Date | Measurement Basis | Accuracy / Limits | Value | Status |
|---|---|---|---|---|---|---|
| `S-PARCEL-01` | Identifiable site | OpenStreetMap way `1448551501`, fetched 2026-12-05 via OSM API 0.6 | Named `landuse=residential` / `residential=apartments` polygon | OSM is community data; not a title deed | SW38 Place, Khlong Tan, Khlong Toei | `VERIFIED_SECONDARY` |
| `S-PARCEL-02` | Official cadastral parcel & recorded area | DOL LandsMaps (`landsmaps.dol.go.th`) | Interactive title/land parcel lookup | **Host unreachable from this network (HTTP 000)**; no DOL title/land number obtained | `INDETERMINATE` | `INDETERMINATE` |
| `S-PARCEL-03` | Parcel outline geometry | OSM way `1448551501`, 2026-12-05 | OSM ring vertices, EPSG:4326 | Compound outline, **not** a cadastral boundary; ± few m relative to fence/title | 12-vertex ring in §1 | `PROXY_OUTLINE` |
| `S-PARCEL-04` | Outline area | Computed from §1 | Local-meter shoelace; 1 sq.wah = 4 m² | ±0.1 % projection; not survey-grade | **2,572.2 m² = 643.1 sq.wah** | `COMPUTED` |
| `S-ZONE-01` | BMA subzone at centroid | BMA City Planning GIS, `cpudgiapp.bangkok.go.th`, service `GI_Platform/BMAGI_Planing/MapServer/1`, queried 2026-12-05 | Point query at `100.5778622,13.7186141`, `outSR=4326` | Official BMA web service; map is the operative plan layer. Full parcel is ≈267 m inside the zone boundary (min vertex-to-boundary distance), so no boundary ambiguity | **ย.9 / ย.9-23**, brown, “ที่ดินประเภทที่อยู่อาศัยหนาแน่นมาก” | `VERIFIED` |
| `S-ZONE-02` | Zone attributes from BMA service | Same ArcGIS layer, record `OBJECTID=197`, `LUP_ID=360` | Attribute query | These are plan-layer attributes; do **not** lock them as final legal rules without the Royal Gazette text | FAR **7**; OSR **4.5**; `LUP_MAX_HE=0`; `LUP_F_SETB=0` | `RECORDED` |
| `S-ZONE-03` | Official plan document links | BMA service fields `LAW_URL`, `TABLE_URL` | Metadata only | Google Drive links; not fetched/audited in this task | Present in service record | `POINTER_ONLY` |
| `S-ROAD-01` | Frontage road geometry | OSM, 2026-12-05 | Nearest-way distance from parcel ring | Service lane touches edges 10–11 at 0.0 m; named soi is 3.8 m beyond | Unnamed `highway=service` (paved) → **ซอยแสงชัย** (`unclassified`/`residential`) | `VERIFIED_SECONDARY` |
| `S-ROAD-02` | Carriageway width (measured/estimated) | OSM tags on ซอยแสงชัย: `lanes=2`, `surface=asphalt`; **no `width` tag** | 2 lanes × 3.0–3.25 m typical Bangkok lane | Estimate only; parking/verge excluded; not a ROW measurement | **≈6.0–6.5 m pavement** (interactive default), ROW unknown | `ESTIMATED` |
| `S-ROAD-03` | Legal public right-of-way width & continuity | BMA transport-project layer 4 (`TPL_WIDTH`, “ความกว้างของเขตทาง”) queried 300 m around site | ArcGIS point+buffer query, 2026-12-05 | Returned **0 features** near the site; no official ROW record for this soi. Cannot certify public ROW continuity to Sukhumvit Road | `INDETERMINATE` | `INDETERMINATE` |
| `S-CTX-01` | Surrounding OSM buildings | Live Overpass `around:300` query, 2026-12-05T15:42:51Z; cross-checked OSM API 0.6 snapshot | Count of building ways within 300 m of centroid | Community data; heights incomplete | **264 building ways**; **53 with `building:levels`**; **0 with `height`** | `VERIFIED` |
| `S-CTX-02` | Surrounding OSM roads | Same Overpass response | Highway ways within 300 m | Community data | **143 highway ways**; **9 distinct named roads** (incl. ซอยแสงชัย, ซอยสุขุมวิท 36, ซอยสุขุมวิท 38) | `VERIFIED` |
| `S-CTX-03` | Live 3D vector tiles (zero key) | OpenFreeMap, styles `liberty` / `positron`, TileJSON `tiles.openfreemap.org/planet`, fetched 2026-12-05 | HTTP GET + MVT decode at z14/x=12769/y=7561 | **TileJSON `maxzoom=14`**; z15 returns an empty tile. Street-level detail is overzoomed/generalised | Style HTTP 200; tile HTTP 200, **276,138 bytes**; `building`, `transportation`, `transportation_name` layers present | `VERIFIED_WITH_LIMIT` |
| `S-CTX-04` | 3D buildings in the live tile | Same z14 tile, MVT decoded with `@mapbox/vector-tile` | Feature geometry within 300 m of parcel centroid | Generalised z14 features, not individual footprints | **9 building features**, **all 9 with `render_height`** (4, 5, 8, 11, 15, 19, 22, 30, 41 m); 24 transport features | `VERIFIED` |
| `S-CTX-05` | Static GeoJSON fallback | Overpass `out tags geom` around 300 m, 2026-12-05 | Cache raw OSM ways + geometry as GeoJSON | Snapshot is real and reproducible; not committed here because this task's write scope is this document only | **215,781-byte** response: 407 elements (264 buildings + 143 highways) | `VERIFIED_FEASIBLE` |
| `S-CTX-06` | Overpass availability | `overpass-api.de`, 2026-12-05 | Live queries with backoff | One query succeeded; a retry immediately after returned **HTTP 502 “at capacity”**. Not a permanent failure | Intermittent | `INTERMITTENT` |

---

## 3. Verification detail

### 3.1 BMA zone (official service)

- Service: `https://cpudgiapp.bangkok.go.th/arcgis/rest/services/GI_Platform/BMAGI_Planing/MapServer/1`
- Query used (point, WGS84):
  `.../query?geometry=100.5778622,13.7186141&geometryType=esriGeometryPoint&inSR=4326&spatialRel=esriSpatialRelIntersects&outFields=LUP_ZONE,LUP_SUBZON&returnGeometry=false&f=json`
- Result: `{"LUP_ZONE":"ย.๑๐"...}` was returned for points ~13.7231/13.7261; the selected parcel centroid returned **`ย.๙` / `ย.๙-๒๓`**.
- Full-parcel check: every vertex of the §1 ring falls inside the `ย.9-23` polygon (`OBJECTID=197`); minimum vertex-to-zone-boundary distance ≈ **267 m**. The zone assignment is therefore not an edge case.
- Caveat: a Thai-text `where=LUP_ZONE='ย.๙'` filter returned no rows from this client (encoding/escaping), so the zone was proven by point queries and attribute enumeration, not by a text filter.

### 3.2 3D context sources

**Can we (a) load live OpenFreeMap/MapLibre 3D vector tiles + roads in the browser with zero API key?**
Yes, with a documented limit. `https://tiles.openfreemap.org/styles/liberty` and `/styles/positron` return HTTP 200 without a key. The vector source is `https://tiles.openfreemap.org/planet`. TileJSON declares **maxzoom 14**; the z14 tile covering the parcel returns HTTP 200 with `building`, `transportation`, and `transportation_name` layers. 3D building heights come from `render_height`. At z15 the server returns an empty tile, so the app must overzoom z14 for street-level display.

**Can we (b) cache a real static GeoJSON snapshot for the preset as an instant fallback?**
Yes. A single Overpass `out tags geom` query within 300 m returned 215,781 bytes covering 264 building ways and 143 highway ways. The same data can be fetched key-free from the OSM API 0.6 `/map?bbox=` endpoint (verified: 754,445-byte XML response for the 600 m context box) if Overpass is at capacity. The fallback can therefore be a genuine OSM snapshot (ODbL, attribution required), not synthetic data.

Overpass query used:

```overpassql
[out:json][timeout:60];
(
  way(around:300,13.7186141,100.5778622)["building"];
  way(around:300,13.7186141,100.5778622)["highway"];
);
out tags geom;
```

### 3.3 Road / right-of-way

- Named road: **ซอยแสงชัย (Soi Saengchai)**, OSM way `1489301485` / `1513884158`, `lanes=2`, `surface=asphalt`, no `width`.
- The parcel's edges 10–11 abut an unnamed paved `service` lane (way `1391250722`); the named soi is ≈3.8 m beyond.
- OSM width: **absent**. Estimated carriageway from 2 lanes: **6.0–6.5 m**.
- Official BMA ROW: **not established**. The BMA transport-project layer exposes `TPL_WIDTH` (“ความกว้างของเขตทาง”), but a 300 m query around the site returned zero features. Per the repo's Zero-Pothole doctrine, legal ROW width and continuity are therefore **`INDETERMINATE`**, not satisfied by the pavement estimate.

---

## 4. What is still open

1. Obtain a DOL title/land parcel (LandsMaps) for the true cadastral outline and recorded area; replace `S-PARCEL-03` if it differs.
2. Obtain an official BMA/DOH right-of-way width or road-register entry for ซอยแสงชัย; keep `S-ROAD-03` `INDETERMINATE` until then.
3. Independently re-run the BMA zone query at several points along the parcel and have Goldfish audit the subzone before locking any preset.
4. Fetch and audit the Royal Gazette rule text for `ย.9` before copying FAR/OSR/setbacks from `S-ZONE-02` into engine rules.
5. Cache the 300 m OSM snapshot as GeoJSON in a later task (outside this task's write scope) and record its OSM timestamp.
