import { describe, expect, it } from 'vitest';
import {
  compileFeasibility,
  computeRoadSetbackMr55,
  computeSlopedSetbackMr55,
  createLocalProjection,
  evaluateConceptRules,
  polygonArea,
  type ConceptDesign,
  type LngLat,
  type RuleEvaluation,
  type RuleOverrides,
  type SiteLegalInputs,
  type SiteMetrics,
} from '../src/engine';
import {
  SW38_PLACE_PRESET,
  SUKHUMVIT_12M_TOWER_PRESET,
  type PresetParcel,
} from '../src/data/presets';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const ORIGIN: LngLat = [100.5778, 13.7186];
const projection = createLocalProjection(ORIGIN);

function rectParcel(widthM = 50, depthM = 40): LngLat[] {
  return projection.ringToLngLat([
    [0, 0],
    [widthM, 0],
    [widthM, depthM],
    [0, depthM],
  ]);
}

function baseInputs(overrides: Partial<SiteLegalInputs> = {}): SiteLegalInputs {
  return {
    parcelWgs84: rectParcel(),
    frontageEdgeIndices: [0],
    roadName: 'Test soi',
    roadWidthM: 12,
    roadWidthVerified: true,
    roadContinuityVerified: true,
    fireCorridorWidthM: 12,
    cadastralVerified: true,
    permeableFireSurface: true,
    applyFullFrontStrip12m: true,
    buildingType: 'condo',
    zoneCode: 'ย.9',
    ...overrides,
  };
}

function baseMetrics(overrides: Partial<SiteMetrics> = {}): SiteMetrics {
  return {
    plotAreaSqm: 2000,
    perimeterM: 180,
    frontageLengthM: 50,
    buildingHeightM: 30,
    floorCount: 10,
    totalFloorAreaSqm: 12_000,
    largestFloorAreaSqm: 1000,
    footprintAreaSqm: 800,
    qualifyingOpenSpaceSqm: 1200,
    frontSetbackM: 12,
    frontSetbackAtTopM: 12,
    sideRearSetbackM: 6,
    ...overrides,
  };
}

/** The evaluator takes `concept` for provenance; metrics carry the legal math. */
function stubConcept(): ConceptDesign {
  return {
    id: 'stub',
    name: 'stub',
    strategyTag: 'test',
    summary: 'stub concept',
    floors: [],
    totalHeightM: 0,
    floorCount: 0,
    ledger: {
      plotAreaSqm: 2000,
      plotAreaSqWah: 500,
      statutoryMaxFarAreaSqm: 14_000,
      modeledFarAreaSqm: 0,
      constructedGrossAreaSqm: 0,
      estimatedSellableAreaSqm: 0,
      sellableEfficiencyRatio: 0.7,
      footprintAreaSqm: 0,
      groundOpenSpaceSqm: 2000,
      groundOpenSpaceRatioPct: 100,
      osrAgainstFarPct: null,
    },
    viable: true,
  };
}

function rule(rules: RuleEvaluation[], id: string): RuleEvaluation {
  const found = rules.find((r) => r.id === id);
  if (!found) throw new Error(`missing rule ${id}`);
  return found;
}

function evaluate(
  metrics: SiteMetrics,
  inputs: SiteLegalInputs,
  overrides?: RuleOverrides,
): RuleEvaluation[] {
  return evaluateConceptRules(stubConcept(), metrics, inputs, overrides);
}

function presetInputs(
  preset: PresetParcel,
  overrides: Partial<SiteLegalInputs> = {},
): SiteLegalInputs {
  return baseInputs({
    parcelWgs84: preset.ring,
    frontageEdgeIndices: preset.frontageEdgeIndices,
    roadName: preset.roadName,
    roadWidthM: preset.defaultRoadWidthM,
    roadWidthVerified: preset.roadWidthVerified,
    cadastralVerified: preset.cadastralVerified,
    roadContinuityVerified: null,
    fireCorridorWidthM: null,
    ...overrides,
  });
}

function allPlayEvaluations(snapshot: ReturnType<typeof compileFeasibility>) {
  return [snapshot.concepts.playA, snapshot.concepts.playB, snapshot.concepts.playC];
}

