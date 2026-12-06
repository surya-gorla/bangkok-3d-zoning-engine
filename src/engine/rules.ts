/**
 * Bangkok `ย.9` legal rules evaluator.
 *
 * Pure, deterministic and UI-free. Every comparator below is transcribed from
 * `docs/FIRST_CHECKS.md` §2, which is locked against primary Thai sources.
 * Four-state verdicts are deliberate: an assumption never upgrades evidence.
 */

import type { BindingStatus, LngLat, Verdict } from './types';
import type { ConceptDesign } from './concepts';

/** Residential building product type. */
export type BuildingType = 'condo' | 'apartment';

/** Product parameters (floor-to-floor and estimated sellable efficiency). */
export const BUILDING_TYPE_PARAMS: Record<
  BuildingType,
  {
    label: string;
    thaiLabel: string;
    towerFloorToFloorM: number;
    lowRiseFloorToFloorM: number;
    sellableEfficiencyRatio: number;
  }
> = {
  condo: {
    label: 'Condominium (collective residential)',
    thaiLabel: 'อาคารอยู่อาศัยรวม',
    towerFloorToFloorM: 3.2,
    lowRiseFloorToFloorM: 3.0,
    sellableEfficiencyRatio: 0.7,
  },
  apartment: {
    label: 'Serviced / rental apartment',
    thaiLabel: 'อาคารอยู่อาศัยรวม (ให้เช่า)',
    towerFloorToFloorM: 3.0,
    lowRiseFloorToFloorM: 2.9,
    sellableEfficiencyRatio: 0.74,
  },
};

/** Legal/site inputs for one parcel evaluation. */
export interface SiteLegalInputs {
  /** Parcel ring in WGS84 `[lng, lat]` degrees. */
  parcelWgs84: LngLat[];
  /** Edge indices (on the input ring) that front the access road. */
  frontageEdgeIndices: number[];
  roadName: string;
  /** Interactive/assumed or verified road right-of-way width (m). */
  roadWidthM: number;
  /** False → the legal right-of-way width is INDETERMINATE. */
  roadWidthVerified: boolean;
  /** true = continuity verified; false = proven discontinuity; null = unknown. */
  roadContinuityVerified: boolean | null;
  /** Proven continuous right-of-way width to the receiving road (m), when measured. */
  roadContinuityTierM?: number | null;
  /** Clear land corridor to the building for fire access (m); null = unknown. */
  fireCorridorWidthM: number | null;
  cadastralVerified: boolean;
  /** Whether fire-road/hardstand surface is permeable grass-paver. */
  permeableFireSurface: boolean;
  /** Apply the BMA cl.52(6) full 12 m front strip for > 3 storey buildings. */
  applyFullFrontStrip12m: boolean;
  buildingType: BuildingType;
  zoneCode: 'ย.9';
  /** False → the parcel zone is assumed, not verified against BMA GIS. Defaults to true. */
  zoneVerified?: boolean;
  /**
   * True only for the concrete geometry scenario pass, where stated assumptions
   * are treated as facts. It never upgrades the legal-evidence pass.
   */
  scenarioMode?: boolean;
}

/** One evaluated legal rule with full provenance and evidence state. */
export interface RuleEvaluation {
  id: string;
  name: string;
  instrument: string;
  clause: string;
  url: string;
  thaiExcerpt: string;
  englishGloss: string;
  comparatorText: string;
  verdict: Verdict;
  bindingStatus: BindingStatus;
  actualValueText: string;
  requiredValueText: string;
  explanation: string;
  evidenceStatus: 'VERIFIED' | 'PARTIAL' | 'ASSUMPTION' | 'INDETERMINATE';
}

/** Measured/derived values the rule evaluators compare against. */
export interface SiteMetrics {
  plotAreaSqm: number;
  perimeterM: number;
  frontageLengthM: number;
  /** Longest single abutting frontage side (m); MR 33 requires one side >= 12 m. */
  maxSingleFrontageM?: number;
  /** Whether the parcel has any declared road frontage edge. */
  hasFrontage?: boolean;
  buildingHeightM: number;
  floorCount: number;
  totalFloorAreaSqm: number;
  /** Statutory MR 33 floor area, kept distinct from the modeled FAR area. */
  mr33StatutoryAreaSqm?: number;
  largestFloorAreaSqm: number;
  footprintAreaSqm: number;
  qualifyingOpenSpaceSqm: number;
  /** Permeable planting area; when omitted it is derived from the fire ring. */
  permeableOpenSpaceSqm?: number;
  /** Area of the impermeable perimeter fire-truck ring (m²). */
  fireRingAreaSqm?: number;
  /** Clear front setback achieved at ground level (m). */
  frontSetbackM: number;
  /** Clear front setback achieved at the top occupied floor (m). */
  frontSetbackAtTopM: number;
  /** Clear side/rear setback achieved (m). */
  sideRearSetbackM: number;
  /** Unobstructed perimeter fire-truck road width (m). */
  perimeterFireRoadWidthM?: number;
  /** True only when the perimeter traffic surface's clear width is verified. */
  fireRoadVerified?: boolean;
  /** Ground-floor building perimeter (m), used by the BMA 1/6 front-run test. */
  groundFloorPerimeterM?: number;
  /** Continuous clear front open-space run (m). */
  continuousFrontRunM?: number;
  /** Clear internal access road / corridor width serving the front strip (m). */
  internalAccessRoadWidthM?: number;
  /** Fire/ambulance hardstand facts, when known. */
  fireHardstand?: {
    fireBay: boolean;
    ambulanceBay: boolean;
    clearHeightM: number;
    walkM: number;
  };
}

