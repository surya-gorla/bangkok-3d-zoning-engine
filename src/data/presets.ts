/**
 * Curated preset parcels for the Bangkok zoning & feasibility demo.
 *
 * Provenance:
 * - `SW38_PLACE_PRESET` ring is the real OpenStreetMap compound outline
 *   (way 1448551501) recorded in `docs/evidence/parcel_and_site.md` §1.
 *   It is a proxy outline, not a DOL cadastral title. The frontage soi's
 *   legal right-of-way width is INDETERMINATE, hence `roadWidthVerified: false`.
 * - `SUKHUMVIT_12M_TOWER_PRESET` is an explicitly ILLUSTRATIVE L-shaped corner
 *   scenario on the real Sukhumvit Soi 38/36 street grid, placed in the same
 *   ย.9-23 subzone area to demonstrate a wide-road (>= 12 m) case where
 *   high-rise is unlocked and concave containment matters. Its geometry is
 *   synthetic, so `cadastralVerified` and `roadWidthVerified` are both false.
 */
import type { LngLat } from '../engine/types';

export interface PresetParcel {
  /** Stable preset identifier. */
  id: 'sw38-place' | 'sukhumvit-12m-tower';
  /** Human-readable label for the preset picker. */
  name: string;
  /** Short explanation of what the preset demonstrates and how solid it is. */
  description: string;
  /** Open WGS84 ring, `[lng, lat]`; edge `i` connects vertex `i` -> `i + 1`. */
  ring: LngLat[];
  /** Edge indices that front the access road. */
  frontageEdgeIndices: number[];
  /** Nearest named road / soi. */
  roadName: string;
  /** Assumed access-road right-of-way width used by the setback envelope. */
  defaultRoadWidthM: number;
  /** True only once the legal right-of-way width is verified from a primary source. */
  roadWidthVerified: boolean;
  /** BMA comprehensive-plan zone code. */
  zoneCode: string;
  /** BMA subzone code. */
  subzoneCode: string;
  /** Bangkok district / khet. */
  district: string;
  /** True only once the parcel outline is confirmed against a cadastral title. */
  cadastralVerified: boolean;
}

/** Real SW38 Place compound outline (OSM way 1448551501), 12 vertices, 2,572.2 m². */
export const SW38_PLACE_PRESET: PresetParcel = {
  id: 'sw38-place',
  name: 'SW38 Place (Soi Saengchai 6.5 m soi)',
  description:
    'Real 12-vertex residential compound ring off ซอยแสงชัย. Legal right-of-way width is ' +
    'INDETERMINATE, so the 6.5 m soi is an assumption: the constrained case where a ' +
    'high-rise envelope is blocked.',
  ring: [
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
  ],
  frontageEdgeIndices: [10, 11],
  roadName: 'ซอยแสงชัย (Soi Saengchai)',
  defaultRoadWidthM: 6.5,
  roadWidthVerified: false,
  zoneCode: 'ย.9',
  subzoneCode: 'ย.9-23',
  district: 'Khlong Tan, Khlong Toei',
  cadastralVerified: false,
};

/**
 * ILLUSTRATIVE ~3,276 m² concave L-shaped corner plot on the Sukhumvit 38/36 grid,
 * fronting an assumed >= 12 m road. Legs are ~42 m wide with 60 m frontages, so a
 * substantial tower footprint survives the 12 m front + 6 m side/rear setbacks.
 * Not a surveyed parcel: geometry is synthetic.
 */
export const SUKHUMVIT_12M_TOWER_PRESET: PresetParcel = {
  id: 'sukhumvit-12m-tower',
  name: 'Sukhumvit 38/36 corner (12 m road, L-shape)',
  description:
    'Illustrative ย.9 concave L-shaped corner scenario (~3,276 m²) on the real Sukhumvit ' +
    'Soi 38/36 grid. With an assumed 12 m road, high-rise is unlocked and the concave ' +
    'notch visibly exercises polygon containment. Synthetic geometry, not a title parcel.',
  ring: [
    [100.579, 13.718],
    [100.5795547, 13.718],
    [100.5795547, 13.7183796],
    [100.5793883, 13.7183796],
    [100.5793883, 13.7185423],
    [100.579, 13.7185423],
  ],
  frontageEdgeIndices: [0, 5],
  roadName: 'Sukhumvit Soi 38 / Soi 36',
  defaultRoadWidthM: 12.0,
  roadWidthVerified: false,
  zoneCode: 'ย.9',
  subzoneCode: 'ย.9-23',
  district: 'Khlong Tan, Khlong Toei',
  cadastralVerified: false,
};

/** All curated presets, in picker order. */
export const PRESET_PARCELS: PresetParcel[] = [SW38_PLACE_PRESET, SUKHUMVIT_12M_TOWER_PRESET];