function expectLedgerConservation(snapshot: ReturnType<typeof compileFeasibility>): void {
  for (const play of allPlayEvaluations(snapshot)) {
    const polygonSum = play.concept.floors.reduce(
      (sum, floor) => sum + polygonArea(floor.polygon),
      0,
    );
    expect(
      Math.abs(polygonSum - play.concept.ledger.modeledFarAreaSqm),
    ).toBeLessThanOrEqual(0.01);
  }
}

// ---------------------------------------------------------------------------
// FIX-01-RECT-TOWER-12M
// ---------------------------------------------------------------------------

describe('FIX-01-RECT-TOWER-12M (Goldfish-recomputed)', () => {
  it('compiles 2,000 m², a 836 m² ground plate and a FAR-bound tower', () => {
    const snapshot = compileFeasibility(baseInputs(), 1);
    expect(snapshot.plotAreaSqm).toBeCloseTo(2000, 1);
    expect(snapshot.plotAreaSqWah).toBeCloseTo(500, 1);
    expect(snapshot.frontageLengthM).toBeCloseTo(50, 1);
    expect(snapshot.envelopes.playA.groundPlateAreaSqm).toBeCloseTo(836, 1);
    expect(snapshot.envelopes.playA.maxFarAreaSqm).toBeCloseTo(14_000, 0);
    expect(snapshot.concepts.playA.concept.ledger.modeledFarAreaSqm).toBeLessThanOrEqual(
      14_000 + 1e-6,
    );
    // The last floor is polygon-trimmed to the cap, so it lands just under it.
    expect(snapshot.concepts.playA.concept.ledger.modeledFarAreaSqm).toBeGreaterThan(13_990);
    expect(snapshot.concepts.playA.concept.floorCount).toBe(17);
    expect(snapshot.concepts.playA.concept.totalHeightM).toBeCloseTo(54.4, 5);

    const rules = snapshot.concepts.playA.rules;
    expect(rule(rules, 'MR33-ROAD-10').verdict).toBe('SATISFIED');
    expect(rule(rules, 'R-FAR-01').verdict).toBe('SATISFIED');
    expect(rule(rules, 'R-FAR-01').bindingStatus).toBe('BINDING');
    expect(snapshot.concepts.playA.bindingRules).toContain('R-FAR-01');

    // Raw residual 1,164 m² = 58.2% of land, comfortably above 30%.
    expect(snapshot.concepts.playA.concept.ledger.groundOpenSpaceSqm).toBeCloseTo(1164, 1);
  });

  it('flips R-OSR-PERM from SATISFIED to VIOLATED when the fire ring is impermeable', () => {
    const metrics = baseMetrics({
      plotAreaSqm: 2000,
      totalFloorAreaSqm: 14_000,
      largestFloorAreaSqm: 836,
      footprintAreaSqm: 836,
      qualifyingOpenSpaceSqm: 1164,
      fireRingAreaSqm: 864,
      buildingHeightM: 54.4,
      floorCount: 17,
      frontSetbackAtTopM: 15.2,
    });

    const permeable = evaluate(metrics, baseInputs({ permeableFireSurface: true }));
    expect(rule(permeable, 'R-OSR-PERM').verdict).toBe('SATISFIED');
    expect(rule(permeable, 'R-OSR-PERM').actualValueText).toContain('1164');

    const impermeable = evaluate(metrics, baseInputs({ permeableFireSurface: false }));
    expect(rule(impermeable, 'R-OSR-PERM').verdict).toBe('VIOLATED');
    // 1,164 - 864 = 300 m² permeable vs 582 m² required.
    expect(rule(impermeable, 'R-OSR-PERM').actualValueText).toContain('300');
    expect(rule(impermeable, 'R-OSR-PERM').requiredValueText).toContain('582');
  });
});

// ---------------------------------------------------------------------------
// FIX-02-RECT-LOWRISE-6M5
// ---------------------------------------------------------------------------

