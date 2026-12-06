import { describe, expect, it } from 'vitest';
import { area as turfArea } from '@turf/area';
import {
  clipPolygonByHalfPlane,
  createLocalProjection,
  detectSelfIntersection,
  edgeLength,
  insetPolygonByEdgeDistances,
  intersectPolygonSets,
  isPolygonContainedIn,
  normalizeRing,
  normalizeRingWithFrontage,
  perimeter,
  polygonArea,
  signedArea,
  subtractPolygons,
  generateConceptDesign,
  type ConceptSpec,
  type LngLat,
  type Point2D,
  type Polygon2D,
  type Ring2D,
} from '../src/engine';

const RECT_40x30: Ring2D = [
  [0, 0],
  [40, 0],
  [40, 30],
  [0, 30],
];

function toPolygon(ring: Ring2D): Polygon2D {
  return { outer: normalizeRing(ring) };
}

function expectFiniteRing(ring: Ring2D): void {
  for (const p of ring) {
    expect(Number.isFinite(p[0])).toBe(true);
    expect(Number.isFinite(p[1])).toBe(true);
  }
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe('projection (WGS84 local tangent plane)', () => {
  const origin: LngLat = [100.569, 13.73];
  const projection = createLocalProjection(origin);

  it('round-trips a 50 m x 40 m parcel to well under 1e-6 m', () => {
    const local: Ring2D = [
      [0, 0],
      [50, 0],
      [50, 40],
      [0, 40],
    ];
    const lngLat = projection.ringToLngLat(local);
    const back = projection.ringToLocalMeters(lngLat);
    for (let i = 0; i < local.length; i++) {
      expect(edgeLength(local[i]!, back[i]!)).toBeLessThan(1e-6);
    }
  });

  it('matches @turf/area for a 50 m x 40 m Bangkok parcel', () => {
    const local: Ring2D = [
      [0, 0],
      [50, 0],
      [50, 40],
      [0, 40],
    ];
    const lngLat = projection.ringToLngLat(local);
    const closed: [number, number][] = [...lngLat, lngLat[0]!];
    const geodesicArea = turfArea({ type: 'Polygon', coordinates: [closed] });
    // @turf/area integrates on a sphere using the mean Earth radius, while
    // this projection is exact on the WGS84 ellipsoid (M and N at the origin).
    // At Bangkok their intrinsic difference is ~0.37%; the ellipsoidal planar
    // area is exactly 2000 m�, and turf agrees to well within 0.5%.
    expect(Math.abs(geodesicArea - 2000)).toBeLessThan(2000 * 0.005);
    expect(Math.abs(perimeter(local) - 180)).toBeLessThan(1e-9);
  });
});

describe('area, normalisation and topology', () => {
  it('computes signed and polygon areas with holes', () => {
    expect(signedArea(RECT_40x30)).toBeCloseTo(1200, 9);
    expect(signedArea([...RECT_40x30].reverse())).toBeCloseTo(-1200, 9);
    const holed: Polygon2D = {
      outer: RECT_40x30,
      holes: [
        [
          [10, 10],
          [20, 10],
          [20, 20],
          [10, 20],
        ],
      ],
    };
    expect(polygonArea(holed)).toBeCloseTo(1200 - 100, 9);
  });

  it('strips closing duplicates, consecutive duplicates and collinear vertices, enforcing CCW', () => {
    const messy: Ring2D = [
      [0, 0],
      [20, 0],
      [20, 0],
      [40, 0],
      [40, 30],
      [0, 30],
      [0, 0],
    ];
    const normalised = normalizeRing(messy);
    expect(normalised).toHaveLength(4);
    expect(signedArea(normalised)).toBeCloseTo(1200, 9);
    expect(signedArea(normalised)).toBeGreaterThan(0);
  });

  it('detects a self-intersecting bowtie but not a simple rectangle', () => {
    const bowtie: Ring2D = [
      [0, 0],
      [10, 10],
      [10, 0],
      [0, 10],
    ];
    expect(detectSelfIntersection(bowtie)).toBe(true);
    expect(detectSelfIntersection(RECT_40x30)).toBe(false);
  });

  it('computes edge lengths and perimeter', () => {
    expect(edgeLength([0, 0], [3, 4])).toBe(5);
    expect(perimeter(RECT_40x30)).toBeCloseTo(140, 9);
  });
});

describe('insetPolygonByEdgeDistances', () => {
  it('insets a 40 m x 30 m rectangle exactly: front=6, sides/rear=3 -> 34 m x 21 m = 714 m²', () => {
    const result = insetPolygonByEdgeDistances(RECT_40x30, [6, 3, 3, 3]);
    expect(result.collapsed).toBe(false);
    expect(result.largest).not.toBeNull();
    expect(polygonArea(result.largest!)).toBeCloseTo(714, 6);
    expect(result.totalAreaSqm).toBeCloseTo(714, 6);
  });

  it('handles concave L-shape, U-shape and C-shape without loss of containment', () => {
    const shapes: Ring2D[] = [
      [
        [0, 0],
        [20, 0],
        [20, 10],
        [10, 10],
        [10, 20],
        [0, 20],
      ],
      [
        [0, 0],
        [30, 0],
        [30, 30],
        [20, 30],
        [20, 10],
        [10, 10],
        [10, 30],
        [0, 30],
      ],
      [
        [0, 0],
        [30, 0],
        [30, 10],
        [10, 10],
        [10, 20],
        [30, 20],
        [30, 30],
        [0, 30],
      ],
    ];
    for (const shape of shapes) {
      const original = toPolygon(shape);
      const originalArea = polygonArea(original);
      const result = insetPolygonByEdgeDistances(shape, [1, 1.5, 1, 1.5, 1, 1.5, 1, 1.5]);
      expect(result.collapsed).toBe(false);
      expect(result.totalAreaSqm).toBeLessThanOrEqual(originalArea + 1e-9);
      for (const poly of result.polygons) {
        expectFiniteRing(poly.outer);
        expect(isPolygonContainedIn(poly, original).contained).toBe(true);
      }
    }
  });

  it('handles an acute spike (< 15°) without NaNs or throws', () => {
    const spike: Ring2D = [
      [0, 0],
      [40, 0],
      [40, 10],
      [22, 10],
      [20, 50],
      [18, 10],
      [0, 10],
    ];
    const result = insetPolygonByEdgeDistances(spike, [0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5]);
    expect(result.collapsed).toBe(false);
    for (const poly of result.polygons) {
      expectFiniteRing(poly.outer);
      for (const hole of poly.holes ?? []) expectFiniteRing(hole);
    }
  });

  it('collapses a thin sliver lot when setbacks exceed its width', () => {
    const sliver: Ring2D = [
      [0, 0],
      [10, 0],
      [10, 0.5],
      [0, 0.5],
    ];
    const result = insetPolygonByEdgeDistances(sliver, [1, 1, 1, 1]);
    expect(result.collapsed).toBe(true);
    expect(result.polygons).toHaveLength(0);
    expect(result.largest).toBeNull();
    expect(result.totalAreaSqm).toBe(0);
  });

  it('is invariant under winding reversal, start-vertex rotation and translation', () => {
    const distances = [6, 3, 4, 2];
    const reference = insetPolygonByEdgeDistances(RECT_40x30, distances).totalAreaSqm;
    expect(reference).toBeGreaterThan(0);

    // Reverse winding while keeping the first vertex: distances reverse too.
    const reversedRing: Ring2D = [RECT_40x30[0]!, ...[...RECT_40x30.slice(1)].reverse()];
    const reversed = insetPolygonByEdgeDistances(reversedRing, [...distances].reverse()).totalAreaSqm;

    // Rotate the start vertex (and the matching distance sequence).
    const k = 2;
    const rotatedRing: Ring2D = [...RECT_40x30.slice(k), ...RECT_40x30.slice(0, k)];
    const rotatedDistances = [...distances.slice(k), ...distances.slice(0, k)];
    const rotated = insetPolygonByEdgeDistances(rotatedRing, rotatedDistances).totalAreaSqm;

    // Translate in the local plane.
    const translatedRing: Ring2D = RECT_40x30.map((p) => [p[0] + 1000, p[1] - 500]);
    const translated = insetPolygonByEdgeDistances(translatedRing, distances).totalAreaSqm;

    expect(Math.abs(reference - reversed)).toBeLessThan(1e-4);
    expect(Math.abs(reference - rotated)).toBeLessThan(1e-4);
    expect(Math.abs(reference - translated)).toBeLessThan(1e-4);
  });

  it('passes a seeded 100-case fuzz test with zero throws, NaNs or containment leaks', () => {
    const rng = mulberry32(0xb4b6c0de);
    for (let caseIndex = 0; caseIndex < 100; caseIndex++) {
      const vertexCount = 5 + Math.floor(rng() * 6);
      const angles = Array.from({ length: vertexCount }, () => rng() * Math.PI * 2).sort(
        (a, b) => a - b,
      );
      // Nudge away from exactly duplicated angles.
      const raw: Ring2D = angles.map((angle, i) => {
        const radius = 5 + rng() * 25;
        const jitter = (i / vertexCount) * 0.01;
        return [Math.cos(angle + jitter) * radius, Math.sin(angle + jitter) * radius];
      });

      const originalRing = normalizeRing(raw);
      expect(originalRing.length).toBeGreaterThanOrEqual(3);
      const original: Polygon2D = { outer: originalRing };
      const originalArea = polygonArea(original);

      const distances = originalRing.map((p, i) => {
        const next = originalRing[(i + 1) % originalRing.length]!;
        const len = edgeLength(p, next);
        return rng() < 0.15 ? 0 : rng() * Math.min(3, len * 0.3);
      });

      const result = insetPolygonByEdgeDistances(originalRing, distances);

      expect(Number.isFinite(result.totalAreaSqm)).toBe(true);
      expect(result.totalAreaSqm).toBeLessThanOrEqual(originalArea + 1e-6);

      for (const poly of result.polygons) {
        expectFiniteRing(poly.outer);
        for (const hole of poly.holes ?? []) expectFiniteRing(hole);
        const containment = isPolygonContainedIn(poly, original);
        expect(containment.contained).toBe(true);
      }
    }
  });
});

describe('frontage-preserving normalisation', () => {
  const BASE: Ring2D = [
    [0, 0],
    [50, 0],
    [50, 40],
    [0, 40],
  ];

  it('merges a collinear-split frontage edge back into one tagged edge', () => {
    const split: Ring2D = [
      [0, 0],
      [25, 0],
      [50, 0],
      [50, 40],
      [0, 40],
    ];
    const base = normalizeRingWithFrontage(BASE, [0]);
    const splitResult = normalizeRingWithFrontage(split, [0, 1]);
    expect(base.totalFrontageM).toBeCloseTo(50, 9);
    expect(base.maxSingleFrontageM).toBeCloseTo(50, 9);
    expect(splitResult.totalFrontageM).toBeCloseTo(50, 9);
    expect(splitResult.maxSingleFrontageM).toBeCloseTo(50, 9);
    expect(splitResult.frontageEdgeIndices).toHaveLength(1);
  });

  it('maps frontage through CW reversal and enforces CCW output', () => {
    const cw: Ring2D = [
      [0, 0],
      [0, 40],
      [50, 40],
      [50, 0],
    ];
    // The physical bottom frontage is edge 3 when traversed clockwise.
    const reversed = normalizeRingWithFrontage(cw, [3]);
    expect(signedArea(reversed.ring)).toBeGreaterThan(0);
    expect(reversed.totalFrontageM).toBeCloseTo(50, 9);
    expect(reversed.maxSingleFrontageM).toBeCloseTo(50, 9);
    expect(reversed.frontageEdgeIndices).toHaveLength(1);
  });

  it('never bleeds a frontage tag onto a collinear untagged neighbour', () => {
    const ring: Ring2D = [
      [0, 0],
      [25, 0],
      [50, 0],
      [50, 40],
      [0, 40],
    ];
    // Only the first 25 m half is frontage; the second half is untagged.
    const result = normalizeRingWithFrontage(ring, [0]);
    expect(result.totalFrontageM).toBeCloseTo(25, 9);
    expect(result.maxSingleFrontageM).toBeCloseTo(25, 9);
    expect(result.frontageEdgeIndices).toHaveLength(1);
  });
});

describe('circumscribed capsule end-caps', () => {
  it('keeps at least the full setback distance from a reflex corner', () => {
    const lShape: Ring2D = [
      [0, 0],
      [80, 0],
      [80, 30],
      [30, 30],
      [30, 80],
      [0, 80],
    ];
    const reflex: Point2D = [30, 30];
    const setback = 10;
    const result = insetPolygonByEdgeDistances(lShape, Array(6).fill(setback));
    expect(result.collapsed).toBe(false);
    expect(result.polygons.length).toBeGreaterThan(0);

    let minimum = Infinity;
    for (const poly of result.polygons) {
      for (const point of poly.outer) {
        minimum = Math.min(minimum, Math.hypot(point[0] - reflex[0], point[1] - reflex[1]));
      }
    }
    expect(minimum).toBeGreaterThanOrEqual(setback - 1e-6);
  });
});

describe('half-plane clipping and exact containment', () => {
  it('clips a rectangle against a sloped-plane half-plane', () => {
    const poly = toPolygon(RECT_40x30);
    // Keep y >= 10 (inward normal points +y, offset 10 from the x-axis).
    const clipped = clipPolygonByHalfPlane(poly, [0, 0], [0, 1], 10);
    expect(clipped).toHaveLength(1);
    expect(polygonArea(clipped[0]!)).toBeCloseTo(40 * 20, 6);
  });

  it('catches an edge that cuts across a concave notch even though every vertex is inside', () => {
    // Concave L: a 20 x 20 square with the [10,20] x [10,20] quadrant removed.
    const lShape: Polygon2D = {
      outer: [
        [0, 0],
        [20, 0],
        [20, 10],
        [10, 10],
        [10, 20],
        [0, 20],
      ],
    };
    // All three vertices are inside the L, but the A-B edge crosses the notch.
    const sneaky: Polygon2D = {
      outer: [
        [9, 19],
        [19, 9],
        [9, 9],
      ],
    };
    const result = isPolygonContainedIn(sneaky, lShape);
    expect(result.contained).toBe(false);
    expect(result.overflowAreaSqm).toBeGreaterThan(1);

    // A genuinely inside polygon still reports contained.
    const inside: Polygon2D = {
      outer: [
        [2, 2],
        [8, 2],
        [8, 8],
        [2, 8],
      ],
    };
    const ok = isPolygonContainedIn(inside, lShape);
    expect(ok.contained).toBe(true);
    expect(ok.overflowAreaSqm).toBeLessThanOrEqual(1e-3);
  });

  it('subtracts polygons exactly and exposes the remaining pieces', () => {
    const subject = toPolygon([
      [0, 0],
      [20, 0],
      [20, 20],
      [0, 20],
    ]);
    const clip = toPolygon([
      [5, 5],
      [15, 5],
      [15, 15],
      [5, 15],
    ]);
    const remaining = subtractPolygons(subject, [clip]);
    expect(remaining).toHaveLength(1);
    expect(polygonArea(remaining[0]!)).toBeCloseTo(400 - 100, 6);
  });
});

describe('intersectPolygonSets on split / disjoint lobes', () => {
  // Two 30 x 30 lobes joined by a 4 m neck.
  const TWO_LOBE_RING: Ring2D = [
    [0, 0],
    [30, 0],
    [30, 10],
    [34, 10],
    [34, 0],
    [64, 0],
    [64, 30],
    [34, 30],
    [34, 14],
    [30, 14],
    [30, 30],
    [0, 30],
  ];

  it('keeps both disjoint lobes instead of requiring a point in all of them', () => {
    const cover = toPolygon([
      [0, 0],
      [64, 0],
      [64, 30],
      [0, 30],
    ]);
    const left = toPolygon([
      [0, 0],
      [30, 0],
      [30, 30],
      [0, 30],
    ]);
    const right = toPolygon([
      [34, 0],
      [64, 0],
      [64, 30],
      [34, 30],
    ]);

    const both = intersectPolygonSets([cover], [left, right]);
    expect(both).toHaveLength(2);
    const total = both.reduce((sum, poly) => sum + polygonArea(poly), 0);
    expect(total).toBeCloseTo(1800, 6);
  });

  it('keeps upper floor plates above 22.4 m on the 2-lobe parcel', () => {
    const spec: ConceptSpec = {
      id: 'two-lobe',
      name: 'Two-lobe regression',
      strategyTag: 'test',
      summary: 'Split-lobe intersection regression',
      envelopeInput: {
        parcelLocal: TWO_LOBE_RING,
        frontageEdgeIndices: [0],
        frontSetbackM: 1,
        sideRearSetbackM: 1,
        maxHeightM: 40,
        // The two 4 m neck edges are constrained by a sloped plane, so the
        // parcel pinches into two disjoint lobes at upper floors only.
        slopedPlane: {
          frontageEdgeIndices: [2, 8],
          roadWidthM: 0,
          slopeRatio: 2,
        },
        heightBands: [
          { minZ: 0, maxZ: 22.4, frontSetbackM: 1, sideRearSetbackM: 1 },
          { minZ: 22.4, maxZ: 40, frontSetbackM: 1, sideRearSetbackM: 1 },
        ],
      },
      maxFarAreaSqm: null,
      minOpenSpaceRatioOfPlot: 0,
      minOsrOfFar: 0,
      floorToFloorM: 3,
      sellableEfficiencyRatio: 0.7,
      kind: 'tower',
    };

    const concept = generateConceptDesign(spec);
    expect(concept.viable).toBe(true);
    expect(concept.floors.some((floor) => floor.zBase >= 22.4 - 1e-9)).toBe(true);
  });
});
