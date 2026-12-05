import type { LngLat, Point2D, Ring2D } from './types';

/** WGS84 semi-major axis (metres). */
const WGS84_A = 6_378_137;
/** WGS84 flattening. */
const WGS84_F = 1 / 298.257_223_563;
/** WGS84 first eccentricity squared. */
const WGS84_E2 = WGS84_F * (2 - WGS84_F);

const DEG_TO_RAD = Math.PI / 180;

/**
 * Meridional radius of curvature `M` at geodetic latitude `phi` (radians).
 * This is the radius of curvature in the north-south direction.
 */
function meridionalRadius(phi: number): number {
  const sinPhi = Math.sin(phi);
  const w = 1 - WGS84_E2 * sinPhi * sinPhi;
  return (WGS84_A * (1 - WGS84_E2)) / Math.pow(w, 1.5);
}

/**
 * Transverse (prime-vertical) radius of curvature `N` at latitude `phi`.
 * This is the radius of curvature in the east-west direction.
 */
function primeVerticalRadius(phi: number): number {
  const sinPhi = Math.sin(phi);
  const w = 1 - WGS84_E2 * sinPhi * sinPhi;
  return WGS84_A / Math.sqrt(w);
}

export interface LocalProjection {
  origin: LngLat;
  toLocalMeters(pt: LngLat): Point2D;
  toLngLat(pt: Point2D): LngLat;
  ringToLocalMeters(ring: LngLat[]): Ring2D;
  ringToLngLat(ring: Ring2D): LngLat[];
}

/**
 * Build a local tangent-plane projection around `origin`.
 *
 * The mapping uses the exact WGS84 ellipsoid radii at the origin latitude:
 *   x = N(phi0) * cos(phi0) * dLambda
 *   y = M(phi0) * dPhi
 * and its exact algebraic inverse. This is a differential (first-order)
 * projection: accurate to well below a millimetre over a Bangkok parcel.
 */
export function createLocalProjection(origin: LngLat): LocalProjection {
  const [lng0, lat0] = origin;
  const phi0 = lat0 * DEG_TO_RAD;
  const cosPhi0 = Math.cos(phi0);
  const m0 = meridionalRadius(phi0);
  const n0 = primeVerticalRadius(phi0);
  const metresPerLngDegree = n0 * cosPhi0 * DEG_TO_RAD;
  const metresPerLatDegree = m0 * DEG_TO_RAD;

  const toLocalMeters = (pt: LngLat): Point2D => [
    (pt[0] - lng0) * metresPerLngDegree,
    (pt[1] - lat0) * metresPerLatDegree,
  ];

  const toLngLat = (pt: Point2D): LngLat => [
    lng0 + pt[0] / metresPerLngDegree,
    lat0 + pt[1] / metresPerLatDegree,
  ];

  return {
    origin,
    toLocalMeters,
    toLngLat,
    ringToLocalMeters: (ring) => ring.map(toLocalMeters),
    ringToLngLat: (ring) => ring.map(toLngLat),
  };
}