describe('FIX-02-RECT-LOWRISE-6M5 (Goldfish-recomputed)', () => {
  const snapshot = compileFeasibility(baseInputs({ roadWidthM: 6.5 }), 2);

  it('marks Play A Tower VIOLATED on MR33-ROAD-10 at 6.5 m ROW', () => {
    expect(snapshot.concepts.playA.overallVerdict).toBe('VIOLATED');
    expect(rule(snapshot.concepts.playA.rules, 'MR33-ROAD-10').verdict).toBe('VIOLATED');
  });

  it('keeps Play B below both MR 33 triggers so every MR33 rule is NOT_APPLICABLE', () => {
    const playB = snapshot.concepts.playB;
    expect(playB.concept.totalHeightM).toBeLessThan(23);
    expect(playB.concept.ledger.modeledFarAreaSqm).toBeLessThan(10_000);
    for (const r of playB.rules.filter((entry) => entry.id.startsWith('MR33-'))) {
      expect(r.verdict).toBe('NOT_APPLICABLE');
    }
    expect(playB.overallVerdict).toBe('SATISFIED');
  });

  it('matches 1,100 m² plate, 7 storeys / 7,700 m² and the 900 m² residual', () => {
    const playB = snapshot.concepts.playB;
    expect(snapshot.envelopes.playB.groundPlateAreaSqm).toBeCloseTo(1100, 1);
    expect(playB.concept.floorCount).toBe(7);
    expect(playB.concept.ledger.modeledFarAreaSqm).toBeCloseTo(7700, 1);
    expect(playB.concept.ledger.groundOpenSpaceSqm).toBeCloseTo(900, 1);
  });

  it('satisfies all four open-space denominators and makes BMA-FRONT binding', () => {
    const rules = snapshot.concepts.playB.rules;
    for (const id of ['BMA-OS-30', 'MR55-OS-30', 'R-OSR-01', 'R-OSR-PERM']) {
      expect(rule(rules, id).verdict).toBe('SATISFIED');
    }
    expect(rule(rules, 'BMA-FRONT-6-12').verdict).toBe('SATISFIED');
    expect(rule(rules, 'BMA-FRONT-6-12').bindingStatus).toBe('BINDING');
    expect(rule(rules, 'MR33-HR-DEF').bindingStatus).toBe('BINDING');
    expect(snapshot.envelopes.playB.setbacks.roadSetbackM).toBeCloseTo(2.75, 9);
    expect(snapshot.envelopes.playB.setbacks.slopedAtTopM).toBeCloseTo(4, 9);
  });
});

// ---------------------------------------------------------------------------
// FIX-03-HEIGHT-XL-BOUNDARY
// ---------------------------------------------------------------------------

describe('FIX-03-HEIGHT-XL-BOUNDARY (Goldfish-recomputed)', () => {
  function roadVerdictAt(heightM: number, totalAreaSqm: number): string {
    const metrics = baseMetrics({
      buildingHeightM: heightM,
      totalFloorAreaSqm: totalAreaSqm,
      largestFloorAreaSqm: Math.min(totalAreaSqm, 1000),
    });
    return rule(evaluate(metrics, baseInputs({ roadWidthM: 6.5 })), 'MR33-ROAD-10').verdict;
  }

  it('height triplet 22.99 / 23.00 / 23.01 → NA / VIOLATED / VIOLATED', () => {
    expect(roadVerdictAt(22.99, 5000)).toBe('NOT_APPLICABLE');
    expect(roadVerdictAt(23.0, 5000)).toBe('VIOLATED');
    expect(roadVerdictAt(23.01, 5000)).toBe('VIOLATED');
  });

  it('extra-large triplet 9,999.99 / 10,000.00 / 10,000.01 at H=21 → NA / VIOLATED / VIOLATED', () => {
    expect(roadVerdictAt(21, 9999.99)).toBe('NOT_APPLICABLE');
    expect(roadVerdictAt(21, 10_000)).toBe('VIOLATED');
    expect(roadVerdictAt(21, 10_000.01)).toBe('VIOLATED');
  });
});

// ---------------------------------------------------------------------------
// FIX-04-ROAD-BOUNDARY
// ---------------------------------------------------------------------------

