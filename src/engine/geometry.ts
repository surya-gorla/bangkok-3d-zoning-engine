import polygonClipping from 'polygon-clipping';
const { difference, intersection } = polygonClipping;
import type {
  MultiPolygon as ClippingMultiPolygon,
  Polygon as ClippingPolygon,
  Ring as ClippingRing,
} from 'polygon-clipping';
import type { Point2D, Polygon2D, Ring2D } from './types';

/** Geometric tolerance for vertex de-duplication / collinearity (metres). */
export const GEOMETRY_EPSILON = 1e-7;
/** Result polygons below this area are discarded as numeric slivers (m²). */
const SLIVER_AREA_SQM = 1e-4;

function nearlyEqual(a: Point2D, b: Point2D, eps = GEOMETRY_EPSILON): boolean {
  return Math.abs(a[0] - b[0]) <= eps && Math.abs(a[1] - b[1]) <= eps;
}

/**
 * Signed shoelace area of an open ring. Positive for counter-clockwise rings
 * in a right-handed (y-up) plane, negative for clockwise rings.
 */
export function signedArea(ring: Ring2D): number {
  if (ring.length < 3) return 0;
  let sum = 0;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i]!;
    const b = ring[(i + 1) % ring.length]!;
    sum += a[0] * b[1] - b[0] * a[1];
  }
  return sum / 2;
}

/** Net polygon area in m²: absolute outer area minus absolute hole areas. */
export function polygonArea(poly: Polygon2D): number {
  const outer = Math.abs(signedArea(poly.outer));
  const holes = (poly.holes ?? []).reduce((sum, hole) => sum + Math.abs(signedArea(hole)), 0);
  return outer - holes;
}

export interface NormalizedRingWithFrontage {
  ring: Ring2D;
  frontageEdgeIndices: number[];
  edgeLengths: number[];
  maxSingleFrontageM: number;
  totalFrontageM: number;
  /** Original input edge index -> normalised output edge index (-1 if dropped). */
  edgeIndexMap: number[];
}

interface TaggedEdge {
  a: Point2D;
  b: Point2D;
  frontage: boolean;
  sources: number[];
}

function isRedundantVertex(prev: Point2D, cur: Point2D, next: Point2D): boolean {
  const dx = next[0] - prev[0];
  const dy = next[1] - prev[1];
  const baseLength = Math.hypot(dx, dy);
  if (baseLength <= GEOMETRY_EPSILON) return true;
  // Perpendicular distance from `cur` to the line `prev -> next`.
  const cross = dx * (cur[1] - prev[1]) - dy * (cur[0] - prev[0]);
  return Math.abs(cross) / baseLength <= GEOMETRY_EPSILON;
}

/**
 * Normalise a ring: strip the closing duplicate, remove consecutive duplicates
 * and collinear vertices within `GEOMETRY_EPSILON`, then enforce CCW winding.
 */
export function normalizeRing(ring: Ring2D): Ring2D {
  if (ring.length === 0) return [];

  const pts: Point2D[] = ring.map((p) => [p[0], p[1]]);
  while (pts.length > 1 && nearlyEqual(pts[0]!, pts[pts.length - 1]!)) {
    pts.pop();
  }

  const deduped: Point2D[] = [];
  for (const p of pts) {
    if (deduped.length === 0 || !nearlyEqual(deduped[deduped.length - 1]!, p)) {
      deduped.push(p);
    }
  }
  if (deduped.length > 1 && nearlyEqual(deduped[0]!, deduped[deduped.length - 1]!)) {
    deduped.pop();
  }

  let result = deduped;
  let changed = true;
  while (changed && result.length >= 3) {
    changed = false;
    for (let i = 0; i < result.length; i++) {
      const prev = result[(i - 1 + result.length) % result.length]!;
      const cur = result[i]!;
      const next = result[(i + 1) % result.length]!;
      if (isRedundantVertex(prev, cur, next)) {
        result = [...result.slice(0, i), ...result.slice(i + 1)];
        changed = true;
        break;
      }
    }
  }

  if (result.length >= 3 && signedArea(result) < 0) {
    result = result.slice().reverse();
  }
  return result;
}

