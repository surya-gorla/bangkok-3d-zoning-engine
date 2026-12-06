/**
 * Atomic feasibility compiler.
 *
 * Pure, deterministic and UI-free: site geometry in, one immutable
 * `FeasibilitySnapshot` out, stamped with a deterministic `evalId`.
 */

import {
  detectSelfIntersection,
  normalizeRingWithFrontage,
  perimeter,
  polygonArea,
} from './geometry';
import { createLocalProjection } from './projection';
import type {
  GeometryDiagnostic,
  LngLat,
  Point2D,
  Ring2D,
  Verdict,
} from './types';
import {
  computeAllowableEnvelope,
  type EnvelopeRuleInput,
  type EnvelopeSlice,
} from './envelope';
import {
  generateConceptDesign,
  type ConceptDesign,
  type ConceptSpec,
  type TypedAreaLedger,
} from './concepts';
import {
  BUILDING_TYPE_PARAMS,
  computeRoadSetbackMr55,
  computeSlopedSetbackMr55,
  evaluateConceptRules,
  overallVerdict,
} from './rules';
import type {
  RuleEvaluation,
  RuleOverrides,
  SiteLegalInputs,
  SiteMetrics,
} from './rules';

const EPS = 1e-9;
/** Play A envelope height scan cap (m); FAR normally binds far earlier. */
const MAX_TOWER_HEIGHT_M = 80;
/** Play B must stay strictly below both MR 33 triggers. */
const LOW_RISE_HEIGHT_M = 22.9;
const LOW_RISE_AREA_CAP_SQM = 9999;
/** Open-space floor used by every concept play. */
const MIN_OPEN_SPACE_RATIO_OF_PLOT = 0.3;
const MIN_OSR_OF_FAR = 0.045;

export const ACTIVE_PLAN_LABEL =
  'Bangkok Comprehensive Plan B.E. 2556 (Active — 4th Revision Draft Excluded)';

export type PlayId = 'A' | 'B' | 'C';

export interface PlayEnvelope {
  playId: PlayId;
  name: string;
  maxHeightM: number;
  maxFarAreaSqm: number;
  floorToFloorM: number;
  floors: number;
  groundPlateAreaSqm: number;
  modeledFarAreaSqm: number;
  /** Independent 3D allowable-envelope slices for this play. */
  slices: EnvelopeSlice[];
  setbacks: {
    frontM: number;
    sideRearM: number;
    roadSetbackM: number;
    slopedAtTopM: number;
  };
}

export interface ConceptEvaluation {
  concept: ConceptDesign;
  rules: RuleEvaluation[];
  /** Honest legal-evidence verdict under the real (possibly unverified) inputs. */
  overallVerdict: Verdict;
  /** Concrete geometry verdict treating stated assumptions as facts. */
  scenarioVerdict: Verdict;
  bindingRules: string[];
  /** Statutory zone base FAR ratio (7.0:1 in ย.9), never the achieved ratio. */
  statutoryBaseFarRatio: number;
  /** Statutory zone FAR area = plot area x base ratio (NOT a strategy cap). */
  statutoryZoneFarAreaSqm: number;
  /** Achieved FAR = modeled FAR area / plot area. */
  achievedFarRatio: number;
  /** Cap actually enforced by this play's strategy (e.g. 9,999 m² for Play B). */
  strategyCapFarAreaSqm: number | null;
}

export interface FeasibilitySnapshot {
  evalId: string;
  origin: LngLat;
  parcelLocal: Ring2D;
  parcelWgs84: LngLat[];
  frontageLengthM: number;
  plotAreaSqm: number;
  plotAreaSqWah: number;
  perimeterM: number;
  geometryDiagnostic: GeometryDiagnostic;
  envelopes: {
    playA: PlayEnvelope;
    playB: PlayEnvelope;
    playC: PlayEnvelope;
  };
  concepts: {
    playA: ConceptEvaluation;
    playB: ConceptEvaluation;
    playC: ConceptEvaluation;
  };
  /** Plays whose concrete scenario fits: viable, at least one floor, not VIOLATED. */
  fittingScenarioPlayIds: PlayId[];
  activePlanLabel: string;
}