describe('FIX-04-ROAD-BOUNDARY (Goldfish-recomputed)', () => {
  function roadRuleAt(
    roadWidthM: number,
    totalAreaSqm: number,
    corridorM: number | null = 12,
    continuity: boolean | null = true,
  ): RuleEvaluation[] {
    const metrics = baseMetrics({
      buildingHeightM: 30,
      totalFloorAreaSqm: totalAreaSqm,
      largestFloorAreaSqm: Math.min(totalAreaSqm, 1000),
    });
    return evaluate(
      metrics,
      baseInputs({
        roadWidthM,
        fireCorridorWidthM: corridorM,
        roadContinuityVerified: continuity,
      }),
    );
  }

  it('10 m ROW boundary: 9.99 VIOLATED, 10.00/10.01 SATISFIED', () => {
    expect(rule(roadRuleAt(9.99, 12_000), 'MR33-ROAD-10').verdict).toBe('VIOLATED');
    expect(rule(roadRuleAt(10.0, 12_000), 'MR33-ROAD-10').verdict).toBe('SATISFIED');
    expect(rule(roadRuleAt(10.01, 12_000), 'MR33-ROAD-10').verdict).toBe('SATISFIED');
  });

  it('30,000 m² stays in the 10 m tier; 30,000.01 m² flips to the 18 m tier', () => {
    const atCap = roadRuleAt(10.0, 30_000);
    expect(rule(atCap, 'MR33-ROAD-10').verdict).toBe('SATISFIED');
    expect(rule(atCap, 'MR33-ROAD-18').verdict).toBe('NOT_APPLICABLE');

    const overCap = roadRuleAt(17.99, 30_000.01);
    expect(rule(overCap, 'MR33-ROAD-10').verdict).toBe('NOT_APPLICABLE');
    expect(rule(overCap, 'MR33-ROAD-18').verdict).toBe('VIOLATED');
    expect(rule(roadRuleAt(18.0, 30_000.01), 'MR33-ROAD-18').verdict).toBe('SATISFIED');
    expect(rule(roadRuleAt(18.01, 30_000.01), 'MR33-ROAD-18').verdict).toBe('SATISFIED');
  });

  it('tiers on mr33Area: 30,000 m² total with a 30,000.01 m² floor needs the 18 m ROW', () => {
    const rules = evaluate(
      baseMetrics({
        totalFloorAreaSqm: 30_000,
        largestFloorAreaSqm: 1000,
        mr33StatutoryAreaSqm: 30_000.01,
      }),
      baseInputs({ roadWidthM: 10, roadWidthVerified: true, roadContinuityVerified: true }),
    );
    expect(rule(rules, 'MR33-ROAD-10').verdict).toBe('NOT_APPLICABLE');
    expect(rule(rules, 'MR33-ROAD-18').verdict).toBe('VIOLATED');
  });

  it('a proven < 12 m corridor yields VIOLATED even when continuity is unknown', () => {
    const rules = roadRuleAt(10.0, 12_000, 11.99, null);
    expect(rule(rules, 'MR33-ROAD-10').verdict).toBe('VIOLATED');
  });

  it('MR55 road bands at 5.99 / 6.00 / 9.99 / 10.00 / 20.00 / 20.01 m', () => {
    const expected: Array<[number, number]> = [
      [5.99, 3.005],
      [6.0, 3.0],
      [9.99, 1.005],
      [10.0, 1.0],
      [20.0, 2.0],
      [20.01, 2.0],
    ];
    for (const [width, value] of expected) {
      expect(computeRoadSetbackMr55(width, 21, 7)).toBeCloseTo(value, 9);
    }
    // 1:2 plane at 21 m over a 6.5 m road.
    expect(computeSlopedSetbackMr55(21, 6.5)).toBeCloseTo(4, 9);
  });
});

// ---------------------------------------------------------------------------
// FIX-05-SW38-INDETERMINATE
// ---------------------------------------------------------------------------

const SW38_RING: LngLat[] = [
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
];

function sw38Inputs(): SiteLegalInputs {
  return baseInputs({
    parcelWgs84: SW38_RING,
    frontageEdgeIndices: [10, 11],
    roadName: 'ซอยแสงชัย',
    roadWidthM: 6.5,
    roadWidthVerified: false,
    roadContinuityVerified: null,
    fireCorridorWidthM: null,
    cadastralVerified: false,
  });
}