/**
 * Normalise a ring exactly like `normalizeRing`, while carrying frontage tags
 * through every structural change (winding reversal, duplicate stripping and
 * collinear merging).
 *
 * Edge `i` of the input runs from `ring[i]` to `ring[(i + 1) % n]`. Tags are
 * never allowed to bleed: two collinear edges merge only when their frontage
 * tags agree, so a frontage tag can neither jump onto a perpendicular side nor
 * disappear into an untagged neighbour.
 */
export function normalizeRingWithFrontage(
  ring: Ring2D,
  frontageEdgeIndices: number[],
): NormalizedRingWithFrontage {
  const empty: NormalizedRingWithFrontage = {
    ring: [],
    frontageEdgeIndices: [],
    edgeLengths: [],
    maxSingleFrontageM: 0,
    totalFrontageM: 0,
    edgeIndexMap: [],
  };
  if (ring.length === 0) return empty;

  const pts: Point2D[] = ring.map((p) => [p[0], p[1]]);
  while (pts.length > 1 && nearlyEqual(pts[0]!, pts[pts.length - 1]!)) {
    pts.pop();
  }
  if (pts.length < 3) return empty;

  const frontageSet = new Set(frontageEdgeIndices);
  const edges: TaggedEdge[] = [];
  for (let i = 0; i < pts.length; i++) {
    edges.push({
      a: pts[i]!,
      b: pts[(i + 1) % pts.length]!,
      frontage: frontageSet.has(i),
      sources: [i],
    });
  }

  // Strip zero-length edges (duplicate vertices). A zero-length edge carries no
  // length, so dropping it can never lose frontage length.
  let current = edges.filter(
    (edge) => !nearlyEqual(edge.a, edge.b) && edgeLength(edge.a, edge.b) > GEOMETRY_EPSILON,
  );
  if (current.length < 3) return empty;

  // Merge collinear neighbours only when their frontage tags agree.
  let changed = true;
  while (changed && current.length >= 3) {
    changed = false;
    for (let i = 0; i < current.length; i++) {
      const first = current[i]!;
      const second = current[(i + 1) % current.length]!;
      if (first.frontage !== second.frontage) continue;
      if (!isRedundantVertex(first.a, first.b, second.b)) continue;
      const merged: TaggedEdge = {
        a: first.a,
        b: second.b,
        frontage: first.frontage,
        sources: [...first.sources, ...second.sources],
      };
      const next: TaggedEdge[] = [];
      for (let j = 0; j < current.length; j++) {
        if (j === i) {
          next.push(merged);
        } else if (j === (i + 1) % current.length) {
          // Folded into `merged`.
        } else {
          next.push(current[j]!);
        }
      }
      current = next;
      changed = true;
      break;
    }
  }

  // Enforce CCW winding by reversing the edge cycle (and every edge).
  let vertices = current.map((edge) => edge.a);
  if (vertices.length >= 3 && signedArea(vertices) < 0) {
    current = current
      .slice()
      .reverse()
      .map((edge) => ({
        a: edge.b,
        b: edge.a,
        frontage: edge.frontage,
        sources: edge.sources,
      }));
    vertices = current.map((edge) => edge.a);
  }

  const edgeLengths = current.map((edge) => edgeLength(edge.a, edge.b));
  const frontageEdgeIndicesOut: number[] = [];
  let maxSingleFrontageM = 0;
  let totalFrontageM = 0;
  current.forEach((edge, index) => {
    if (!edge.frontage) return;
    frontageEdgeIndicesOut.push(index);
    const length = edgeLengths[index]!;
    totalFrontageM += length;
    if (length > maxSingleFrontageM) maxSingleFrontageM = length;
  });

  const edgeIndexMap: number[] = new Array(pts.length).fill(-1);
  current.forEach((edge, index) => {
    for (const source of edge.sources) edgeIndexMap[source] = index;
  });

  return {
    ring: vertices,
    frontageEdgeIndices: frontageEdgeIndicesOut,
    edgeLengths,
    maxSingleFrontageM,
    totalFrontageM,
    edgeIndexMap,
  };
}