function polygonCentroid(ring: Ring2D): Point2D {
  const n = ring.length;
  if (n === 0) return [0, 0];
  let crossSum = 0;
  let cx = 0;
  let cy = 0;
  for (let i = 0; i < n; i++) {
    const a = ring[i]!;
    const b = ring[(i + 1) % n]!;
    const cross = a[0] * b[1] - b[0] * a[1];
    crossSum += cross;
    cx += (a[0] + b[0]) * cross;
    cy += (a[1] + b[1]) * cross;
  }
  if (Math.abs(crossSum) <= EPS) {
    const avg = ring.reduce<Point2D>((acc, p) => [acc[0] + p[0] / n, acc[1] + p[1] / n], [0, 0]);
    return avg;
  }
  return [cx / (3 * crossSum), cy / (3 * crossSum)];
}

function envelopeInputFor(
  parcelLocal: Ring2D,
  frontageEdgeIndices: number[],
  frontSetbackM: number,
  sideRearSetbackM: number,
  maxHeightM: number,
  roadWidthM: number,
): EnvelopeRuleInput {
  return {
    parcelLocal,
    frontageEdgeIndices,
    frontSetbackM,
    sideRearSetbackM,
    maxHeightM,
    slopedPlane: {
      frontageEdgeIndices,
      roadWidthM,
      slopeRatio: 2,
    },
  };
}

function emptyLedger(
  plotAreaSqm: number,
  statutoryMaxFarAreaSqm: number | null,
  sellableEfficiencyRatio: number,
): TypedAreaLedger {
  return {
    plotAreaSqm,
    plotAreaSqWah: plotAreaSqm / 4,
    statutoryMaxFarAreaSqm,
    modeledFarAreaSqm: 0,
    constructedGrossAreaSqm: 0,
    estimatedSellableAreaSqm: 0,
    sellableEfficiencyRatio,
    footprintAreaSqm: 0,
    groundOpenSpaceSqm: plotAreaSqm,
    groundOpenSpaceRatioPct: plotAreaSqm > 0 ? 100 : 0,
    osrAgainstFarPct: null,
  };
}

function emptyConcept(
  id: string,
  name: string,
  strategyTag: string,
  summary: string,
  plotAreaSqm: number,
  statutoryMaxFarAreaSqm: number | null,
  sellableEfficiencyRatio: number,
  reason: string,
): ConceptDesign {
  return {
    id,
    name,
    strategyTag,
    summary,
    floors: [],
    totalHeightM: 0,
    floorCount: 0,
    ledger: emptyLedger(plotAreaSqm, statutoryMaxFarAreaSqm, sellableEfficiencyRatio),
    viable: false,
    unviableReason: reason,
  };
}

function metricsForConcept(
  concept: ConceptDesign,
  plotAreaSqm: number,
  perimeterM: number,
  frontageLengthM: number,
  maxSingleFrontageM: number,
  hasFrontage: boolean,
  frontBaseM: number,
  sideRearM: number,
  roadWidthM: number,
  _playId: PlayId,
  inputs: SiteLegalInputs,
): SiteMetrics {
  const floorAreas = concept.floors.map((floor) => floor.areaSqm);
  const largestFloorAreaSqm = floorAreas.length > 0 ? Math.max(...floorAreas) : 0;
  const groundPlatePerimeter =
    concept.floors[0] !== undefined ? perimeter(concept.floors[0].polygon.outer) : 0;
  // MR 33 cl.3 6 m perimeter fire-truck road applies ONLY to high-rise (>= 23 m)
  // or extra-large (>= 10,000 m²) buildings — never to < 23 m / < 10,000 m² low-rise plays.
  const isMr33Building =
    concept.totalHeightM >= 23 || concept.ledger.modeledFarAreaSqm >= 10_000;
  // Square-corner offset estimate: P*r + 4*r² (exact for a rectangle).
  const fireRingAreaSqm =
    isMr33Building && groundPlatePerimeter > 0 ? 6 * groundPlatePerimeter + 4 * 36 : 0;
  const qualifyingOpenSpaceSqm = concept.ledger.groundOpenSpaceSqm;
  const permeableOpenSpaceSqm = inputs.permeableFireSurface
    ? qualifyingOpenSpaceSqm
    : Math.max(0, qualifyingOpenSpaceSqm - fireRingAreaSqm);
  const totalHeightM = concept.totalHeightM;
  const frontSetbackAtTopM = Math.max(
    frontBaseM,
    computeSlopedSetbackMr55(totalHeightM, roadWidthM),
  );

  // BMA Ord. cl.52(6): qualifying front clear run (>= 1/6 exterior perimeter)
  // may include connected side open space; approximate as contiguous frontage
  // plus connected side setback clearance when front & side setbacks are present.
  const bmaConnectedRunM =
    hasFrontage && frontBaseM > 0
      ? Math.max(frontageLengthM, maxSingleFrontageM + (sideRearM > 0 ? groundPlatePerimeter / 6 : 0))
      : 0;

  const metrics: SiteMetrics = {
    plotAreaSqm,
    perimeterM,
    frontageLengthM,
    maxSingleFrontageM,
    hasFrontage,
    buildingHeightM: totalHeightM,
    floorCount: concept.floorCount,
    totalFloorAreaSqm: concept.ledger.modeledFarAreaSqm,
    mr33StatutoryAreaSqm: concept.ledger.modeledFarAreaSqm,
    largestFloorAreaSqm,
    footprintAreaSqm: concept.ledger.footprintAreaSqm,
    qualifyingOpenSpaceSqm,
    permeableOpenSpaceSqm,
    fireRingAreaSqm,
    frontSetbackM: frontBaseM,
    frontSetbackAtTopM,
    sideRearSetbackM: sideRearM,
    groundFloorPerimeterM: groundPlatePerimeter,
    continuousFrontRunM: bmaConnectedRunM,
    internalAccessRoadWidthM: inputs.fireCorridorWidthM ?? inputs.roadWidthM,
  };
  return metrics;
}