describe('FIX-05-SW38-INDETERMINATE (Goldfish-recomputed)', () => {
  it('compiles the real 12-vertex SW38 ring to ~2,572.2 m² with a clean evalId', () => {
    const snapshot = compileFeasibility(sw38Inputs(), 3);
    expect(snapshot.parcelLocal).toHaveLength(12);
    expect(Math.abs(snapshot.plotAreaSqm - 2572.2) / 2572.2).toBeLessThan(0.002);
    expect(Math.abs(snapshot.perimeterM - 261.64) / 261.64).toBeLessThan(0.001);
    expect(snapshot.frontageLengthM).toBeCloseTo(28.1, 1);
    expect(snapshot.evalId).toMatch(/^eval-3-[0-9a-f]{8}$/);
    expect(snapshot.geometryDiagnostic.valid).toBe(true);
    expect(snapshot.geometryDiagnostic.selfIntersecting).toBe(false);
    expect(snapshot.activePlanLabel).toContain('2556');
    expect(snapshot.activePlanLabel).toContain('4th Revision Draft Excluded');
  });

  it('is deterministic for identical inputs and differs per eval counter', () => {
    const a = compileFeasibility(sw38Inputs(), 3);
    const b = compileFeasibility(sw38Inputs(), 3);
    const c = compileFeasibility(sw38Inputs(), 4);
    expect(a.evalId).toBe(b.evalId);
    expect(a.evalId).not.toBe(c.evalId);
  });

  it('never silently SATISFIES ROW- or cadastral-dependent rules', () => {
    const snapshot = compileFeasibility(sw38Inputs(), 3);
    const affected = [
      'R-FAR-01',
      'R-OSR-01',
      'R-OSR-PERM',
      'BMA-OS-30',
      'MR55-OS-30',
      'MR55-ROAD-CAT',
      'MR55-SLOPE-12',
    ];
    for (const play of [snapshot.concepts.playA, snapshot.concepts.playB]) {
      for (const id of affected) {
        const verdict = rule(play.rules, id).verdict;
        expect(verdict).not.toBe('SATISFIED');
        expect(verdict).toBe('INDETERMINATE');
      }
      expect(play.overallVerdict).toBe('INDETERMINATE');
    }
  });
});

// ---------------------------------------------------------------------------
// Wave 2: polygon-vs-ledger, split components, hard stops
// ---------------------------------------------------------------------------

describe('polygon-to-ledger conservation across every play', () => {
  it('conserves exact polygon area for FIX-01 and FIX-02', () => {
    expectLedgerConservation(compileFeasibility(baseInputs(), 1));
    expectLedgerConservation(compileFeasibility(baseInputs({ roadWidthM: 6.5 }), 2));
  });

  it('conserves area on the real SW38 preset and keeps Play B/C under 10,000 m²', () => {
    const snapshot = compileFeasibility(presetInputs(SW38_PLACE_PRESET), 3);
    expectLedgerConservation(snapshot);
    for (const play of [snapshot.concepts.playB, snapshot.concepts.playC]) {
      const polygonSum = play.concept.floors.reduce(
        (sum, floor) => sum + polygonArea(floor.polygon),
        0,
      );
      expect(polygonSum).toBeLessThan(10_000);
    }
  });

  it('conserves area on the Sukhumvit L-shaped preset with a >= 10-floor tower', () => {
    const snapshot = compileFeasibility(presetInputs(SUKHUMVIT_12M_TOWER_PRESET), 4);
    expectLedgerConservation(snapshot);
    expect(snapshot.concepts.playA.concept.viable).toBe(true);
    expect(snapshot.concepts.playA.concept.floorCount).toBeGreaterThanOrEqual(10);
    expect(snapshot.concepts.playB.concept.viable).toBe(true);
    expect(snapshot.concepts.playC.concept.viable).toBe(true);
  });
});

describe('self-intersection hard stop', () => {
  it('returns zero floors on Play A, B and C for a bowtie parcel', () => {
    const bowtie = projection.ringToLngLat([
      [0, 0],
      [50, 50],
      [50, 0],
      [0, 50],
    ]);
    const snapshot = compileFeasibility(
      baseInputs({ parcelWgs84: bowtie, frontageEdgeIndices: [0] }),
      5,
    );
    expect(snapshot.geometryDiagnostic.selfIntersecting).toBe(true);
    for (const play of allPlayEvaluations(snapshot)) {
      expect(play.concept.viable).toBe(false);
      expect(play.concept.floorCount).toBe(0);
      expect(play.concept.floors).toHaveLength(0);
      expect(play.concept.totalHeightM).toBe(0);
      expect(play.concept.unviableReason).toMatch(/self-intersect/i);
    }
    expect(snapshot.envelopes.playA.slices).toHaveLength(0);
    expect(snapshot.envelopes.playB.slices).toHaveLength(0);
    expect(snapshot.envelopes.playC.slices).toHaveLength(0);
  });
});