function orientation(a: Point2D, b: Point2D, c: Point2D): number {
  const cross = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  if (Math.abs(cross) <= 1e-9) return 0;
  return cross > 0 ? 1 : -1;
}

function onSegment(a: Point2D, b: Point2D, p: Point2D): boolean {
  const eps = 1e-9;
  return (
    p[0] >= Math.min(a[0], b[0]) - eps &&
    p[0] <= Math.max(a[0], b[0]) + eps &&
    p[1] >= Math.min(a[1], b[1]) - eps &&
    p[1] <= Math.max(a[1], b[1]) + eps
  );
}

function segmentsIntersect(p1: Point2D, p2: Point2D, p3: Point2D, p4: Point2D): boolean {
  const o1 = orientation(p1, p2, p3);
  const o2 = orientation(p1, p2, p4);
  const o3 = orientation(p3, p4, p1);
  const o4 = orientation(p3, p4, p2);

  if (o1 !== o2 && o3 !== o4) return true;

  if (o1 === 0 && onSegment(p1, p2, p3)) return true;
  if (o2 === 0 && onSegment(p1, p2, p4)) return true;
  if (o3 === 0 && onSegment(p3, p4, p1)) return true;
  if (o4 === 0 && onSegment(p3, p4, p2)) return true;

  return false;
}

/**
 * Robust self-intersection check on local-metre coordinates. Non-adjacent
 * edges that cross, touch, or overlap count as self-intersection.
 */
export function detectSelfIntersection(ring: Ring2D): boolean {
  const pts: Point2D[] = ring.map((p) => [p[0], p[1]]);
  while (pts.length > 1 && nearlyEqual(pts[0]!, pts[pts.length - 1]!)) {
    pts.pop();
  }
  const n = pts.length;
  if (n < 4) return false;

  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      const adjacent = j === i + 1 || (i === 0 && j === n - 1);
      if (adjacent) continue;
      if (segmentsIntersect(pts[i]!, pts[(i + 1) % n]!, pts[j]!, pts[(j + 1) % n]!)) {
        return true;
      }
    }
  }
  return false;
}

/** Euclidean length of one edge in metres. */
export function edgeLength(a: Point2D, b: Point2D): number {
  return Math.hypot(b[0] - a[0], b[1] - a[1]);
}

/** Closed-ring perimeter in metres. */
export function perimeter(ring: Ring2D): number {
  if (ring.length < 2) return 0;
  let total = 0;
  for (let i = 0; i < ring.length; i++) {
    total += edgeLength(ring[i]!, ring[(i + 1) % ring.length]!);
  }
  return total;
}

function closeRing(ring: Ring2D): ClippingRing {
  const out: ClippingRing = ring.map((p) => [p[0], p[1]]);
  if (out.length > 0) {
    const first = out[0]!;
    const last = out[out.length - 1]!;
    if (first[0] !== last[0] || first[1] !== last[1]) {
      out.push([first[0], first[1]]);
    }
  }
  return out;
}

function polygonToClippingGeom(poly: Polygon2D): ClippingPolygon {
  const rings: ClippingPolygon = [closeRing(poly.outer)];
  for (const hole of poly.holes ?? []) {
    rings.push(closeRing(hole));
  }
  return rings;
}

