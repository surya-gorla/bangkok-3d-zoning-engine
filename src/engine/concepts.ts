/**
 * Law-agnostic concept massing generator and typed area ledger.
 *
 * Given an envelope rule input and a concept spec (floor-to-floor height,
 * FAR/OSR caps, sellable efficiency), stacks contained floor plates inside
 * the allowable envelope and reconciles a typed area ledger.
 */

import {
  computeAllowableEnvelope,
  getEnvelopePolygonsForInterval,
  type EnvelopeRuleInput,
} from './envelope';
import { normalizeRing, polygonArea } from './geometry';
import type { Polygon2D, Ring2D } from './types';

const AREA_EPSILON = 1e-6;
const DEFAULT_MIN_VIABLE_PLATE_SQM = 1;

export interface TypedAreaLedger {
  plotAreaSqm: number;
  plotAreaSqWah: number;
  statutoryMaxFarAreaSqm: number | null;
  modeledFarAreaSqm: number;
  constructedGrossAreaSqm: number;
  estimatedSellableAreaSqm: number;
  sellableEfficiencyRatio: number;
  footprintAreaSqm: number;
  /** Ground plate as a share of plot area; optional so non-plate ledgers stay valid. */
  groundCoveragePct?: number;
  groundOpenSpaceSqm: number;
  groundOpenSpaceRatioPct: number;
  osrAgainstFarPct: number | null;
}

export interface FloorPlate {
  floorIndex: number;
  zBase: number;
  zTop: number;
  floorHeight: number;
  polygon: Polygon2D;
  areaSqm: number;
  kind: 'podium' | 'tower' | 'lowrise';
}

export interface ConceptDesign {
  id: string;
  name: string;
  strategyTag: string;
  summary: string;
  floors: FloorPlate[];
  totalHeightM: number;
  floorCount: number;
  ledger: TypedAreaLedger;
  viable: boolean;
  unviableReason?: string;
}

export interface ConceptSpec {
  id: string;
  name: string;
  strategyTag: string;
  summary: string;
  envelopeInput: EnvelopeRuleInput;
  maxFarAreaSqm: number | null;
  minOpenSpaceRatioOfPlot?: number;
  minOsrOfFar?: number;
  floorToFloorM: number;
  podiumFloors?: number;
  towerExtraInsetM?: number;
  sellableEfficiencyRatio: number;
  minViablePlateSqm?: number;
  kind: 'tower' | 'lowrise';
}

function halfMinBBoxDimension(ring: Ring2D): number {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const point of ring) {
    minX = Math.min(minX, point[0]);
    minY = Math.min(minY, point[1]);
    maxX = Math.max(maxX, point[0]);
    maxY = Math.max(maxY, point[1]);
  }
  if (!Number.isFinite(minX)) return 1;
  return Math.max(1, Math.min(maxX - minX, maxY - minY) / 2);
}

function envelopeLargest(
  input: EnvelopeRuleInput,
  zBase: number,
  zTop: number,
  extraSetbackM: number,
): Polygon2D | null {
  return largest(getEnvelopePolygonsForInterval(input, zBase, zTop, extraSetbackM));
}

interface ExtraSetbackResult {
  polygon: Polygon2D;
  extraSetbackM: number;
}

/**
 * Find a uniform additional setback (applied to every parcel edge in one exact
 * inset) whose plate area is at most `targetArea`.
 *
 * polygon-clipping is numerically fragile at some offsets, so the search is a
 * coarse monotone scan that brackets the crossing, followed by refinement.
 * Isolated numerical collapses are skipped instead of poisoning a bisection.
 * Every candidate comes from the parcel ring, so it is strictly inside the
 * allowable envelope.
 */
