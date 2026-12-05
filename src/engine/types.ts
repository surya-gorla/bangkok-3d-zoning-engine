/**
 * Shared headless-engine geometry and verdict types.
 *
 * Coordinates are always explicit about their frame:
 * - `LngLat` is WGS84 geographic `[lng, lat]` in degrees.
 * - `Point2D` is a local tangent-plane coordinate `[x, y]` in metres.
 */

/** WGS84 geographic coordinate: `[longitude, latitude]` in degrees. */
export type LngLat = [number, number];

/** Local planar coordinate in metres: `[x, y]`. */
export type Point2D = [number, number];

/**
 * A 2D ring in local metres. May be open or closed on input; engine helpers
 * normalise it to an open, counter-clockwise ring internally.
 */
export type Ring2D = Point2D[];

/** A polygon with one outer ring and optional interior holes. */
export interface Polygon2D {
  outer: Ring2D;
  holes?: Ring2D[];
}

/** Four-state legal verdict. Assumptions never upgrade evidence quality. */
export type Verdict = 'SATISFIED' | 'VIOLATED' | 'INDETERMINATE' | 'NOT_APPLICABLE';

/** Whether a constraint actually binds at the optimum. */
export type BindingStatus = 'BINDING' | 'TIED_BINDING' | 'SLACK';

/** Structural diagnostics for a piece of parcel/geometry input. */
export interface GeometryDiagnostic {
  valid: boolean;
  selfIntersecting: boolean;
  collapsed: boolean;
  warnings: string[];
  areaSqm: number;
}