function scenarioInputsFor(inputs: SiteLegalInputs): SiteLegalInputs {
  return {
    ...inputs,
    roadWidthVerified: true,
    cadastralVerified: true,
    roadContinuityVerified: inputs.roadContinuityVerified ?? true,
    fireCorridorWidthM: inputs.fireCorridorWidthM ?? 12,
    scenarioMode: true,
  };
}

function evaluatePlay(
  playId: PlayId,
  concept: ConceptDesign,
  plotAreaSqm: number,
  perimeterM: number,
  frontageLengthM: number,
  maxSingleFrontageM: number,
  hasFrontage: boolean,
  frontBaseM: number,
  sideRearM: number,
  roadWidthM: number,
  inputs: SiteLegalInputs,
  overrides?: RuleOverrides,
): ConceptEvaluation {
  const metrics = metricsForConcept(
    concept,
    plotAreaSqm,
    perimeterM,
    frontageLengthM,
    maxSingleFrontageM,
    hasFrontage,
    frontBaseM,
    sideRearM,
    roadWidthM,
    playId,
    inputs,
  );
  const rules = evaluateConceptRules(concept, metrics, inputs, overrides);
  const scenarioRules = evaluateConceptRules(
    concept,
    metrics,
    scenarioInputsFor(inputs),
    overrides,
  );
  const bindingRules = [
    ...new Set(
      rules
        .filter((r) => r.bindingStatus === 'BINDING' || r.verdict === 'VIOLATED')
        .map((r) => r.id),
    ),
  ];
  const scenarioVerdictRaw = overallVerdict(scenarioRules);
  // A plot with no frontage can never be declared as fitting: never SATISFIED.
  const scenarioVerdict: Verdict = !hasFrontage
    ? scenarioVerdictRaw === 'VIOLATED'
      ? 'VIOLATED'
      : 'INDETERMINATE'
    : scenarioVerdictRaw;
  const modeledFarAreaSqm = concept.ledger.modeledFarAreaSqm;
  return {
    concept,
    rules,
    overallVerdict: overallVerdict(rules),
    scenarioVerdict,
    bindingRules,
    statutoryBaseFarRatio: 7.0,
    statutoryZoneFarAreaSqm: plotAreaSqm * 7,
    achievedFarRatio: plotAreaSqm > 0 ? modeledFarAreaSqm / plotAreaSqm : 0,
    strategyCapFarAreaSqm: concept.ledger.statutoryMaxFarAreaSqm,
  };
}

function hashString(value: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < value.length; i++) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

function deterministicPayload(
  inputs: SiteLegalInputs,
  evalCounter: number,
  overrides?: RuleOverrides,
): string {
  return JSON.stringify([
    // Full precision: two distinct parcels must never collide at one counter.
    inputs.parcelWgs84.map((p) => [p[0], p[1]]),
    inputs.frontageEdgeIndices,
    inputs.roadName,
    inputs.roadWidthM,
    inputs.roadWidthVerified,
    inputs.roadContinuityVerified,
    inputs.roadContinuityTierM ?? null,
    inputs.fireCorridorWidthM,
    inputs.cadastralVerified,
    inputs.permeableFireSurface,
    inputs.applyFullFrontStrip12m,
    inputs.buildingType,
    inputs.zoneCode,
    evalCounter,
    overrides ?? null,
  ]);
}