function searchExtraSetback(
  input: EnvelopeRuleInput,
  zBase: number,
  zTop: number,
  baseExtraM: number,
  targetArea: number,
): ExtraSetbackResult | null {
  if (targetArea <= AREA_EPSILON) return null;
  const atBase = envelopeLargest(input, zBase, zTop, baseExtraM);
  if (!atBase) return null;
  const baseArea = polygonArea(atBase);
  if (baseArea <= targetArea) {
    return { polygon: atBase, extraSetbackM: baseExtraM };
  }

  const bound = halfMinBBoxDimension(normalizeRing(input.parcelLocal));
  const scanSteps = 20;
  let lastInfeasibleD = baseExtraM;
  let bracketLo = baseExtraM;
  let bracketHi: number | null = null;

  for (let step = 1; step <= scanSteps; step++) {
    const d = baseExtraM + (bound * step) / scanSteps;
    const candidate = envelopeLargest(input, zBase, zTop, d);
    if (!candidate) continue;
    const area = polygonArea(candidate);
    if (area <= targetArea) {
      bracketLo = lastInfeasibleD;
      bracketHi = d;
      break;
    }
    lastInfeasibleD = d;
  }

  if (bracketHi === null) return null;

  let best: ExtraSetbackResult | null = null;
  let bestArea = -Infinity;
  const refineSteps = 12;
  for (let step = 0; step <= refineSteps; step++) {
    const d = bracketLo + ((bracketHi - bracketLo) * step) / refineSteps;
    const candidate = envelopeLargest(input, zBase, zTop, d);
    if (!candidate) continue;
    const area = polygonArea(candidate);
    if (area <= targetArea && area > bestArea) {
      best = { polygon: candidate, extraSetbackM: d };
      bestArea = area;
    }
  }
  return best;
}

function largest(polygons: Polygon2D[]): Polygon2D | null {
  let best: Polygon2D | null = null;
  let bestArea = -Infinity;
  for (const polygon of polygons) {
    const area = polygonArea(polygon);
    if (area > bestArea) {
      best = polygon;
      bestArea = area;
    }
  }
  return best;
}

function emptyLedger(
  plotAreaSqm: number,
  spec: ConceptSpec,
): TypedAreaLedger {
  return {
    plotAreaSqm,
    plotAreaSqWah: plotAreaSqm / 4,
    statutoryMaxFarAreaSqm: spec.maxFarAreaSqm,
    modeledFarAreaSqm: 0,
    constructedGrossAreaSqm: 0,
    estimatedSellableAreaSqm: 0,
    sellableEfficiencyRatio: spec.sellableEfficiencyRatio,
    footprintAreaSqm: 0,
    groundCoveragePct: 0,
    groundOpenSpaceSqm: plotAreaSqm,
    groundOpenSpaceRatioPct: plotAreaSqm > 0 ? 100 : 0,
    osrAgainstFarPct: null,
  };
}

/**
 * Generate one concept massing. Every floor plate is strictly contained in the
 * allowable envelope, and `ledger.modeledFarAreaSqm` is the exact sum of the
 * floor plate areas.
 */