describe('no-frontage honesty', () => {
  const ROAD_DEPENDENT = [
    'MR33-ROAD-10',
    'MR33-ROAD-18',
    'MR55-ROAD-CAT',
    'MR55-SLOPE-12',
    'BMA-FRONT-6-12',
  ];

  it('never reports SATISFIED on road-dependent rules without a frontage edge', () => {
    const snapshot = compileFeasibility(
      baseInputs({ frontageEdgeIndices: [], roadWidthM: 12 }),
      6,
    );
    for (const play of allPlayEvaluations(snapshot)) {
      for (const id of ROAD_DEPENDENT) {
        expect(rule(play.rules, id).verdict).not.toBe('SATISFIED');
      }
    }
    expect(rule(snapshot.concepts.playA.rules, 'MR33-ROAD-10').verdict).toBe(
      'INDETERMINATE',
    );
    expect(rule(snapshot.concepts.playA.rules, 'MR55-ROAD-CAT').verdict).toBe(
      'INDETERMINATE',
    );
    expect(rule(snapshot.concepts.playA.rules, 'MR55-SLOPE-12').verdict).toBe(
      'INDETERMINATE',
    );
  });
});

describe('frontage and front-strip edge cases', () => {
  it('gives a 3-storey 9.0 m building a 6 m front strip, not 12 m', () => {
    const rules = evaluate(
      baseMetrics({ floorCount: 3, buildingHeightM: 9, frontSetbackM: 6 }),
      baseInputs(),
    );
    const front = rule(rules, 'BMA-FRONT-6-12');
    expect(front.verdict).toBe('SATISFIED');
    expect(front.requiredValueText).toContain('6.00 m');
    expect(front.requiredValueText).not.toContain('12.00 m');
  });

  it('fails MR 33 frontage when 7 m + 7 m spans two sides (max single 7 m)', () => {
    const rules = evaluate(
      baseMetrics({
        buildingHeightM: 30,
        totalFloorAreaSqm: 12_000,
        frontageLengthM: 14,
        maxSingleFrontageM: 7,
        hasFrontage: true,
      }),
      baseInputs({ roadWidthM: 12 }),
    );
    const road10 = rule(rules, 'MR33-ROAD-10');
    expect(road10.verdict).toBe('VIOLATED');
    expect(road10.actualValueText).toContain('7.00 m');
  });
});

// ---------------------------------------------------------------------------
// Legal mutation tests
// ---------------------------------------------------------------------------