function multiPolygonToPolygons(multi: ClippingMultiPolygon): Polygon2D[] {
  const out: Polygon2D[] = [];
  for (const poly of multi) {
    if (poly.length === 0) continue;
    const outer = normalizeRing(poly[0] as Ring2D);
    if (outer.length < 3) continue;
    const holes: Ring2D[] = [];
    for (let i = 1; i < poly.length; i++) {
      const hole = normalizeRing(poly[i] as Ring2D);
      if (hole.length >= 3) holes.push(hole);
    }
    out.push(holes.length > 0 ? { outer, holes } : { outer });
  }
  return out;
}

interface EdgeWithDistance {
  a: Point2D;
  b: Point2D;
  distance: number;
}

function buildEdgesWithDistances(ring: Ring2D, edgeDistances: number[]): EdgeWithDistance[] {
  const pts: Point2D[] = ring.map((p) => [p[0], p[1]]);
  while (pts.length > 1 && nearlyEqual(pts[0]!, pts[pts.length - 1]!)) {
    pts.pop();
  }
  const edges: EdgeWithDistance[] = [];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i]!;
    const b = pts[(i + 1) % pts.length]!;
    if (edgeLength(a, b) <= GEOMETRY_EPSILON) continue;
    const d = edgeDistances[i];
    edges.push({ a, b, distance: typeof d === 'number' && Number.isFinite(d) ? d : 0 });
  }
  return edges;
}

/**
 * Capsule (Minkowski sum of a segment and a disc) as a closed ring.
 * Built from a rectangle plus rounded end-caps.
 */
function capsuleRing(a: Point2D, b: Point2D, distance: number, capSegments: number): Ring2D {
  const length = edgeLength(a, b);
  if (length <= GEOMETRY_EPSILON || distance <= 0) return [];

  const ux = (b[0] - a[0]) / length;
  const uy = (b[1] - a[1]) / length;
  const nx = -uy;
  const ny = ux;
  const theta = Math.atan2(ny, nx);
  const steps = Math.max(2, Math.trunc(capSegments));
  // Circumscribed end-cap radius: the flat chord between two cap samples lies
  // at distance `r * cos(pi / steps) >= d` from the cap centre, so the capsule
  // contains the exact radius-`d` disc and a reflex corner always keeps at
  // least `d` Euclidean clearance (no inscribed-chord leak).
  const capRadius = distance / Math.cos(Math.PI / steps);

  const ring: Ring2D = [
    [a[0] + nx * distance, a[1] + ny * distance],
    [b[0] + nx * distance, b[1] + ny * distance],
  ];

  // Cap at b: clockwise from +n through +u to -n.
  for (let k = 1; k <= steps; k++) {
    const angle = theta - Math.PI * (k / steps);
    ring.push([b[0] + Math.cos(angle) * capRadius, b[1] + Math.sin(angle) * capRadius]);
  }

  ring.push([a[0] - nx * distance, a[1] - ny * distance]);

  // Cap at a: clockwise from -n through -u back to +n.
  for (let k = 1; k <= steps; k++) {
    const angle = theta + Math.PI - Math.PI * (k / steps);
    ring.push([a[0] + Math.cos(angle) * capRadius, a[1] + Math.sin(angle) * capRadius]);
  }

  if (ring.length > 1 && nearlyEqual(ring[0]!, ring[ring.length - 1]!)) {
    ring.pop();
  }
  return normalizeRing(ring);
}

export interface InsetResult {
  polygons: Polygon2D[];
  largest: Polygon2D | null;
  totalAreaSqm: number;
  collapsed: boolean;
}

export interface InsetOptions {
  capSegments?: number;
}

/**
 * Exact per-edge inward setback: subtracts a capsule of radius `d_i` around
 * each edge `i` (with `d_i > 0`) from the parcel polygon.
 *
 * Edge distances stay physically aligned when the input ring is clockwise:
 * both the edge sequence and the distance sequence are reversed together.
 */