export function generateConceptDesign(spec: ConceptSpec): ConceptDesign {
  const envelope = computeAllowableEnvelope(spec.envelopeInput);
  const plotAreaSqm = polygonArea({ outer: normalizeRing(spec.envelopeInput.parcelLocal) });
  const minViablePlateSqm = spec.minViablePlateSqm ?? DEFAULT_MIN_VIABLE_PLATE_SQM;
  const podiumFloors = spec.podiumFloors ?? 0;
  const towerExtraInsetM = spec.towerExtraInsetM ?? 0;

  const unviable = (reason: string): ConceptDesign => ({
    id: spec.id,
    name: spec.name,
    strategyTag: spec.strategyTag,
    summary: spec.summary,
    floors: [],
    totalHeightM: 0,
    floorCount: 0,
    ledger: emptyLedger(plotAreaSqm, spec),
    viable: false,
    unviableReason: reason,
  });

  if (envelope.collapsed && envelope.slices.length === 0) {
    return unviable(
      envelope.diagnostics[0] ?? 'allowable envelope collapsed before the first floor',
    );
  }
  if (spec.floorToFloorM <= 0) {
    return unviable('floorToFloorM must be positive');
  }

  const groundEnvelope = getEnvelopePolygonsForInterval(
    spec.envelopeInput,
    0,
    spec.floorToFloorM,
  );
  const groundLargest = largest(groundEnvelope);
  if (!groundLargest) {
    return unviable('no ground floor plate fits inside the allowable envelope');
  }

  const requiredOpenSpaceSqm = plotAreaSqm * (spec.minOpenSpaceRatioOfPlot ?? 0);
  let groundAreaMax = plotAreaSqm - requiredOpenSpaceSqm;
  if (spec.minOsrOfFar !== undefined && spec.minOsrOfFar > 0) {
    // A ground plate `a` leaves `plot - a` open, and OSR needs
    // `plot - a >= a * minOsr`  =>  `a <= plot / (1 + minOsr)`.
    groundAreaMax = Math.min(groundAreaMax, plotAreaSqm / (1 + spec.minOsrOfFar));
  }
  groundAreaMax = Math.max(0, groundAreaMax);

  let groundInsetM = 0;
  if (polygonArea(groundLargest) > groundAreaMax + AREA_EPSILON) {
    const fitted = searchExtraSetback(
      spec.envelopeInput,
      0,
      spec.floorToFloorM,
      0,
      groundAreaMax,
    );
    if (!fitted) {
      return unviable('cannot leave the required ground open space on this parcel');
    }
    groundInsetM = fitted.extraSetbackM;
  }

  const floors: FloorPlate[] = [];
  let modeledFarAreaSqm = 0;
  let groundOpenSpaceSqm = plotAreaSqm;
  let osrFarCap = Infinity;

  for (let floorIndex = 0; ; floorIndex++) {
    const zBase = floorIndex * spec.floorToFloorM;
    const zTop = zBase + spec.floorToFloorM;
    if (zTop > spec.envelopeInput.maxHeightM + AREA_EPSILON) break;

    const towerInsetM =
      towerExtraInsetM > 0 && floorIndex >= podiumFloors ? towerExtraInsetM : 0;
    let baseExtraM = groundInsetM + towerInsetM;
    let polygon = envelopeLargest(spec.envelopeInput, zBase, zTop, baseExtraM);
    if (!polygon && towerInsetM > 0) {
      baseExtraM = groundInsetM;
      polygon = envelopeLargest(spec.envelopeInput, zBase, zTop, baseExtraM);
    }
    if (!polygon) break;

    let areaSqm = polygonArea(polygon);
    if (areaSqm < minViablePlateSqm) break;

    const statutoryCap = spec.maxFarAreaSqm ?? Infinity;
    const effectiveCap = Math.min(statutoryCap, osrFarCap);
    const remaining = effectiveCap - modeledFarAreaSqm;
    if (remaining < minViablePlateSqm) break;

    if (areaSqm > remaining + AREA_EPSILON) {
      const fitted = searchExtraSetback(
        spec.envelopeInput,
        zBase,
        zTop,
        baseExtraM,
        remaining,
      );
      if (!fitted) break;
      polygon = fitted.polygon;
      areaSqm = polygonArea(polygon);
      if (areaSqm < minViablePlateSqm) break;
    }

    const kind: FloorPlate['kind'] =
      spec.kind === 'lowrise'
        ? 'lowrise'
        : floorIndex < podiumFloors
          ? 'podium'
          : 'tower';

    floors.push({
      floorIndex,
      zBase,
      zTop,
      floorHeight: spec.floorToFloorM,
      polygon,
      areaSqm,
      kind,
    });
    modeledFarAreaSqm += areaSqm;

    if (floorIndex === 0) {
      groundOpenSpaceSqm = Math.max(0, plotAreaSqm - areaSqm);
      if (spec.minOsrOfFar !== undefined && spec.minOsrOfFar > 0) {
        osrFarCap = groundOpenSpaceSqm / spec.minOsrOfFar;
      }
    }
  }

  if (floors.length === 0) {
    return unviable('no floor plate satisfies the envelope, FAR and OSR caps');
  }

  const footprintAreaSqm = floors[0]!.areaSqm;
  const modeledFarFromFloors = floors.reduce((sum, floor) => sum + floor.areaSqm, 0);
  groundOpenSpaceSqm = Math.max(0, plotAreaSqm - footprintAreaSqm);
  const ledger: TypedAreaLedger = {
    plotAreaSqm,
    plotAreaSqWah: plotAreaSqm / 4,
    statutoryMaxFarAreaSqm: spec.maxFarAreaSqm,
    modeledFarAreaSqm: modeledFarFromFloors,
    constructedGrossAreaSqm: modeledFarFromFloors,
    estimatedSellableAreaSqm: modeledFarFromFloors * spec.sellableEfficiencyRatio,
    sellableEfficiencyRatio: spec.sellableEfficiencyRatio,
    footprintAreaSqm,
    groundCoveragePct: plotAreaSqm > 0 ? (footprintAreaSqm / plotAreaSqm) * 100 : 0,
    groundOpenSpaceSqm,
    groundOpenSpaceRatioPct:
      plotAreaSqm > 0 ? (groundOpenSpaceSqm / plotAreaSqm) * 100 : 0,
    osrAgainstFarPct:
      modeledFarFromFloors > 0 ? (groundOpenSpaceSqm / modeledFarFromFloors) * 100 : null,
  };

  return {
    id: spec.id,
    name: spec.name,
    strategyTag: spec.strategyTag,
    summary: spec.summary,
    floors,
    totalHeightM: floors[floors.length - 1]!.zTop,
    floorCount: floors.length,
    ledger,
    viable: true,
  };
}
