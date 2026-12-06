/**
 * Law-agnostic 3D allowable envelope slicer.
 *
 * No Bangkok legal numbers live here. Every threshold, setback, FAR/OSR and
 * height cap arrives through the typed parameter objects, so verified rules
 * can plug in later without touching the geometry.
 */

import {
  insetPolygonByEdgeDistances,
  intersectPolygonSets,
  normalizeRingWithFrontage,
  polygonArea,
} from './geometry';
import type { Polygon2D, Ring2D } from './types';

/** Minimum slice/footprint area (m²) below which the envelope counts as collapsed. */
export const ENVELOPE_MIN_AREA_SQM = 1e-2;
/** Vertical sampling step (m) along an active sloped plane. */
const SLOPED_PLANE_STEP_M = 1.5;
const Z_EPSILON = 1e-9;

/**
 * A sloped height plane measured from the opposite side of the road.
 * `slopeRatio = 2` means a 1:2 height-to-distance plane: at height `z` the
 * horizontal distance from the opposite road edge must be `>= z / slopeRatio`,
 * so the inward setback from the frontage edge is
 * `max(0, z / slopeRatio - roadWidthM)`.
 */
export interface SlopedPlaneSpec {
  frontageEdgeIndices: number[];
  roadWidthM: number;
  slopeRatio: number;
}

/** Setbacks that apply over a vertical band `[minZ, maxZ]`. */
export interface HeightBand {
  minZ: number;
  maxZ: number;
  frontSetbackM: number;
  sideRearSetbackM: number;
}

export interface EnvelopeRuleInput {
  /** Parcel ring in local metres. Edge `i` runs from vertex `i` to `i + 1`. */
  parcelLocal: Ring2D;
  frontageEdgeIndices: number[];
  frontSetbackM: number;
  sideRearSetbackM: number;
  maxHeightM: number;
  slopedPlane?: SlopedPlaneSpec | null;
  heightBands?: Array<{
    minZ: number;
    maxZ: number;
    frontSetbackM: number;
    sideRearSetbackM: number;
  }>;
}

export interface EnvelopeSlice {
  zMin: number;
  zMax: number;
  polygons: Polygon2D[];
  areaSqm: number;
}

export interface EnvelopeResult {
  slices: EnvelopeSlice[];
  buildableFootprint: Polygon2D[];
  buildableAreaSqm: number;
  maxEnvelopeVolumeM3: number;
  maxAchievableHeightM: number;
  collapsed: boolean;
  diagnostics: string[];
}

interface SetbackProfile {
  frontSetbackM: number;
  sideRearSetbackM: number;
  slopedSetbackM: number;
  slopedEdges: Set<number>;
}

function resolveSetbacks(
  input: EnvelopeRuleInput,
  zBandSample: number,
  zSlopeEval: number,
): SetbackProfile {
  const bands = input.heightBands ?? [];
  const overlapping = bands.filter(
    (band) => band.maxZ >= zBandSample - Z_EPSILON && band.minZ <= zBandSample + Z_EPSILON,
  );

  let frontSetbackM = input.frontSetbackM;
  let sideRearSetbackM = input.sideRearSetbackM;
  if (overlapping.length > 0) {
    frontSetbackM = Math.max(...overlapping.map((band) => band.frontSetbackM));
    sideRearSetbackM = Math.max(...overlapping.map((band) => band.sideRearSetbackM));
  }

  const sloped = input.slopedPlane;
  let slopedSetbackM = 0;
  let slopedEdges = new Set<number>();
  if (sloped && sloped.slopeRatio > 0 && sloped.roadWidthM >= 0) {
    slopedSetbackM = Math.max(0, zSlopeEval / sloped.slopeRatio - sloped.roadWidthM);
    slopedEdges = new Set(sloped.frontageEdgeIndices);
  }

  return { frontSetbackM, sideRearSetbackM, slopedSetbackM, slopedEdges };
}

function edgeDistances(
  ring: Ring2D,
  input: EnvelopeRuleInput,
  profile: SetbackProfile,
  extraSetbackM: number,
): number[] {
  const frontage = new Set(input.frontageEdgeIndices);
  const extra = Math.max(0, extraSetbackM);
  return ring.map((_, index) => {
    let distance = frontage.has(index) ? profile.frontSetbackM : profile.sideRearSetbackM;
    if (profile.slopedEdges.has(index)) {
      distance = Math.max(distance, profile.slopedSetbackM);
    }
    return distance + extra;
  });
}