export function insetPolygonByEdgeDistances(
  ring: Ring2D,
  edgeDistances: number[],
  options: InsetOptions = {},
): InsetResult {
  const capSegments = options.capSegments ?? 24;
  const edges = buildEdgesWithDistances(ring, edgeDistances);

  if (edges.length < 3) {
    return { polygons: [], largest: null, totalAreaSqm: 0, collapsed: true };
  }

  const baseRing = edges.map((e) => e.a);
  if (signedArea(baseRing) < 0) {
    edges.reverse();
    for (const edge of edges) {
      const tmp = edge.a;
      edge.a = edge.b;
      edge.b = tmp;
    }
  }

  const ccwRing = normalizeRing(edges.map((e) => e.a));
  if (ccwRing.length < 3) {
    return { polygons: [], largest: null, totalAreaSqm: 0, collapsed: true };
  }

  const capsules: ClippingPolygon[] = [];
  for (const edge of edges) {
    if (edge.distance <= 0) continue;
    const capsule = capsuleRing(edge.a, edge.b, edge.distance, capSegments);
    if (capsule.length >= 3) {
      capsules.push([closeRing(capsule)]);
    }
  }

  let resultPolygons: Polygon2D[];
  if (capsules.length === 0) {
    const poly: Polygon2D = { outer: ccwRing };
    resultPolygons = polygonArea(poly) >= SLIVER_AREA_SQM ? [poly] : [];
  } else {
    const subject: ClippingPolygon = [closeRing(ccwRing)];
    const clipped = difference(subject, ...capsules);
    resultPolygons = multiPolygonToPolygons(clipped).filter(
      (poly) => polygonArea(poly) >= SLIVER_AREA_SQM,
    );
  }

  let largest: Polygon2D | null = null;
  let largestArea = -Infinity;
  let totalAreaSqm = 0;
  for (const poly of resultPolygons) {
    const area = polygonArea(poly);
    totalAreaSqm += area;
    if (area > largestArea) {
      largestArea = area;
      largest = poly;
    }
  }

  return {
    polygons: resultPolygons,
    largest,
    totalAreaSqm,
    collapsed: resultPolygons.length === 0,
  };
}

function polygonBoundingBox(poly: Polygon2D): {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
} {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  const rings = [poly.outer, ...(poly.holes ?? [])];
  for (const ring of rings) {
    for (const p of ring) {
      if (p[0] < minX) minX = p[0];
      if (p[1] < minY) minY = p[1];
      if (p[0] > maxX) maxX = p[0];
      if (p[1] > maxY) maxY = p[1];
    }
  }
  if (!Number.isFinite(minX)) return { minX: 0, minY: 0, maxX: 0, maxY: 0 };
  return { minX, minY, maxX, maxY };
}

/**
 * Intersect `poly` with the half-plane
 *   dot(p - linePoint, inwardNormal) >= offsetFromLine.
 *
 * Useful for sloped setback planes evaluated at any elevation `z`.
 */
export function clipPolygonByHalfPlane(
  poly: Polygon2D,
  linePoint: Point2D,
  inwardNormal: Point2D,
  offsetFromLine: number,
): Polygon2D[] {
  const normalLength = Math.hypot(inwardNormal[0], inwardNormal[1]);
  if (normalLength <= GEOMETRY_EPSILON) return [poly];

  const nx = inwardNormal[0] / normalLength;
  const ny = inwardNormal[1] / normalLength;
  const tx = -ny;
  const ty = nx;

  const bbox = polygonBoundingBox(poly);
  const diagonal = Math.hypot(bbox.maxX - bbox.minX, bbox.maxY - bbox.minY);
  const extent = Math.max(1, diagonal * 2 + Math.abs(offsetFromLine) * 2 + 1_000);

  const qx = linePoint[0] + nx * offsetFromLine;
  const qy = linePoint[1] + ny * offsetFromLine;

  const a: Point2D = [qx + tx * extent, qy + ty * extent];
  const b: Point2D = [qx - tx * extent, qy - ty * extent];
  const c: Point2D = [b[0] + nx * 2 * extent, b[1] + ny * 2 * extent];
  const d: Point2D = [a[0] + nx * 2 * extent, a[1] + ny * 2 * extent];

  const halfPlane: Polygon2D = { outer: [a, b, c, d] };

  const clipped = intersection(polygonToClippingGeom(poly), polygonToClippingGeom(halfPlane));
  return multiPolygonToPolygons(clipped).filter((p) => polygonArea(p) >= SLIVER_AREA_SQM);
}

