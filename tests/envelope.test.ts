import { describe, expect, it } from 'vitest';
import {
  computeAllowableEnvelope,
  generateConceptDesign,
  getEnvelopePolygonsAtHeight,
  getEnvelopePolygonsForInterval,
  isPolygonContainedIn,
  polygonArea,
  type ConceptSpec,
  type EnvelopeRuleInput,
  type Polygon2D,
  type Ring2D,
} from '../src/engine';

const RECT_40x30: Ring2D = [
  [0, 0],
  [40, 0],
  [40, 30],
  [0, 30],
];

const L_SHAPE: Ring2D = [
  [0, 0],
  [40, 0],
  [40, 15],
  [20, 15],
  [20, 35],
  [0, 35],
];

const U_SHAPE: Ring2D = [
  [0, 0],
  [40, 0],
  [40, 30],
  [30, 30],
  [30, 10],
  [10, 10],
  [10, 30],
  [0, 30],
];

function ruleInput(parcelLocal: Ring2D, overrides: Partial<EnvelopeRuleInput> = {}): EnvelopeRuleInput {
  return {
    parcelLocal,
    frontageEdgeIndices: [0],
    frontSetbackM: 2,
    sideRearSetbackM: 1.5,
    maxHeightM: 30,
    slopedPlane: { frontageEdgeIndices: [0], roadWidthM: 6, slopeRatio: 2 },
    heightBands: [
      { minZ: 0, maxZ: 10, frontSetbackM: 1, sideRearSetbackM: 1 },
      { minZ: 10, maxZ: 30, frontSetbackM: 3, sideRearSetbackM: 2.5 },
    ],
    ...overrides,
  };
}

function conceptSpec(
  id: string,
  parcelLocal: Ring2D,
  overrides: Partial<ConceptSpec> = {},
): ConceptSpec {
  return {
    id,
    name: `Concept ${id}`,
    strategyTag: 'test',
    summary: 'Layer 3 containment fixture',
    envelopeInput: ruleInput(parcelLocal),
    maxFarAreaSqm: 1200,
    minOpenSpaceRatioOfPlot: 0.25,
    minOsrOfFar: 0.3,
    floorToFloorM: 3,
    podiumFloors: 2,
    towerExtraInsetM: 1,
    sellableEfficiencyRatio: 0.8,
    minViablePlateSqm: 2,
    kind: 'tower',
    ...overrides,
  };
}

function largestPolygon(polygons: Polygon2D[]): Polygon2D {
  expect(polygons.length).toBeGreaterThan(0);
  return polygons.reduce((best, poly) => (polygonArea(poly) > polygonArea(best) ? poly : best));
}

const conceptCache = new Map<string, ReturnType<typeof generateConceptDesign>>();

function cachedConcept(label: string, ring: Ring2D) {
  const cached = conceptCache.get(label);
  if (cached) return cached;
  const concept = generateConceptDesign(conceptSpec(label, ring));
  conceptCache.set(label, concept);
  return concept;
}

const PLOTS: Array<[string, Ring2D]> = [
  ['rectangular', RECT_40x30],
  ['L-shaped concave', L_SHAPE],
  ['U-shaped concave', U_SHAPE],
];