function envelopeBetween(
  ring: Ring2D,
  input: EnvelopeRuleInput,
  zMin: number,
  zMax: number,
  extraSetbackM = 0,
): Polygon2D[] {
  const profile = resolveSetbacks(input, zMin, zMax);
  const distances = edgeDistances(ring, input, profile, extraSetbackM);
  try {
    const result = insetPolygonByEdgeDistances(ring, distances, { capSegments: 6 });
    return result.polygons.filter((poly) => polygonArea(poly) >= ENVELOPE_MIN_AREA_SQM);
  } catch {
    // polygon-clipping can fail numerically on extreme setbacks relative to a
    // tiny parcel; treat that as a fully collapsed envelope rather than crash.
    return [];
  }
}

/**
 * Exact allowable envelope polygons at an arbitrary height `z`.
 *
 * `extraSetbackM` adds the same inward distance to every edge, which lets the
 * massing generator sculpt tower/ground plates without nesting boolean offsets.
 * Used for containment checks and for floor-plate extraction.
 */
interface NormalizedEnvelopeInput {
  ring: Ring2D;
  input: EnvelopeRuleInput;
}

function normalizeEnvelopeInput(input: EnvelopeRuleInput): NormalizedEnvelopeInput {
  const normalized = normalizeRingWithFrontage(
    input.parcelLocal,
    input.frontageEdgeIndices,
  );
  const mapEdge = (index: number): number => normalized.edgeIndexMap[index] ?? -1;
  const mappedInput: EnvelopeRuleInput = {
    ...input,
    parcelLocal: normalized.ring,
    frontageEdgeIndices: normalized.frontageEdgeIndices,
  };
  if (input.slopedPlane !== undefined) {
    mappedInput.slopedPlane =
      input.slopedPlane === null
        ? null
        : {
            ...input.slopedPlane,
            frontageEdgeIndices: [
              ...new Set(
                input.slopedPlane.frontageEdgeIndices
                  .map(mapEdge)
                  .filter((index) => index >= 0),
              ),
            ],
          };
  }
  return {
    ring: normalized.ring,
    input: mappedInput,
  };
}

export function getEnvelopePolygonsAtHeight(
  input: EnvelopeRuleInput,
  z: number,
  extraSetbackM = 0,
): Polygon2D[] {
  const height = Math.max(0, z);
  const normalized = normalizeEnvelopeInput(input);
  return envelopeBetween(
    normalized.ring,
    normalized.input,
    height,
    height,
    extraSetbackM,
  );
}

/**
 * Allowable envelope polygons over the full vertical interval `[zBase, zTop]`.
 *
 * Every elevation breakpoint inside the interval (height-band transitions and
 * the sloped-plane onset) is evaluated and the results are intersected, so a
 * floor spanning `[3, 6]` can never overflow a tighter `[4, 5]` band.
 */
export function getEnvelopePolygonsForInterval(
  input: EnvelopeRuleInput,
  zBase: number,
  zTop: number,
  extraSetbackM = 0,
): Polygon2D[] {
  const lo = Math.max(0, Math.min(zBase, zTop));
  const hi = Math.max(0, Math.max(zBase, zTop));
  if (hi > input.maxHeightM + Z_EPSILON) return [];
  const normalized = normalizeEnvelopeInput(input);
  const working = normalized.input;

  const points = new Set<number>([lo, hi]);
  for (const band of input.heightBands ?? []) {
    if (band.minZ > lo && band.minZ < hi) points.add(band.minZ);
    if (band.maxZ > lo && band.maxZ < hi) points.add(band.maxZ);
  }
  const sloped = input.slopedPlane;
  if (sloped && sloped.slopeRatio > 0) {
    const onset = sloped.roadWidthM * sloped.slopeRatio;
    if (onset > lo && onset < hi) points.add(onset);
  }

  const elevations = [...points].sort((a, b) => a - b);
  let result: Polygon2D[] | null = null;
  if (elevations.length === 1) {
    return envelopeBetween(normalized.ring, working, lo, hi, extraSetbackM);
  }
  for (let i = 0; i + 1 < elevations.length; i++) {
    const z0 = elevations[i]!;
    const z1 = elevations[i + 1]!;
    const zMid = (z0 + z1) / 2;
    const polygons = envelopeBetween(normalized.ring, working, zMid, z1, extraSetbackM);
    result = result === null ? polygons : intersectPolygonSets(result, polygons);
    if (result.length === 0) return [];
  }
  return result ?? [];
}