describe('legal mutation tests (off-by-one comparator flips)', () => {
  const areaAtRoadFail = (overrides?: RuleOverrides) => {
    const metrics = baseMetrics({
      buildingHeightM: 23.0,
      totalFloorAreaSqm: 5000,
      largestFloorAreaSqm: 1000,
    });
    return rule(
      evaluate(metrics, baseInputs({ roadWidthM: 6.5 }), overrides),
      'MR33-ROAD-10',
    );
  };

  it('mutating highRiseThreshold 23.00 → 23.01 hides the MR33 trigger at H=23.00', () => {
    expect(areaAtRoadFail().verdict).toBe('VIOLATED');
    expect(areaAtRoadFail({ highRiseThresholdM: 23.01 }).verdict).toBe('NOT_APPLICABLE');
  });

  it('mutating farCap 7.0 → 7.5 turns FAR 7.25 from VIOLATED into SATISFIED', () => {
    const metrics = baseMetrics({ totalFloorAreaSqm: 14_500, plotAreaSqm: 2000 });
    expect(rule(evaluate(metrics, baseInputs()), 'R-FAR-01').verdict).toBe('VIOLATED');
    expect(
      rule(evaluate(metrics, baseInputs(), { farCap: 7.5 }), 'R-FAR-01').verdict,
    ).toBe('SATISFIED');
  });

  it('mutating osrMin 0.045 → 0.04 turns OSR 4.4% from VIOLATED into SATISFIED', () => {
    const metrics = baseMetrics({
      totalFloorAreaSqm: 10_000,
      qualifyingOpenSpaceSqm: 440,
      buildingHeightM: 10,
      floorCount: 3,
    });
    expect(rule(evaluate(metrics, baseInputs()), 'R-OSR-01').verdict).toBe('VIOLATED');
    expect(
      rule(evaluate(metrics, baseInputs(), { osrMin: 0.04 }), 'R-OSR-01').verdict,
    ).toBe('SATISFIED');
  });

  it('mutating xlThreshold 10,000 → 10,001 hides the XL trigger at 10,000.5 m²', () => {
    const metrics = baseMetrics({
      buildingHeightM: 21,
      totalFloorAreaSqm: 10_000.5,
      largestFloorAreaSqm: 1000,
    });
    const base = rule(evaluate(metrics, baseInputs({ roadWidthM: 6.5 })), 'MR33-ROAD-10');
    const mutated = rule(
      evaluate(metrics, baseInputs({ roadWidthM: 6.5 }), { xlThresholdSqm: 10_001 }),
      'MR33-ROAD-10',
    );
    expect(base.verdict).toBe('VIOLATED');
    expect(mutated.verdict).toBe('NOT_APPLICABLE');
  });

  it('catches every >= vs > off-by-one at the locked boundaries', () => {
    const far = (area: number) =>
      rule(evaluate(baseMetrics({ totalFloorAreaSqm: area }), baseInputs()), 'R-FAR-01').verdict;
    expect(far(14_000)).toBe('SATISFIED');
    expect(far(14_000.01)).toBe('VIOLATED');

    const osr = (open: number) =>
      rule(
        evaluate(
          baseMetrics({ totalFloorAreaSqm: 10_000, qualifyingOpenSpaceSqm: open }),
          baseInputs(),
        ),
        'R-OSR-01',
      ).verdict;
    expect(osr(450)).toBe('SATISFIED');
    expect(osr(449.99)).toBe('VIOLATED');

    const height = (h: number) => {
      const metrics = baseMetrics({ buildingHeightM: h, totalFloorAreaSqm: 5000 });
      return rule(evaluate(metrics, baseInputs({ roadWidthM: 6.5 })), 'MR33-ROAD-10').verdict;
    };
    expect(height(22.999)).toBe('NOT_APPLICABLE');
    expect(height(23.0)).toBe('VIOLATED');

    const xl = (area: number) => {
      const metrics = baseMetrics({
        buildingHeightM: 21,
        totalFloorAreaSqm: area,
        largestFloorAreaSqm: 1000,
      });
      return rule(evaluate(metrics, baseInputs({ roadWidthM: 6.5 })), 'MR33-ROAD-10').verdict;
    };
    expect(xl(9999.999)).toBe('NOT_APPLICABLE');
    expect(xl(10_000)).toBe('VIOLATED');
  });

  it('catches an OSR denominator swap from total floor area to plot area', () => {
    const base = baseMetrics({
      plotAreaSqm: 10_000,
      totalFloorAreaSqm: 2_000,
      qualifyingOpenSpaceSqm: 100,
    });
    expect(rule(evaluate(base, baseInputs()), 'R-OSR-01').verdict).toBe('SATISFIED');

    // Changing the plot area must not move OSR: the denominator is floor area.
    const plotChanged = baseMetrics({
      plotAreaSqm: 1_000,
      totalFloorAreaSqm: 2_000,
      qualifyingOpenSpaceSqm: 100,
    });
    expect(rule(evaluate(plotChanged, baseInputs()), 'R-OSR-01').verdict).toBe(
      'SATISFIED',
    );

    // Swapping in the plot area as denominator turns 5% into 1% → VIOLATED.
    const swapped = baseMetrics({
      plotAreaSqm: 10_000,
      totalFloorAreaSqm: 10_000,
      qualifyingOpenSpaceSqm: 100,
    });
    expect(rule(evaluate(swapped, baseInputs()), 'R-OSR-01').verdict).toBe('VIOLATED');
  });

  it('removes the MR 33 road trigger just below 23 m / 10,000 m²', () => {
    const metrics = baseMetrics({
      buildingHeightM: 23,
      totalFloorAreaSqm: 5_000,
      largestFloorAreaSqm: 1_000,
    });
    expect(
      rule(evaluate(metrics, baseInputs({ roadWidthM: 6.5 })), 'MR33-ROAD-10').verdict,
    ).toBe('VIOLATED');
    expect(
      rule(
        evaluate({ ...metrics, buildingHeightM: 22.99 }, baseInputs({ roadWidthM: 6.5 })),
        'MR33-ROAD-10',
      ).verdict,
    ).toBe('NOT_APPLICABLE');
  });

  it('removes the 1:2 sloped plane when the road is wide enough', () => {
    const metrics = baseMetrics({
      buildingHeightM: 21,
      floorCount: 7,
      frontSetbackAtTopM: 3.99,
    });
    expect(
      rule(
        evaluate(metrics, baseInputs({ roadWidthM: 6.5, roadWidthVerified: true })),
        'MR55-SLOPE-12',
      ).verdict,
    ).toBe('VIOLATED');
    expect(
      rule(
        evaluate(
          { ...metrics, frontSetbackAtTopM: 4 },
          baseInputs({ roadWidthM: 6.5, roadWidthVerified: true }),
        ),
        'MR55-SLOPE-12',
      ).verdict,
    ).toBe('SATISFIED');
    // At a 20 m road the plane requires 0 m, so it is effectively removed.
    expect(
      rule(
        evaluate(metrics, baseInputs({ roadWidthM: 20, roadWidthVerified: true })),
        'MR55-SLOPE-12',
      ).verdict,
    ).toBe('SATISFIED');
  });
});