describe('allowable envelope slicer', () => {
  for (const [label, ring] of PLOTS) {
    it(`slices a ${label} plot under a 1:2 sloped plane`, () => {
      const result = computeAllowableEnvelope(ruleInput(ring));
      expect(result.collapsed).toBe(false);
      expect(result.slices.length).toBeGreaterThan(1);
      expect(result.maxAchievableHeightM).toBeGreaterThan(0);
      expect(result.maxAchievableHeightM).toBeLessThanOrEqual(30);
      expect(result.maxEnvelopeVolumeM3).toBeGreaterThan(0);
      expect(Number.isFinite(result.maxEnvelopeVolumeM3)).toBe(true);

      let previousArea = Infinity;
      for (const slice of result.slices) {
        expect(slice.zMax).toBeGreaterThan(slice.zMin);
        expect(slice.areaSqm).toBeGreaterThanOrEqual(1e-2);
        expect(slice.areaSqm).toBeLessThanOrEqual(previousArea + 1e-6);
        previousArea = slice.areaSqm;
        for (const polygon of slice.polygons) {
          for (const point of polygon.outer) {
            expect(Number.isFinite(point[0])).toBe(true);
            expect(Number.isFinite(point[1])).toBe(true);
          }
        }
      }
    });

    it(`exposes the ground footprint at z = 0 for the ${label} plot`, () => {
      const input = ruleInput(ring);
      const atZero = getEnvelopePolygonsAtHeight(input, 0);
      const result = computeAllowableEnvelope(input);
      const zeroArea = atZero.reduce((sum, poly) => sum + polygonArea(poly), 0);
      expect(zeroArea).toBeCloseTo(result.buildableAreaSqm, 8);
    });
  }

  it('is monotone: tighter setbacks and lower height never grow the envelope', () => {
    const base = computeAllowableEnvelope(ruleInput(RECT_40x30));
    const tighter = computeAllowableEnvelope(
      ruleInput(RECT_40x30, {
        frontSetbackM: 4,
        sideRearSetbackM: 3.5,
        maxHeightM: 24,
      }),
    );
    expect(tighter.maxEnvelopeVolumeM3).toBeLessThanOrEqual(base.maxEnvelopeVolumeM3 + 1e-6);
    expect(tighter.maxAchievableHeightM).toBeLessThanOrEqual(base.maxAchievableHeightM + 1e-9);
  });

  it('produces the same envelope for a split frontage and a CW ring', () => {
    const rect50: Ring2D = [
      [0, 0],
      [50, 0],
      [50, 40],
      [0, 40],
    ];
    const split: Ring2D = [
      [0, 0],
      [25, 0],
      [50, 0],
      [50, 40],
      [0, 40],
    ];
    const base = computeAllowableEnvelope(
      ruleInput(rect50, {
        frontageEdgeIndices: [0],
        slopedPlane: { frontageEdgeIndices: [0], roadWidthM: 6, slopeRatio: 2 },
      }),
    );
    const splitResult = computeAllowableEnvelope(
      ruleInput(split, {
        frontageEdgeIndices: [0, 1],
        slopedPlane: { frontageEdgeIndices: [0, 1], roadWidthM: 6, slopeRatio: 2 },
      }),
    );
    expect(Math.abs(base.maxEnvelopeVolumeM3 - splitResult.maxEnvelopeVolumeM3)).toBeLessThan(1e-4);
    expect(Math.abs(base.buildableAreaSqm - splitResult.buildableAreaSqm)).toBeLessThan(1e-4);

    const cw: Ring2D = [
      [0, 0],
      [0, 30],
      [40, 30],
      [40, 0],
    ];
    const cwResult = computeAllowableEnvelope(
      ruleInput(cw, {
        frontageEdgeIndices: [3],
        slopedPlane: { frontageEdgeIndices: [3], roadWidthM: 6, slopeRatio: 2 },
      }),
    );
    const ccwResult = computeAllowableEnvelope(ruleInput(RECT_40x30));
    expect(Math.abs(cwResult.maxEnvelopeVolumeM3 - ccwResult.maxEnvelopeVolumeM3)).toBeLessThan(1e-4);
  });

  it('intersects height bands over the full [zBase, zTop] interval', () => {
    const input = ruleInput(RECT_40x30, {
      slopedPlane: null,
      maxHeightM: 20,
      heightBands: [
        { minZ: 0, maxZ: 10, frontSetbackM: 1, sideRearSetbackM: 1 },
        { minZ: 4, maxZ: 5, frontSetbackM: 6, sideRearSetbackM: 6 },
      ],
    });
    const interval = getEnvelopePolygonsForInterval(input, 3, 6);
    const tight = getEnvelopePolygonsAtHeight(input, 4.5);
    expect(interval.length).toBeGreaterThan(0);
    expect(tight.length).toBeGreaterThan(0);

    const tightLargest = largestPolygon(tight);
    let overflow = 0;
    for (const poly of interval) {
      const check = isPolygonContainedIn(poly, tightLargest);
      overflow += check.overflowAreaSqm;
      expect(check.contained).toBe(true);
    }
    expect(overflow).toBeLessThanOrEqual(1e-3);
    const intervalArea = interval.reduce((sum, poly) => sum + polygonArea(poly), 0);
    expect(intervalArea).toBeLessThanOrEqual(polygonArea(tightLargest) + 1e-6);
  });

  it('never shrinks the envelope as the road widens', () => {
    const widths = [6.5, 10, 12, 18];
    let previousVolume = -Infinity;
    for (const roadWidthM of widths) {
      const result = computeAllowableEnvelope(
        ruleInput(RECT_40x30, {
          slopedPlane: { frontageEdgeIndices: [0], roadWidthM, slopeRatio: 2 },
        }),
      );
      expect(result.collapsed).toBe(false);
      expect(result.maxEnvelopeVolumeM3).toBeGreaterThanOrEqual(previousVolume - 1e-6);
      previousVolume = result.maxEnvelopeVolumeM3;
    }
  });

  it('collapses a sliver plot with explicit diagnostics and no NaNs', () => {
    const sliver: Ring2D = [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
    ];
    const result = computeAllowableEnvelope(
      ruleInput(sliver, {
        frontSetbackM: 10,
        sideRearSetbackM: 10,
        maxHeightM: 20,
        slopedPlane: null,
        heightBands: [],
      }),
    );
    expect(result.collapsed).toBe(true);
    expect(result.diagnostics.length).toBeGreaterThan(0);
    expect(result.maxEnvelopeVolumeM3).toBe(0);
    expect(Number.isNaN(result.buildableAreaSqm)).toBe(false);
  });
});