/** Boundary-test hook: mutate a legal constant to prove a test catches it. */
export interface RuleOverrides {
  highRiseThresholdM?: number;
  xlThresholdSqm?: number;
  farCap?: number;
  osrMin?: number;
  openSpaceMinRatio?: number;
  bmaFront6M?: number;
  bmaFront12M?: number;
  mr33SetbackM?: number;
  mr33PerimeterM?: number;
  mr33RoadTierSmallM?: number;
  mr33RoadTierLargeM?: number;
  mr33TierAreaSqm?: number;
  fireCorridorMinM?: number;
  frontageMinM?: number;
}

interface ResolvedOverrides {
  highRiseThresholdM: number;
  xlThresholdSqm: number;
  farCap: number;
  osrMin: number;
  openSpaceMinRatio: number;
  bmaFront6M: number;
  bmaFront12M: number;
  mr33SetbackM: number;
  mr33PerimeterM: number;
  mr33RoadTierSmallM: number;
  mr33RoadTierLargeM: number;
  mr33TierAreaSqm: number;
  fireCorridorMinM: number;
  frontageMinM: number;
}

const DEFAULT_OVERRIDES: ResolvedOverrides = {
  highRiseThresholdM: 23.0,
  xlThresholdSqm: 10_000,
  farCap: 7.0,
  osrMin: 0.045,
  openSpaceMinRatio: 0.3,
  bmaFront6M: 6,
  bmaFront12M: 12,
  mr33SetbackM: 6,
  mr33PerimeterM: 6,
  mr33RoadTierSmallM: 10,
  mr33RoadTierLargeM: 18,
  mr33TierAreaSqm: 30_000,
  fireCorridorMinM: 12,
  frontageMinM: 12,
};

function resolveOverrides(overrides?: RuleOverrides): ResolvedOverrides {
  return { ...DEFAULT_OVERRIDES, ...(overrides ?? {}) };
}

const EPS = 1e-9;

function fmt(value: number, unit = 'm', digits = 2): string {
  if (!Number.isFinite(value)) return `n/a ${unit}`.trim();
  return `${value.toFixed(digits)} ${unit}`.trim();
}

function pct(value: number): string {
  return `${(value * 100).toFixed(2)}%`;
}

/** Binding when a lower bound is exactly met (or failed). */
function lowerBoundBinding(actual: number, required: number, tolerance = 1e-6): BindingStatus {
  if (actual < required - EPS) return 'BINDING';
  return actual - required <= tolerance ? 'BINDING' : 'SLACK';
}

/** Binding when an upper bound is exactly met (or failed). */
function upperBoundBinding(actual: number, cap: number, tolerance: number): BindingStatus {
  if (actual > cap + EPS) return 'BINDING';
  return cap - actual <= tolerance ? 'BINDING' : 'SLACK';
}

function verdictForLowerBound(actual: number, required: number): Verdict {
  return actual + EPS >= required ? 'SATISFIED' : 'VIOLATED';
}

interface RuleSeed {
  id: string;
  name: string;
  instrument: string;
  clause: string;
  url?: string;
  thaiExcerpt: string;
  englishGloss: string;
  comparatorText: string;
  verdict: Verdict;
  bindingStatus?: BindingStatus;
  actualValueText: string;
  requiredValueText: string;
  explanation: string;
  evidenceStatus?: RuleEvaluation['evidenceStatus'];
}

const URL_BMA_PLAN =
  'https://www.bangkok.go.th/upload/user/00000130/law/BMA%20Plan/BMA-plan-2556.pdf';
const URL_BUILDING_CONTROL =
  'https://www.bangkok.go.th/upload/user/00000130/law/building/Building-Control-Act.pdf';
const URL_MR33 = 'https://download.asa.or.th/03media/04law/cba/mr/mr35-33-upd69.pdf';
const URL_MR55 = 'https://www.dpt.go.th/';
const URL_MR69 = 'https://www.dpt.go.th/';

function rule(seed: RuleSeed): RuleEvaluation {
  return {
    id: seed.id,
    name: seed.name,
    instrument: seed.instrument,
    clause: seed.clause,
    url:
      seed.url ??
      (seed.id.startsWith('R-')
        ? URL_BMA_PLAN
        : seed.id.startsWith('MR33-')
          ? URL_MR33
          : URL_BUILDING_CONTROL),
    thaiExcerpt: seed.thaiExcerpt,
    englishGloss: seed.englishGloss,
    comparatorText: seed.comparatorText,
    verdict: seed.verdict,
    bindingStatus: seed.bindingStatus ?? 'SLACK',
    actualValueText: seed.actualValueText,
    requiredValueText: seed.requiredValueText,
    explanation: seed.explanation,
    evidenceStatus: seed.evidenceStatus ?? 'VERIFIED',
  };
}

function mr33Applies(
  metrics: SiteMetrics,
  o: ResolvedOverrides,
): { highRise: boolean; extraLarge: boolean; applies: boolean } {
  const highRise = metrics.buildingHeightM + EPS >= o.highRiseThresholdM;
  const extraLarge =
    Math.max(
      metrics.totalFloorAreaSqm,
      metrics.largestFloorAreaSqm,
      metrics.mr33StatutoryAreaSqm ?? 0,
    ) + EPS >= o.xlThresholdSqm;
  return { highRise, extraLarge, applies: highRise || extraLarge };
}

function mr55Applies(metrics: SiteMetrics): boolean {
  return metrics.floorCount > 2 || metrics.buildingHeightM > 8;
}

/**
 * MR 55 cl.41 / BMA Ord. cl.50 road-category setback.
 * Return 0 when the building is outside the > 2 floor / > 8 m trigger.
 */
export function computeRoadSetbackMr55(
  roadWidthM: number,
  heightM: number,
  floors: number,
): number {
  if (floors <= 2 && heightM <= 8) return 0;
  const width = Math.max(0, roadWidthM);
  if (width < 10) return Math.max(0, 6 - width / 2);
  if (width <= 20) return width / 10;
  return 2;
}

/**
 * MR 55 cl.44 / BMA Ord. cl.49 1:2 sloped height plane.
 * Additional setback from the road boundary at height `H`.
 */