// ---------------------------------------------------------------------------
// Hostile-review engine regressions
// ---------------------------------------------------------------------------

describe('hostile-review engine regressions', () => {
  it('counts zero fitting designs when the plot has no frontage', () => {
    const snapshot = compileFeasibility(
      baseInputs({ frontageEdgeIndices: [], roadWidthM: 12 }),
      7,
    );
    expect(snapshot.fittingScenarioPlayIds).toHaveLength(0);
    for (const play of allPlayEvaluations(snapshot)) {
      expect(play.scenarioVerdict).not.toBe('SATISFIED');
    }
  });

  it('separates statutory zone FAR (7.0:1) from achieved FAR and the strategy cap', () => {
    const snapshot = compileFeasibility(baseInputs(), 1);
    const playB = snapshot.concepts.playB;
    expect(playB.statutoryBaseFarRatio).toBe(7.0);
    expect(playB.statutoryZoneFarAreaSqm).toBeCloseTo(snapshot.plotAreaSqm * 7, 6);
    expect(playB.achievedFarRatio).toBeCloseTo(
      playB.concept.ledger.modeledFarAreaSqm / snapshot.plotAreaSqm,
      9,
    );
    // Play B is capped at 9,999 m², not at the 7.0:1 zone base.
    expect(playB.strategyCapFarAreaSqm).toBe(9999);
    expect(playB.strategyCapFarAreaSqm).not.toBe(playB.statutoryZoneFarAreaSqm);
  });

  it('points every MR 33 rule URL directly at the Royal Gazette ASA PDF', () => {
    const snapshot = compileFeasibility(baseInputs(), 1);
    const mr33Rules = snapshot.concepts.playA.rules.filter((r) =>
      r.id.startsWith('MR33-'),
    );
    expect(mr33Rules.length).toBeGreaterThan(0);
    for (const r of mr33Rules) {
      expect(r.url).toBe('https://download.asa.or.th/03media/04law/cba/mr/mr35-33-upd69.pdf');
    }
  });
});

describe('assumed zone honesty', () => {
  it('marks R-USE-01 INDETERMINATE while the scenario stays SATISFIED when the zone is assumed', () => {
    const snapshot = compileFeasibility(baseInputs({ zoneVerified: false }), 8);
    const play = snapshot.concepts.playA;
    const use = rule(play.rules, 'R-USE-01');
    expect(use.verdict).toBe('INDETERMINATE');
    expect(use.evidenceStatus).toBe('INDETERMINATE');
    expect(play.scenarioVerdict).toBe('SATISFIED');
  });
});