describe('concept massing + typed area ledger', () => {
  for (const [label, ring] of PLOTS) {
    it(`keeps every floor plate of the ${label} concept fully inside the envelope`, () => {
      const spec = conceptSpec(label, ring);
      const concept = cachedConcept(label, ring);
      expect(concept.viable).toBe(true);
      expect(concept.floorCount).toBeGreaterThan(0);

      for (const floor of concept.floors) {
        const envelopeAtRoof = largestPolygon(
          getEnvelopePolygonsAtHeight(spec.envelopeInput, floor.zTop),
        );
        const check = isPolygonContainedIn(floor.polygon, envelopeAtRoof);
        expect(check.contained, `floor ${floor.floorIndex} overflow ${check.overflowAreaSqm}`).toBe(
          true,
        );
        expect(Number.isNaN(floor.areaSqm)).toBe(false);
        expect(floor.areaSqm).toBeGreaterThan(0);
      }
    });

    it(`conserves area in the ${label} ledger`, () => {
      const spec = conceptSpec(label, ring);
      const concept = cachedConcept(label, ring);
      const summed = concept.floors.reduce((sum, floor) => sum + floor.areaSqm, 0);
      expect(Math.abs(summed - concept.ledger.modeledFarAreaSqm)).toBeLessThanOrEqual(0.01);
      expect(concept.ledger.modeledFarAreaSqm).toBeLessThanOrEqual(
        (spec.maxFarAreaSqm ?? Infinity) + 0.01,
      );
      expect(concept.ledger.plotAreaSqWah).toBeCloseTo(concept.ledger.plotAreaSqm / 4, 10);
      expect(concept.ledger.groundOpenSpaceSqm).toBeGreaterThanOrEqual(0);
      expect(concept.ledger.groundOpenSpaceRatioPct).toBeGreaterThanOrEqual(25 - 1e-6);
      if (spec.minOsrOfFar !== undefined) {
        expect(concept.ledger.osrAgainstFarPct).not.toBeNull();
        expect(concept.ledger.osrAgainstFarPct!).toBeGreaterThanOrEqual(
          spec.minOsrOfFar * 100 - 1e-6,
        );
      }
    });
  }

  it('never decreases GFA as the road widens', () => {
    const widths = [6.5, 10, 12, 18];
    let previousGfa = -Infinity;
    for (const roadWidthM of widths) {
      const concept = generateConceptDesign(
        conceptSpec(`road-${roadWidthM}`, RECT_40x30, {
          maxFarAreaSqm: null,
          minOpenSpaceRatioOfPlot: 0,
          minOsrOfFar: 0,
          towerExtraInsetM: 0,
          podiumFloors: 0,
          envelopeInput: ruleInput(RECT_40x30, {
            slopedPlane: { frontageEdgeIndices: [0], roadWidthM, slopeRatio: 2 },
          }),
        }),
      );
      expect(concept.viable).toBe(true);
      expect(concept.ledger.modeledFarAreaSqm).toBeGreaterThanOrEqual(previousGfa - 1e-6);
      previousGfa = concept.ledger.modeledFarAreaSqm;
    }
  });

  it('is monotone: lowering maxHeight never increases modeled FAR', () => {
    const tall = generateConceptDesign(conceptSpec('tall', RECT_40x30, { maxFarAreaSqm: null }));
    const short = generateConceptDesign(
      conceptSpec('short', RECT_40x30, {
        maxFarAreaSqm: null,
        envelopeInput: ruleInput(RECT_40x30, { maxHeightM: 15 }),
      }),
    );
    expect(tall.viable).toBe(true);
    expect(short.viable).toBe(true);
    expect(short.ledger.modeledFarAreaSqm).toBeLessThanOrEqual(
      tall.ledger.modeledFarAreaSqm + 1e-6,
    );
  });

  it('returns an explicit unviable result for a collapsing sliver', () => {
    const sliver: Ring2D = [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
    ];
    const concept = generateConceptDesign(
      conceptSpec('sliver', sliver, {
        envelopeInput: ruleInput(sliver, {
          frontSetbackM: 10,
          sideRearSetbackM: 10,
          maxHeightM: 20,
          slopedPlane: null,
          heightBands: [],
        }),
      }),
    );
    expect(concept.viable).toBe(false);
    expect(concept.floorCount).toBe(0);
    expect(concept.unviableReason).toBeTruthy();
    expect(Number.isNaN(concept.ledger.modeledFarAreaSqm)).toBe(false);
    expect(concept.ledger.modeledFarAreaSqm).toBe(0);
  });
});