export function computeSlopedSetbackMr55(heightM: number, roadWidthM: number): number {
  return Math.max(0, heightM / 2 - Math.max(0, roadWidthM));
}

function permeableArea(metrics: SiteMetrics, inputs: SiteLegalInputs): number {
  const qualifying = metrics.qualifyingOpenSpaceSqm;
  if (metrics.permeableOpenSpaceSqm !== undefined) return metrics.permeableOpenSpaceSqm;
  if (!inputs.permeableFireSurface && metrics.fireRingAreaSqm !== undefined) {
    return Math.max(0, qualifying - metrics.fireRingAreaSqm);
  }
  return qualifying;
}

/**
 * Evaluate every §2 rule for one concept play.
 *
 * `overrides` exists only for mutation tests: production calls omit it.
 */
export function evaluateConceptRules(
  concept: ConceptDesign,
  siteMetrics: SiteMetrics,
  inputs: SiteLegalInputs,
  overrides?: RuleOverrides,
): RuleEvaluation[] {
  const o = resolveOverrides(overrides);
  const metrics = siteMetrics;
  const plot = Math.max(0, metrics.plotAreaSqm);
  const totalFloor = Math.max(0, metrics.totalFloorAreaSqm);
  const largestFloor = Math.max(0, metrics.largestFloorAreaSqm);
  const mr33Area = Math.max(totalFloor, largestFloor, metrics.mr33StatutoryAreaSqm ?? 0);
  const hasFrontage = metrics.hasFrontage ?? metrics.frontageLengthM > 0;
  const maxSingleFrontage =
    metrics.maxSingleFrontageM ?? metrics.frontageLengthM;
  const openSpace = Math.max(0, metrics.qualifyingOpenSpaceSqm);
  const height = Math.max(0, metrics.buildingHeightM);
  const { highRise, extraLarge, applies: mr33 } = mr33Applies(metrics, o);
  const mr55 = mr55Applies(metrics);
  const rules: RuleEvaluation[] = [];

  // --- R-USE-01 -----------------------------------------------------------
  rules.push(
    rule({
      id: 'R-USE-01',
      name: 'Collective residential use in ย.9',
      instrument: 'Bangkok Comprehensive Plan B.E. 2556',
      clause: 'cl.16 (ย.9) pp. 33–35',
      thaiExcerpt: 'อาคารอยู่อาศัยรวม',
      englishGloss:
        'Collective residential use is not on the ย.9 prohibited-use list and has no cl.16 area cap.',
      comparatorText: 'Use is permitted (no numeric cap)',
      verdict:
        inputs.zoneVerified === false && !inputs.scenarioMode
          ? 'INDETERMINATE'
          : 'SATISFIED',
      actualValueText:
        inputs.zoneVerified === false
          ? `${BUILDING_TYPE_PARAMS[inputs.buildingType].label} in ${inputs.zoneCode} (assumed)`
          : `${BUILDING_TYPE_PARAMS[inputs.buildingType].label} in ${inputs.zoneCode}`,
      requiredValueText: 'Permitted residential use',
      explanation:
        inputs.zoneVerified === false
          ? 'Parcel zone is assumed ย.9 (not verified against BMA GIS). Under B.E. 2556 cl.16, collective residential use is permitted if the parcel lies in ย.9; 4th Revision draft is excluded.'
          : 'ย.9 permits high-density residential use. The 4th Revision draft is excluded; the active plan is B.E. 2556.',
      evidenceStatus: inputs.zoneVerified === false ? 'INDETERMINATE' : 'VERIFIED',
    }),
  );

  // --- R-FAR-01 ----------------------------------------------------------
  const farRatio = plot > 0 ? totalFloor / plot : NaN;
  const farCapArea = plot * o.farCap;
  rules.push(
    rule({
      id: 'R-FAR-01',
      name: 'Base FAR (ย.9)',
      instrument: 'Bangkok Comprehensive Plan B.E. 2556',
      clause: 'cl.16 para.3(1) & cl.4',
      thaiExcerpt: 'อัตราส่วนพื้นที่อาคารรวมต่อพื้นที่ดิน',
      englishGloss: 'Statutory total floor area divided by site area must not exceed 7.0.',
      comparatorText: 'totalFloorArea / siteArea <= 7.0',
      verdict: !inputs.cadastralVerified
        ? 'INDETERMINATE'
        : Number.isFinite(farRatio)
          ? farRatio <= o.farCap + EPS
            ? 'SATISFIED'
            : 'VIOLATED'
          : 'INDETERMINATE',
      bindingStatus: Number.isFinite(farRatio)
        ? upperBoundBinding(totalFloor, farCapArea, Math.max(1, farCapArea * 0.001))
        : 'SLACK',
      actualValueText: `FAR ${Number.isFinite(farRatio) ? farRatio.toFixed(3) : 'n/a'} (${fmt(totalFloor, 'm²', 2)})`,
      requiredValueText: `FAR <= ${o.farCap.toFixed(2)} (${fmt(farCapArea, 'm²', 2)})`,
      explanation:
        'Base FAR only. Clause 57 aggregate bonuses (<= 20%) and clause 54 parking exclusions are kept separate.',
      evidenceStatus: 'VERIFIED',
    }),
  );

  // --- R-OSR-01 ----------------------------------------------------------
  const osrRequired = totalFloor * o.osrMin;
  const osrRatio = totalFloor > 0 ? openSpace / totalFloor : NaN;
  rules.push(
    rule({
      id: 'R-OSR-01',
      name: 'Minimum OSR (ย.9)',
      instrument: 'Bangkok Comprehensive Plan B.E. 2556',
      clause: 'cl.16 para.3(2) & cl.4',
      thaiExcerpt: 'พื้นที่ว่าง',
      englishGloss: 'Qualifying open space must be at least 4.5% of statutory total floor area.',
      comparatorText: 'qualifyingOpenSpace / statutoryTotalFloorArea >= 0.045',
      verdict: !inputs.cadastralVerified
        ? 'INDETERMINATE'
        : Number.isFinite(osrRatio)
          ? osrRatio + EPS >= o.osrMin
            ? 'SATISFIED'
            : 'VIOLATED'
          : 'INDETERMINATE',
      bindingStatus: Number.isFinite(osrRatio)
        ? lowerBoundBinding(openSpace, osrRequired, Math.max(1, osrRequired * 0.001))
        : 'SLACK',
      actualValueText: `${fmt(openSpace, 'm²', 2)} (${Number.isFinite(osrRatio) ? pct(osrRatio) : 'n/a'} of total floor area)`,
      requiredValueText: `>= ${pct(o.osrMin)} x ${fmt(totalFloor, 'm²', 2)} = ${fmt(osrRequired, 'm²', 2)}`,
      explanation:
        'Denominator is statutory total floor area, never site area or largest floor.',
      evidenceStatus: 'VERIFIED',
    }),
  );

  // --- R-OSR-PERM --------------------------------------------------------
  const permeable = permeableArea(metrics, inputs);
  const permeableRequired = openSpace * 0.5;
  rules.push(
    rule({
      id: 'R-OSR-PERM',
      name: 'Permeable planting area',
      instrument: 'Bangkok Comprehensive Plan B.E. 2556',
      clause: 'cl.16 para.3(2)',
      thaiExcerpt: 'พื้นที่ว่างที่สามารถปลูกต้นไม้ได้',
      englishGloss:
        'At least 50% of qualifying open space must be permeable planting area; an impermeable fire-truck ring consumes that budget.',
      comparatorText: 'permeableArea >= 0.50 x qualifyingOpenSpace',
      verdict: !inputs.cadastralVerified
        ? 'INDETERMINATE'
        : permeable + EPS >= permeableRequired
          ? 'SATISFIED'
          : 'VIOLATED',
      bindingStatus: lowerBoundBinding(permeable, permeableRequired, 1),
      actualValueText: `${fmt(permeable, 'm²', 2)} permeable${
        inputs.permeableFireSurface ? ' (permeable fire surface)' : ' (impermeable fire ring deducted)'
      }`,
      requiredValueText: `>= 50% x ${fmt(openSpace, 'm²', 2)} = ${fmt(permeableRequired, 'm²', 2)}`,
      explanation: inputs.permeableFireSurface
        ? 'The fire-access surface uses permeable grass-paver blocks, so it counts as planting area.'
        : 'The perimeter fire-truck road/hardstand is impermeable asphalt and is deducted from permeable area.',
      evidenceStatus: inputs.cadastralVerified ? 'VERIFIED' : 'PARTIAL',
    }),
  );

  // --- R-CL36-EX ---------------------------------------------------------
  rules.push(
    rule({
      id: 'R-CL36-EX',
      name: 'Clause 36 road matrix (exempted uses)',
      instrument: 'Bangkok Comprehensive Plan B.E. 2556',
      clause: 'cl.36 + 9 Oct 2556 corrigendum (p. 82)',
      thaiExcerpt: 'ข้อ 36',
      englishGloss:
        'Clause 36 road-width matrix applies to exempted activities; applicability to an unlisted ย.9 condo is unresolved.',
      comparatorText: 'Applicability unresolved → INDETERMINATE',
      verdict: 'INDETERMINATE',
      actualValueText: 'ย.9 condo is not listed in the cl.36 exemption matrix',
      requiredValueText: 'Primary-source applicability determination',
      explanation:
        'Kept INDETERMINATE in engine metadata; never silently applied or silently ignored.',
      evidenceStatus: 'PARTIAL',
    }),
  );

  // --- MR 33 classification ---------------------------------------------
  rules.push(
    rule({
      id: 'MR33-HR-DEF',
      name: 'High-rise classification',
      instrument: 'Ministerial Regulation No. 33 (MR 33)',
      clause: 'cl.1; BMA Ord. cl.5(110)',
      url: URL_MR33,
      thaiExcerpt: 'อาคารสูง',
      englishGloss:
        'High-rise means 23.00 m or more from construction ground level to roof slab.',
      comparatorText: `height >= ${o.highRiseThresholdM.toFixed(2)} m`,
      verdict: highRise ? 'SATISFIED' : 'NOT_APPLICABLE',
      bindingStatus:
        highRise || o.highRiseThresholdM - height <= 3.0 ? 'BINDING' : 'SLACK',
      actualValueText: fmt(height, 'm', 2),
      requiredValueText: `>= ${o.highRiseThresholdM.toFixed(2)} m`,
      explanation: highRise
        ? 'MR 33 high-rise rules apply (inclusive >= 23.00 m).'
        : 'Below 23.00 m, so MR 33 high-rise rules do not apply.',
      evidenceStatus: 'VERIFIED',
    }),
  );

  rules.push(
    rule({
      id: 'MR33-XL-DEF',
      name: 'Extra-large classification',
      instrument: 'Ministerial Regulation No. 33 (MR 33)',
      clause: 'cl.1; BMA Ord. cl.5(102)',
      url: URL_MR33,
      thaiExcerpt: 'อาคารขนาดใหญ่พิเศษ',
      englishGloss:
        'Extra-large means 10,000 m² or more of total floor area on all floors or any single floor.',
      comparatorText: `mr33Area >= ${o.xlThresholdSqm.toFixed(2)} m²`,
      verdict: extraLarge ? 'SATISFIED' : 'NOT_APPLICABLE',
      bindingStatus:
        extraLarge || o.xlThresholdSqm - mr33Area <= 100
          ? 'BINDING'
          : 'SLACK',
      actualValueText: fmt(mr33Area, 'm²', 2),
      requiredValueText: `>= ${o.xlThresholdSqm.toFixed(2)} m²`,
      explanation: extraLarge
        ? 'MR 33 extra-large rules apply (inclusive >= 10,000 m²).'
        : 'Below 10,000 m², so MR 33 extra-large rules do not apply.',
      evidenceStatus: 'VERIFIED',
    }),
  );

  // --- MR 33 road access (4 conjuncts) -----------------------------------
  // MR 33 tiers on statutory total floor area, which includes the single-floor
  // statutory figure: a 30,000 m² total with one 30,000.01 m² floor is 18 m tier.
  const tier: 10 | 18 = mr33Area > o.mr33TierAreaSqm ? 18 : 10;

  const roadConjuncts = (requiredRow: number) => {
    const frontageOk = hasFrontage && maxSingleFrontage + EPS >= o.frontageMinM;
    const rowOk = inputs.roadWidthVerified
      ? inputs.roadWidthM + EPS >= requiredRow
      : null;
    const continuityOk =
      inputs.roadContinuityTierM === undefined || inputs.roadContinuityTierM === null
        ? inputs.roadContinuityVerified
        : inputs.roadContinuityTierM + EPS >= requiredRow;
    const corridorOk =
      inputs.fireCorridorWidthM === null
        ? null
        : inputs.fireCorridorWidthM + EPS >= o.fireCorridorMinM;
    const values = [frontageOk, rowOk, continuityOk, corridorOk];
    const provenFail = values.some((value) => value === false);
    const unknown = values.some((value) => value === null);
    const verdict: Verdict = provenFail
      ? 'VIOLATED'
      : unknown
        ? 'INDETERMINATE'
        : 'SATISFIED';
    return {
      verdict,
      conjunctText:
        `(a) max single frontage ${fmt(maxSingleFrontage, 'm', 2)} >= ${o.frontageMinM.toFixed(2)} m: ${
          !hasFrontage ? 'NO FRONTAGE' : frontageOk ? 'PASS' : 'FAIL'
        }; ` +
        `(b) ROW ${fmt(inputs.roadWidthM, 'm', 2)} >= ${requiredRow.toFixed(2)} m: ${
          rowOk === null ? 'UNKNOWN (unverified width)' : rowOk ? 'PASS' : 'FAIL'
        }; ` +
        `(c) continuity${
          inputs.roadContinuityTierM !== undefined && inputs.roadContinuityTierM !== null
            ? ` at ${fmt(inputs.roadContinuityTierM, 'm', 2)}`
            : ''
        }: ${continuityOk === null ? 'UNKNOWN' : continuityOk ? 'PASS' : 'FAIL'}; ` +
        `(d) fire corridor ${
          inputs.fireCorridorWidthM === null
            ? 'UNKNOWN'
            : `${fmt(inputs.fireCorridorWidthM, 'm', 2)}`
        } >= ${o.fireCorridorMinM.toFixed(2)} m: ${
          corridorOk === null ? 'UNKNOWN' : corridorOk ? 'PASS' : 'FAIL'
        }`,
    };
  };

  for (const [id, ruleTier] of [
    ['MR33-ROAD-10', 10] as const,
    ['MR33-ROAD-18', 18] as const,
  ]) {
    const requiredRow = ruleTier === 10 ? o.mr33RoadTierSmallM : o.mr33RoadTierLargeM;
    const result = roadConjuncts(requiredRow);
    const applicable = mr33 && tier === ruleTier;
    const verdict: Verdict = !mr33
      ? 'NOT_APPLICABLE'
      : tier !== ruleTier
        ? 'NOT_APPLICABLE'
        : !hasFrontage
          ? 'INDETERMINATE'
          : result.verdict;
    rules.push(
      rule({
        id,
        name:
          ruleTier === 10
            ? 'MR 33 road access (<= 30,000 m²)'
            : 'MR 33 road access (> 30,000 m²)',
        instrument: 'Ministerial Regulation No. 33 (MR 33)',
        clause: 'cl.2 as replaced by MR 50 B.E. 2540 cl.5',
        url: URL_MR33,
        thaiExcerpt: 'ถนนสาธารณะ',
        englishGloss:
          'Requires abutting side >= 12 m, public ROW at tier, continuity to a receiving road at the same tier, and a >= 12 m clear land corridor.',
        comparatorText: `4 conjuncts at >= ${requiredRow.toFixed(2)} m ROW`,
        verdict,
        bindingStatus: verdict === 'VIOLATED' ? 'BINDING' : 'SLACK',
        actualValueText: result.conjunctText,
        requiredValueText:
          `frontage >= ${o.frontageMinM.toFixed(2)} m AND ROW >= ${requiredRow.toFixed(2)} m AND ` +
          `continuous ROW >= ${requiredRow.toFixed(2)} m AND corridor >= ${o.fireCorridorMinM.toFixed(2)} m`,
        explanation: !mr33
          ? 'MR 33 does not apply below 23.00 m and 10,000 m².'
          : !applicable
            ? `This rule's ${ruleTier} m tier does not govern this statutory area (governing tier ${tier} m).`
            : verdict === 'VIOLATED'
              ? 'A proven failing conjunct establishes VIOLATED even if another conjunct is unknown.'
              : verdict === 'INDETERMINATE'
                ? 'No conjunct is proven to fail, but at least one is unknown.'
                : 'All four conjuncts are proven satisfied.',
        evidenceStatus: 'VERIFIED',
      }),
    );
  }

  // --- MR 33 setbacks / fire access --------------------------------------
  const mr33Setback = (id: string, name: string, actual: number, required: number) =>
    rule({
      id,
      name,
      instrument: 'Ministerial Regulation No. 33 (MR 33)',
      clause: 'cl.4 (MR 50 B.E. 2540 cl.7)',
      url: URL_MR33,
      thaiExcerpt: 'ระยะห่าง',
      englishGloss: `Outermost building edge must be at least ${required.toFixed(2)} m from the boundary or public road.`,
      comparatorText: `setback >= ${required.toFixed(2)} m`,
      verdict: !mr33
        ? 'NOT_APPLICABLE'
        : verdictForLowerBound(actual, required),
      bindingStatus: mr33 ? lowerBoundBinding(actual, required) : 'SLACK',
      actualValueText: fmt(actual, 'm', 2),
      requiredValueText: `>= ${required.toFixed(2)} m`,
      explanation: mr33
        ? 'Measured above and below ground, foundation excluded.'
        : 'MR 33 does not apply.',
      evidenceStatus: 'VERIFIED',
    });

  rules.push(mr33Setback('MR33-SET-6', 'MR 33 boundary & road setback', metrics.sideRearSetbackM, o.mr33SetbackM));

  const perimeterRoad =
    metrics.perimeterFireRoadWidthM ??
    (inputs.scenarioMode &&
    metrics.sideRearSetbackM + EPS >= o.mr33PerimeterM &&
    metrics.frontSetbackM + EPS >= o.mr33PerimeterM
      ? o.mr33PerimeterM
      : undefined);
  const perimeterSetbackFails = metrics.sideRearSetbackM + EPS < o.mr33PerimeterM;
  const perimeterVerdict: Verdict = !mr33
    ? 'NOT_APPLICABLE'
    : perimeterSetbackFails
      ? 'VIOLATED'
      : perimeterRoad === undefined
        ? 'INDETERMINATE'
        : verdictForLowerBound(perimeterRoad, o.mr33PerimeterM);
  rules.push(
    rule({
      id: 'MR33-PERIM-6',
      name: 'MR 33 perimeter fire-truck road',
      instrument: 'Ministerial Regulation No. 33 (MR 33)',
      clause: 'cl.3 (MR 50 B.E. 2540 cl.6)',
      url: URL_MR33,
      thaiExcerpt: 'ทางเข้าสำหรับรถดับเพลิง',
      englishGloss:
        'An unobstructed >= 6.00 m traffic surface must run around the building.',
      comparatorText: 'perimeter fire road width >= 6.00 m',
      verdict: perimeterVerdict,
      bindingStatus: !mr33
        ? 'SLACK'
        : perimeterRoad === undefined || perimeterSetbackFails
          ? 'BINDING'
          : lowerBoundBinding(perimeterRoad, o.mr33PerimeterM),
      actualValueText:
        perimeterRoad === undefined
          ? `Unknown clear traffic surface; side/rear setback ${fmt(metrics.sideRearSetbackM, 'm', 2)}`
          : fmt(perimeterRoad, 'm', 2),
      requiredValueText: `>= ${o.mr33PerimeterM.toFixed(2)} m`,
      explanation: mr33
        ? perimeterSetbackFails
          ? 'The achieved setback is narrower than the required 6.00 m traffic surface.'
          : 'Separate from the setback check: this is the traffic surface itself. Without a measured clear width it stays INDETERMINATE in the legal pass.'
        : 'MR 33 does not apply.',
      evidenceStatus: 'VERIFIED',
    }),
  );

  const hardstand = metrics.fireHardstand;
  const hardstandScenarioFits =
    inputs.scenarioMode && metrics.qualifyingOpenSpaceSqm + EPS >= 60;
  rules.push(
    rule({
      id: 'MR69-FIRE-HARDSTAND',
      name: 'Fire & ambulance hardstand',
      instrument: 'Ministerial Regulation No. 69 B.E. 2564',
      clause: 'MR 33 cl.29/1',
      url: URL_MR69,
      thaiExcerpt: 'พื้นที่จอดรถดับเพลิง',
      englishGloss:
        'Fire bay >= 3.00 x 10.00 m; ambulance bay >= 2.40 x 7.00 m with >= 2.85 m clear height and <= 60 m walk.',
      comparatorText: 'bay dimensions AND clear height >= 2.85 m AND walk <= 60 m',
      verdict: !mr33
        ? 'NOT_APPLICABLE'
        : hardstand === undefined
          ? inputs.scenarioMode
            ? hardstandScenarioFits
              ? 'SATISFIED'
              : 'VIOLATED'
            : 'INDETERMINATE'
          : hardstand.fireBay &&
              hardstand.ambulanceBay &&
              hardstand.clearHeightM + EPS >= 2.85 &&
              hardstand.walkM <= 60 + EPS
            ? 'SATISFIED'
            : 'VIOLATED',
      actualValueText:
        hardstand === undefined
          ? inputs.scenarioMode
            ? `Ground residual ${fmt(metrics.qualifyingOpenSpaceSqm, 'm²', 2)} for bays (>= 60 m² required)`
            : 'Hardstand layout not supplied'
          : `fire bay ${hardstand.fireBay ? 'ok' : 'fail'}, ambulance ${hardstand.ambulanceBay ? 'ok' : 'fail'}, clear ${fmt(hardstand.clearHeightM, 'm', 2)}, walk ${fmt(hardstand.walkM, 'm', 1)}`,
      requiredValueText: '3.00 x 10.00 m + 2.40 x 7.00 m, clear >= 2.85 m, walk <= 60 m',
      explanation: mr33
        ? 'Bays must be on the perimeter traffic surface and within the walking limit. A ground residual of at least 60 m² is the scenario-mode proxy; without a layout the legal pass stays INDETERMINATE.'
        : 'MR 33 does not apply.',
      evidenceStatus: 'VERIFIED',
    }),
  );

  // --- Open-space family (four distinct denominators) -------------------
  const osRule = (
    id: string,
    name: string,
    instrument: string,
    clause: string,
    denominator: number,
    denominatorLabel: string,
    applicable: boolean,
    evidence: RuleEvaluation['evidenceStatus'] = 'VERIFIED',
  ) => {
    const ratio = denominator > 0 ? openSpace / denominator : NaN;
    const required = denominator * o.openSpaceMinRatio;
    rules.push(
      rule({
        id,
        name,
        instrument,
        clause,
        thaiExcerpt: 'พื้นที่ว่าง',
        englishGloss: `Qualifying open space must be >= 30% of ${denominatorLabel}.`,
        comparatorText: `qualifyingOpenSpace / ${denominatorLabel} >= 0.30`,
        verdict: !applicable
          ? 'NOT_APPLICABLE'
          : !inputs.cadastralVerified
            ? 'INDETERMINATE'
            : Number.isFinite(ratio)
              ? ratio + EPS >= o.openSpaceMinRatio
                ? 'SATISFIED'
                : 'VIOLATED'
              : 'INDETERMINATE',
        bindingStatus: Number.isFinite(ratio)
          ? lowerBoundBinding(openSpace, required, Math.max(1, required * 0.001))
          : 'SLACK',
        actualValueText: `${fmt(openSpace, 'm²', 2)} (${Number.isFinite(ratio) ? pct(ratio) : 'n/a'} of ${denominatorLabel})`,
        requiredValueText: `>= ${pct(o.openSpaceMinRatio)} x ${fmt(denominator, 'm²', 2)} = ${fmt(required, 'm²', 2)}`,
        explanation: `Denominator is ${denominatorLabel}; never conflated with the other open-space tests.`,
        evidenceStatus: evidence,
      }),
    );
  };

  osRule(
    'MR33-OS-30',
    'Residential open space (MR 33)',
    'Ministerial Regulation No. 33 (MR 33)',
    'cl.6(1) (MR 50 B.E. 2540 cl.7)',
    plot,
    'site land area',
    mr33,
  );
  osRule(
    'BMA-OS-30',
    'Residential open space (BMA Ordinance)',
    'BMA Ordinance B.E. 2544',
    'cl.52(1)',
    plot,
    'site land area',
    true,
  );
  osRule(
    'MR55-OS-30',
    'Residential open space (MR 55)',
    'Ministerial Regulation No. 55 (MR 55)',
    'cl.33(1)',
    largestFloor,
    'largest single floor area',
    mr55,
  );

  // --- BMA front clear open space ---------------------------------------
  const bmaFrontRequired =
    metrics.floorCount > 3
      ? o.bmaFront12M
      : metrics.floorCount > 2 || height > 8
        ? o.bmaFront6M
        : 0;
  const bmaGroundPerimeter = metrics.groundFloorPerimeterM ?? metrics.perimeterM;
  const bmaContinuousRun = metrics.continuousFrontRunM ?? maxSingleFrontage;
  const bmaRunRequired = bmaGroundPerimeter / 6;
  const bmaInternalAccess =
    metrics.internalAccessRoadWidthM ?? inputs.fireCorridorWidthM ?? inputs.roadWidthM;
  const bmaFrontVerdict: Verdict =
    bmaFrontRequired === 0
      ? 'NOT_APPLICABLE'
      : !hasFrontage
        ? 'INDETERMINATE'
        : metrics.frontSetbackM + EPS < bmaFrontRequired
          ? 'VIOLATED'
          : !inputs.cadastralVerified
            ? 'INDETERMINATE'
            : bmaContinuousRun + EPS < bmaRunRequired
              ? 'VIOLATED'
              : bmaInternalAccess + EPS < 6
                ? 'VIOLATED'
                : 'SATISFIED';
  rules.push(
    rule({
      id: 'BMA-FRONT-6-12',
      name: 'Front clear open space',
      instrument: 'BMA Ordinance B.E. 2544',
      clause: 'cl.52(6)',
      thaiExcerpt: 'พื้นที่ว่างด้านหน้า',
      englishGloss:
        '> 2 floors or > 8 m: >= 6 m; > 3 floors: >= 12 m over a continuous run >= 1/6 of exterior perimeter with a >= 6 m internal access road.',
      comparatorText: 'front clear width >= 12 m (> 3 fl) / >= 6 m (> 2 fl or > 8 m)',
      verdict: bmaFrontVerdict,
      bindingStatus:
        bmaFrontRequired === 0
          ? 'SLACK'
          : lowerBoundBinding(metrics.frontSetbackM, bmaFrontRequired),
      actualValueText: `${fmt(metrics.frontSetbackM, 'm', 2)} front, ${fmt(bmaContinuousRun, 'm', 2)} continuous run, ${fmt(bmaInternalAccess, 'm', 2)} internal access`,
      requiredValueText:
        bmaFrontRequired === 0
          ? 'No front strip required'
          : `>= ${bmaFrontRequired.toFixed(2)} m over >= ${fmt(bmaRunRequired, 'm', 2)} (P/6), internal access >= 6.00 m`,
      explanation:
        'A full 12 m front strip applies to buildings above 3 storeys when the scenario toggle is on; a 3-storey building over 8 m needs only 6 m.',
      evidenceStatus: 'VERIFIED',
    }),
  );

  // --- MR 55 road-category setback --------------------------------------
  const mr55RoadRequired = computeRoadSetbackMr55(inputs.roadWidthM, height, metrics.floorCount);
  rules.push(
    rule({
      id: 'MR55-ROAD-CAT',
      name: 'Road-category setback',
      instrument: 'Ministerial Regulation No. 55 (MR 55)',
      clause: 'cl.41; BMA Ord. cl.50',
      url: URL_MR55,
      thaiExcerpt: 'ระยะห่างจากถนน',
      englishGloss:
        'W < 10 m: 6 - W/2 from centreline; 10–20 m: W/10; > 20 m: 2 m from boundary.',
      comparatorText: 'front setback >= MR55 road-category setback',
      verdict: !mr55
        ? 'NOT_APPLICABLE'
        : !hasFrontage || !inputs.roadWidthVerified
          ? 'INDETERMINATE'
          : verdictForLowerBound(metrics.frontSetbackM, mr55RoadRequired),
      bindingStatus: mr55
        ? lowerBoundBinding(metrics.frontSetbackM, mr55RoadRequired)
        : 'SLACK',
      actualValueText: fmt(metrics.frontSetbackM, 'm', 2),
      requiredValueText: `${fmt(mr55RoadRequired, 'm', 2)} for ROW ${fmt(inputs.roadWidthM, 'm', 2)}`,
      explanation: !hasFrontage
        ? 'No road frontage is declared, so the road-category setback is INDETERMINATE.'
        : inputs.roadWidthVerified
          ? 'Computed from the verified right-of-way width.'
          : 'Right-of-way width is unverified, so the legal requirement is INDETERMINATE.',
      evidenceStatus: 'VERIFIED',
    }),
  );

  // --- MR 55 side/rear openings -----------------------------------------
  const sideRequired = height <= 9 ? 2 : 3;
  rules.push(
    rule({
      id: 'MR55-SIDE-OPEN',
      name: 'Side / rear openings & balconies',
      instrument: 'Ministerial Regulation No. 55 (MR 55)',
      clause: 'cl.50; BMA Ord. cl.54',
      url: URL_MR55,
      thaiExcerpt: 'ระยะห่างด้านข้าง',
      englishGloss:
        'H <= 9 m (fl <= 2): >= 2.00 m; 9 < H < 23 m (or fl >= 3): >= 3.00 m.',
      comparatorText: 'side/rear setback >= 2 m (H <= 9) or 3 m (H > 9)',
      verdict: !mr55 ? 'NOT_APPLICABLE' : verdictForLowerBound(metrics.sideRearSetbackM, sideRequired),
      bindingStatus: mr55 ? lowerBoundBinding(metrics.sideRearSetbackM, sideRequired) : 'SLACK',
      actualValueText: fmt(metrics.sideRearSetbackM, 'm', 2),
      requiredValueText: `>= ${sideRequired.toFixed(2)} m at H = ${fmt(height, 'm', 2)}`,
      explanation: 'Opening/balcony side and rear clearance.',
      evidenceStatus: 'VERIFIED',
    }),
  );

  // --- MR 55 1:2 sloped plane -------------------------------------------
  const slopeRequired = computeSlopedSetbackMr55(height, inputs.roadWidthM);
  rules.push(
    rule({
      id: 'MR55-SLOPE-12',
      name: '1:2 sloped height-to-road plane',
      instrument: 'Ministerial Regulation No. 55 (MR 55)',
      clause: 'cl.44; BMA Ord. cl.49',
      url: URL_MR55,
      thaiExcerpt: 'ความสูงอาคารกับระยะห่างจากถนน',
      englishGloss:
        'At every point H <= 2 x distance from the opposite legal road boundary (1:2 plane).',
      comparatorText: 'front setback at top floor >= max(0, H/2 - W)',
      verdict: !hasFrontage || !inputs.roadWidthVerified
        ? 'INDETERMINATE'
        : verdictForLowerBound(metrics.frontSetbackAtTopM, slopeRequired),
      bindingStatus: !hasFrontage || !inputs.roadWidthVerified
        ? 'SLACK'
        : lowerBoundBinding(metrics.frontSetbackAtTopM, slopeRequired),
      actualValueText: fmt(metrics.frontSetbackAtTopM, 'm', 2),
      requiredValueText: `>= max(0, ${fmt(height, 'm', 2)}/2 - ${fmt(inputs.roadWidthM, 'm', 2)}) = ${fmt(slopeRequired, 'm', 2)}`,
      explanation: !hasFrontage
        ? 'No road frontage is declared, so the road-dependent plane cannot be evaluated.'
        : inputs.roadWidthVerified
          ? 'Measured from the opposite road boundary; straight abutting frontage.'
          : 'Right-of-way width is unverified, so the plane is INDETERMINATE.',
      evidenceStatus: 'VERIFIED',
    }),
  );

  // --- BMA perimeter open space ----------------------------------------
  const bmaPerimRequired = height <= 15 ? 1 : 2;
  rules.push(
    rule({
      id: 'BMA-PERIM-1-2',
      name: 'Perimeter open space',
      instrument: 'BMA Ordinance B.E. 2544',
      clause: 'cl.55',
      thaiExcerpt: 'พื้นที่ว่างโดยรอบ',
      englishGloss: 'H <= 15 m: >= 1.00 m; H > 15 m: >= 2.00 m perimeter open space.',
      comparatorText: 'side/rear setback >= 1 m (H <= 15) or 2 m (H > 15)',
      verdict: verdictForLowerBound(metrics.sideRearSetbackM, bmaPerimRequired),
      bindingStatus: lowerBoundBinding(metrics.sideRearSetbackM, bmaPerimRequired),
      actualValueText: fmt(metrics.sideRearSetbackM, 'm', 2),
      requiredValueText: `>= ${bmaPerimRequired.toFixed(2)} m at H = ${fmt(height, 'm', 2)}`,
      explanation: 'Perimeter open space around the building.',
      evidenceStatus: 'VERIFIED',
    }),
  );

  // `concept` is intentionally part of the signature: it is the massing that
  // produced `siteMetrics`, and keeps the evaluator bound to one atomic play.
  void concept;

  return rules;
}

/** Overall play verdict from its rule set. */
export function overallVerdict(rules: RuleEvaluation[]): Verdict {
  // R-CL36-EX is a metadata caveat (applicability of the cl.36 matrix to an
  // unlisted ย.9 condo is unresolved), not a proven constraint on this play.
  const material = rules.filter((r) => r.id !== 'R-CL36-EX');
  if (material.some((r) => r.verdict === 'VIOLATED')) return 'VIOLATED';
  if (material.some((r) => r.verdict === 'INDETERMINATE')) return 'INDETERMINATE';
  return 'SATISFIED';
}