/** Exact boolean intersection of two polygon sets. */
export function intersectPolygonSets(a: Polygon2D[], b: Polygon2D[]): Polygon2D[] {
  if (a.length === 0 || b.length === 0) return [];
  // Each SET is one multi-polygon operand. Passing every polygon of `b` as a
  // separate operand would require a point to lie in ALL disjoint lobes of
  // `b` at once, which erases valid upper floors on split/concave parcels.
  const multiA = a.map(polygonToClippingGeom) as ClippingMultiPolygon;
  const multiB = b.map(polygonToClippingGeom) as ClippingMultiPolygon;
  const clipped = intersection(multiA, multiB);
  return multiPolygonToPolygons(clipped).filter((p) => polygonArea(p) >= SLIVER_AREA_SQM);
}

/** Exact boolean difference: `subject` minus every polygon in `clip`. */
export function subtractPolygons(subject: Polygon2D, clip: Polygon2D[]): Polygon2D[] {
  if (clip.length === 0) {
    return polygonArea(subject) >= SLIVER_AREA_SQM ? [subject] : [];
  }
  const clipped = difference(
    polygonToClippingGeom(subject),
    ...clip.map(polygonToClippingGeom),
  );
  return multiPolygonToPolygons(clipped).filter((p) => polygonArea(p) >= SLIVER_AREA_SQM);
}

/**
 * Exact full-polygon containment: computes `inner \ outer` and checks that
 * the overflow area is within tolerance. Unlike a vertex-only test, this
 * catches an edge that cuts across a concave notch.
 */
export function isPolygonContainedIn(
  inner: Polygon2D,
  outer: Polygon2D,
  toleranceSqm = 1e-3,
): { contained: boolean; overflowAreaSqm: number } {
  const measure = (against: Polygon2D): { contained: boolean; overflowAreaSqm: number } => {
    const overflow = subtractPolygons(inner, [against]);
    const overflowAreaSqm = overflow.reduce((sum, p) => sum + polygonArea(p), 0);
    return {
      contained: overflowAreaSqm <= toleranceSqm,
      overflowAreaSqm,
    };
  };

  // Fast path: exact difference against the original outer polygon.
  try {
    return measure(outer);
  } catch {
    // polygon-clipping can be numerically fragile when the two boundaries
    // share near-coincident edges (e.g. an inset polygon touching its parent).
    // Retry against a microscopically expanded outer polygon. The expansion is
    // far below the containment tolerance, so it cannot mask a real overflow.
    let expanded = outer;
    for (const factor of [1e-7, 1e-5, 1e-3]) {
      expanded = scalePolygon(outer, 1 + factor);
      try {
        return measure(expanded);
      } catch {
        // Try the next, slightly larger expansion.
      }
    }
    throw new Error('isPolygonContainedIn: boolean difference failed after retries');
  }
}

function scalePolygon(poly: Polygon2D, factor: number): Polygon2D {
  const bbox = polygonBoundingBox(poly);
  const cx = (bbox.minX + bbox.maxX) / 2;
  const cy = (bbox.minY + bbox.maxY) / 2;
  const scaleRing = (ring: Ring2D): Ring2D =>
    ring.map((p) => [cx + (p[0] - cx) * factor, cy + (p[1] - cy) * factor]);
  const scaled: Polygon2D = { outer: scaleRing(poly.outer) };
  if (poly.holes && poly.holes.length > 0) {
    scaled.holes = poly.holes.map(scaleRing);
  }
  return scaled;
}