function elevationBreakpoints(input: EnvelopeRuleInput): number[] {
  const maxHeight = Math.max(0, input.maxHeightM);
  const points = new Set<number>([0, maxHeight]);

  for (const band of input.heightBands ?? []) {
    if (band.minZ > 0 && band.minZ < maxHeight) points.add(band.minZ);
    if (band.maxZ > 0 && band.maxZ < maxHeight) points.add(band.maxZ);
  }

  const sloped = input.slopedPlane;
  if (sloped && sloped.slopeRatio > 0) {
    const onset = sloped.roadWidthM * sloped.slopeRatio;
    if (onset > 0 && onset < maxHeight) points.add(onset);
    for (let z = onset; z < maxHeight; z += SLOPED_PLANE_STEP_M) {
      if (z > 0) points.add(z);
    }
  }

  return [...points].filter((z) => z >= 0 && z <= maxHeight).sort((a, b) => a - b);
}

/**
 * Slice the allowable envelope into horizontal prisms.
 *
 * Each slice is evaluated with the strictest setback at its roof `zMax`, so a
 * floor plate whose roof is at or below `zMax` is fully contained at every
 * elevation in `[zMin, zMax]`, including under sloped planes.
 */
export function computeAllowableEnvelope(input: EnvelopeRuleInput): EnvelopeResult {
  const normalized = normalizeEnvelopeInput(input);
  const ring = normalized.ring;
  const working = normalized.input;
  const diagnostics: string[] = [];

  if (ring.length < 3) {
    return {
      slices: [],
      buildableFootprint: [],
      buildableAreaSqm: 0,
      maxEnvelopeVolumeM3: 0,
      maxAchievableHeightM: 0,
      collapsed: true,
      diagnostics: ['parcel ring has fewer than 3 vertices'],
    };
  }

  const breakpoints = elevationBreakpoints(input);
  const slices: EnvelopeSlice[] = [];
  let collapsed = false;

  for (let i = 0; i + 1 < breakpoints.length; i++) {
    const zMin = breakpoints[i]!;
    const zMax = breakpoints[i + 1]!;
    if (zMax - zMin <= Z_EPSILON) continue;

    const zMid = (zMin + zMax) / 2;
    // Evaluate the sloped plane at the slice roof `zMax`: the setback grows with
    // height, so this is the conservative upper bound that guarantees the whole
    // prism [zMin, zMax] stays behind its own 1:2 plane.
    const polygons = envelopeBetween(ring, working, zMid, zMax);
    const areaSqm = polygons.reduce((sum, poly) => sum + polygonArea(poly), 0);

    if (areaSqm < ENVELOPE_MIN_AREA_SQM) {
      collapsed = true;
      diagnostics.push(
        `envelope collapsed at z=${zMax.toFixed(2)} m (area ${areaSqm.toFixed(4)} m²)`,
      );
      break;
    }

    slices.push({ zMin, zMax, polygons, areaSqm });
  }

  if (breakpoints.length < 2) {
    collapsed = true;
    diagnostics.push('maxHeightM is zero: nothing can be built');
  }

  const buildableFootprint = envelopeBetween(ring, working, 0, 0);
  const buildableAreaSqm = buildableFootprint.reduce(
    (sum, poly) => sum + polygonArea(poly),
    0,
  );

  if (buildableAreaSqm < ENVELOPE_MIN_AREA_SQM && !collapsed) {
    collapsed = true;
    diagnostics.push('ground footprint is below the minimum buildable area');
  }

  const maxEnvelopeVolumeM3 = slices.reduce(
    (sum, slice) => sum + slice.areaSqm * (slice.zMax - slice.zMin),
    0,
  );
  const maxAchievableHeightM = slices.length > 0 ? slices[slices.length - 1]!.zMax : 0;

  return {
    slices,
    buildableFootprint,
    buildableAreaSqm,
    maxEnvelopeVolumeM3,
    maxAchievableHeightM,
    collapsed,
    diagnostics,
  };
}