function playEnvelope(
  playId: PlayId,
  name: string,
  maxHeightM: number,
  maxFarAreaSqm: number,
  floorToFloorM: number,
  concept: ConceptDesign,
  slices: EnvelopeSlice[],
  setbacks: PlayEnvelope['setbacks'],
): PlayEnvelope {
  return {
    playId,
    name,
    maxHeightM,
    maxFarAreaSqm,
    floorToFloorM,
    floors: concept.floorCount,
    groundPlateAreaSqm: concept.floors[0]?.areaSqm ?? 0,
    modeledFarAreaSqm: concept.ledger.modeledFarAreaSqm,
    slices,
    setbacks,
  };
}

/**
 * Compile one parcel scenario into an immutable feasibility snapshot with
 * three concept plays (A: max-yield tower, B: < 23 m low-rise, C: boutique
 * five-storey courtyard).
 */
export function compileFeasibility(
  inputs: SiteLegalInputs,
  evalCounter: number,
  overrides?: RuleOverrides,
): FeasibilitySnapshot {
  const rawRing = inputs.parcelWgs84;
  const meanOrigin: LngLat =
    rawRing.length > 0
      ? [
          rawRing.reduce((sum, p) => sum + p[0], 0) / rawRing.length,
          rawRing.reduce((sum, p) => sum + p[1], 0) / rawRing.length,
        ]
      : [0, 0];
  const projection = createLocalProjection(meanOrigin);
  const local0 = projection.ringToLocalMeters(rawRing);
  const normalised = normalizeRingWithFrontage(local0, inputs.frontageEdgeIndices);
  const centroid = polygonCentroid(normalised.ring);
  const origin = projection.toLngLat(centroid);
  const parcelLocal = normalised.ring.map<Point2D>((p) => [
    p[0] - centroid[0],
    p[1] - centroid[1],
  ]);
  const frontageEdgeIndices = normalised.frontageEdgeIndices;
  const hasFrontage = frontageEdgeIndices.length > 0;

  const plotAreaSqm = Math.max(0, polygonArea({ outer: parcelLocal }));
  const perimeterM = perimeter(parcelLocal);
  const frontageLengthM = normalised.totalFrontageM;
  const maxSingleFrontageM = normalised.maxSingleFrontageM;
  const selfIntersecting = detectSelfIntersection(parcelLocal);
  const collapsed = parcelLocal.length < 3 || plotAreaSqm <= 0;

  const warnings: string[] = [];
  if (!inputs.cadastralVerified) {
    warnings.push('Cadastral area unverified: outline is a proxy, not a title deed.');
  }
  if (!inputs.roadWidthVerified) {
    warnings.push(
      `Road right-of-way width unverified: ${inputs.roadWidthM.toFixed(2)} m is an assumption.`,
    );
  }
  if (inputs.roadContinuityVerified === null) {
    warnings.push('Road continuity to a qualifying receiving road is unknown.');
  } else if (inputs.roadContinuityVerified === false) {
    warnings.push('Road continuity is proven discontinuous.');
  }
  if (inputs.fireCorridorWidthM === null) {
    warnings.push('Fire-access land corridor width is unknown.');
  } else if (inputs.fireCorridorWidthM < 12) {
    warnings.push('Fire-access land corridor is below 12 m.');
  }
  if (selfIntersecting) {
    warnings.push(
      'Parcel ring is self-intersecting (bowtie): all concept plays hard-stopped at zero floors.',
    );
  }
  if (collapsed) warnings.push('Parcel ring is collapsed or empty.');

  const geometryDiagnostic: GeometryDiagnostic = {
    valid: !selfIntersecting && !collapsed,
    selfIntersecting,
    collapsed,
    warnings,
    areaSqm: plotAreaSqm,
  };

  const typeParams = BUILDING_TYPE_PARAMS[inputs.buildingType];
  const efficiency = typeParams.sellableEfficiencyRatio;
  const hardStopReason = selfIntersecting
    ? 'parcel ring is self-intersecting: floor stacking is hard-stopped'
    : 'parcel ring is collapsed or empty';

  // --- Play A: max-yield high-rise tower --------------------------------
  const farCapA = plotAreaSqm * 7;
  const frontA = Math.max(6, inputs.applyFullFrontStrip12m ? 12 : 0);
  const sideRearA = 6;
  const envA = envelopeInputFor(
    parcelLocal,
    frontageEdgeIndices,
    frontA,
    sideRearA,
    MAX_TOWER_HEIGHT_M,
    inputs.roadWidthM,
  );
  const specA: ConceptSpec = {
    id: 'play-a-tower',
    name: 'Tower (MR 33)',
    strategyTag: 'max-yield-tower',
    summary:
      'High-rise (>= 23 m) tower under MR 33 + BMA Ordinance, stacked to the FAR cap.',
    envelopeInput: envA,
    maxFarAreaSqm: farCapA,
    minOpenSpaceRatioOfPlot: MIN_OPEN_SPACE_RATIO_OF_PLOT,
    minOsrOfFar: MIN_OSR_OF_FAR,
    floorToFloorM: typeParams.towerFloorToFloorM,
    podiumFloors: 0,
    sellableEfficiencyRatio: efficiency,
    kind: 'tower',
  };
  const conceptA = selfIntersecting || collapsed
    ? emptyConcept(
        specA.id,
        specA.name,
        specA.strategyTag,
        specA.summary,
        plotAreaSqm,
        farCapA,
        efficiency,
        hardStopReason,
      )
    : generateConceptDesign(specA);
  const slicesA = selfIntersecting || collapsed ? [] : computeAllowableEnvelope(envA).slices;
  const evaluationA = evaluatePlay(
    'A',
    conceptA,
    plotAreaSqm,
    perimeterM,
    frontageLengthM,
    maxSingleFrontageM,
    hasFrontage,
    frontA,
    sideRearA,
    inputs.roadWidthM,
    inputs,
    overrides,
  );
  const envelopeA = playEnvelope(
    'A',
    'Tower (MR 33)',
    MAX_TOWER_HEIGHT_M,
    farCapA,
    typeParams.towerFloorToFloorM,
    conceptA,
    slicesA,
    {
      frontM: frontA,
      sideRearM: sideRearA,
      roadSetbackM: computeRoadSetbackMr55(
        inputs.roadWidthM,
        conceptA.totalHeightM,
        conceptA.floorCount,
      ),
      slopedAtTopM: computeSlopedSetbackMr55(conceptA.totalHeightM, inputs.roadWidthM),
    },
  );

  // --- Play B: < 23 m low-rise fast exit --------------------------------
  const floorToFloorB = typeParams.lowRiseFloorToFloorM;
  const estimatedFloorsB = Math.max(1, Math.floor(LOW_RISE_HEIGHT_M / floorToFloorB));
  const mr55RoadB = computeRoadSetbackMr55(
    inputs.roadWidthM,
    LOW_RISE_HEIGHT_M,
    estimatedFloorsB,
  );
  const bmaFrontB =
    estimatedFloorsB > 3 && inputs.applyFullFrontStrip12m
      ? 12
      : estimatedFloorsB > 2
        ? 6
        : 0;
  const frontB = Math.max(mr55RoadB, bmaFrontB);
  const sideRearB = 3;
  const farCapB = Math.min(plotAreaSqm * 7, LOW_RISE_AREA_CAP_SQM);
  const envB = envelopeInputFor(
    parcelLocal,
    frontageEdgeIndices,
    frontB,
    sideRearB,
    LOW_RISE_HEIGHT_M,
    inputs.roadWidthM,
  );
  const specB: ConceptSpec = {
    id: 'play-b-lowrise',
    name: '< 23 m Low-Rise',
    strategyTag: 'low-rise-fast-exit',
    summary:
      'Strictly < 23.00 m and < 10,000 m² so MR 33 is not applicable; MR 55 + BMA Ordinance govern.',
    envelopeInput: envB,
    maxFarAreaSqm: farCapB,
    minOpenSpaceRatioOfPlot: MIN_OPEN_SPACE_RATIO_OF_PLOT,
    minOsrOfFar: MIN_OSR_OF_FAR,
    floorToFloorM: floorToFloorB,
    podiumFloors: 0,
    sellableEfficiencyRatio: efficiency,
    kind: 'lowrise',
  };
  const conceptB = selfIntersecting || collapsed
    ? emptyConcept(
        specB.id,
        specB.name,
        specB.strategyTag,
        specB.summary,
        plotAreaSqm,
        farCapB,
        efficiency,
        hardStopReason,
      )
    : generateConceptDesign(specB);
  const slicesB = selfIntersecting || collapsed ? [] : computeAllowableEnvelope(envB).slices;
  const evaluationB = evaluatePlay(
    'B',
    conceptB,
    plotAreaSqm,
    perimeterM,
    frontageLengthM,
    maxSingleFrontageM,
    hasFrontage,
    frontB,
    sideRearB,
    inputs.roadWidthM,
    inputs,
    overrides,
  );
  const envelopeB = playEnvelope(
    'B',
    '< 23 m Low-Rise',
    LOW_RISE_HEIGHT_M,
    farCapB,
    floorToFloorB,
    conceptB,
    slicesB,
    {
      frontM: frontB,
      sideRearM: sideRearB,
      roadSetbackM: mr55RoadB,
      slopedAtTopM: computeSlopedSetbackMr55(conceptB.totalHeightM, inputs.roadWidthM),
    },
  );

  // --- Play C: < 23 m boutique five-storey courtyard --------------------
  const maxHeightC = Math.min(5 * typeParams.lowRiseFloorToFloorM + 0.05, 15.5);
  const floorToFloorC = typeParams.lowRiseFloorToFloorM;
  const farCapC = Math.min(plotAreaSqm * 7, LOW_RISE_AREA_CAP_SQM);
  const mr55RoadC = computeRoadSetbackMr55(inputs.roadWidthM, maxHeightC, 5);
  const bmaFrontC = inputs.applyFullFrontStrip12m ? 12 : 6;
  const frontC = Math.max(mr55RoadC, bmaFrontC);
  const sideRearC = 3;
  const towerExtraInsetC = 2.5;
  const envC = envelopeInputFor(
    parcelLocal,
    frontageEdgeIndices,
    frontC,
    sideRearC,
    maxHeightC,
    inputs.roadWidthM,
  );
  const specC: ConceptSpec = {
    id: 'play-c-courtyard',
    name: '5-Storey Boutique',
    strategyTag: 'boutique-lowrise',
    summary:
      'Five-storey boutique low-rise with a deeper uniform setback inset and generous open space.',
    envelopeInput: envC,
    maxFarAreaSqm: farCapC,
    minOpenSpaceRatioOfPlot: MIN_OPEN_SPACE_RATIO_OF_PLOT,
    minOsrOfFar: MIN_OSR_OF_FAR,
    floorToFloorM: floorToFloorC,
    podiumFloors: 0,
    towerExtraInsetM: towerExtraInsetC,
    sellableEfficiencyRatio: efficiency,
    kind: 'tower',
  };
  const conceptC = selfIntersecting || collapsed
    ? emptyConcept(
        specC.id,
        specC.name,
        specC.strategyTag,
        specC.summary,
        plotAreaSqm,
        farCapC,
        efficiency,
        hardStopReason,
      )
    : generateConceptDesign(specC);
  const slicesC = selfIntersecting || collapsed ? [] : computeAllowableEnvelope(envC).slices;
  const evaluationC = evaluatePlay(
    'C',
    conceptC,
    plotAreaSqm,
    perimeterM,
    frontageLengthM,
    maxSingleFrontageM,
    hasFrontage,
    frontC,
    sideRearC,
    inputs.roadWidthM,
    inputs,
    overrides,
  );
  const envelopeC = playEnvelope(
    'C',
    '5-Storey Boutique',
    maxHeightC,
    farCapC,
    floorToFloorC,
    conceptC,
    slicesC,
    {
      frontM: frontC,
      sideRearM: sideRearC,
      roadSetbackM: mr55RoadC,
      slopedAtTopM: computeSlopedSetbackMr55(conceptC.totalHeightM, inputs.roadWidthM),
    },
  );

  const evaluations: Record<PlayId, ConceptEvaluation> = {
    A: evaluationA,
    B: evaluationB,
    C: evaluationC,
  };
  const fittingScenarioPlayIds = (['A', 'B', 'C'] as const).filter((id) => {
    const evaluation = evaluations[id];
    return (
      evaluation.concept.viable &&
      evaluation.concept.floorCount > 0 &&
      evaluation.scenarioVerdict === 'SATISFIED'
    );
  });

  const hash = hashString(deterministicPayload(inputs, evalCounter, overrides));

  return {
    evalId: `eval-${evalCounter}-${hash}`,
    origin,
    parcelLocal,
    parcelWgs84: rawRing.map<LngLat>((p) => [p[0], p[1]]),
    frontageLengthM,
    plotAreaSqm,
    plotAreaSqWah: plotAreaSqm / 4,
    perimeterM,
    geometryDiagnostic,
    envelopes: { playA: envelopeA, playB: envelopeB, playC: envelopeC },
    concepts: { playA: evaluationA, playB: evaluationB, playC: evaluationC },
    fittingScenarioPlayIds,
    activePlanLabel: ACTIVE_PLAN_LABEL,
  };
}
