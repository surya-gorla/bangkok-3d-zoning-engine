/**
 * Headless engine entry point.
 *
 * All legal math, polygon offsetting, envelope slicing, concept generation,
 * and area-ledger accounting will live here as pure, deterministic functions.
 * No legal rules are hardcoded yet.
 */

export const ENGINE_VERSION = '0.0.0';

export type {
  LngLat,
  Point2D,
  Ring2D,
  Polygon2D,
  Verdict,
  BindingStatus,
  GeometryDiagnostic,
} from './types';

export { createLocalProjection } from './projection';
export type { LocalProjection } from './projection';

export {
  GEOMETRY_EPSILON,
  signedArea,
  polygonArea,
  normalizeRing,
  normalizeRingWithFrontage,
  detectSelfIntersection,
  edgeLength,
  perimeter,
  insetPolygonByEdgeDistances,
  clipPolygonByHalfPlane,
  intersectPolygonSets,
  subtractPolygons,
  isPolygonContainedIn,
} from './geometry';
export type { InsetResult, InsetOptions, NormalizedRingWithFrontage } from './geometry';

export {
  ENVELOPE_MIN_AREA_SQM,
  computeAllowableEnvelope,
  getEnvelopePolygonsAtHeight,
  getEnvelopePolygonsForInterval,
} from './envelope';
export type {
  SlopedPlaneSpec,
  HeightBand,
  EnvelopeRuleInput,
  EnvelopeSlice,
  EnvelopeResult,
} from './envelope';

export { generateConceptDesign } from './concepts';
export type {
  TypedAreaLedger,
  FloorPlate,
  ConceptDesign,
  ConceptSpec,
} from './concepts';

export {
  BUILDING_TYPE_PARAMS,
  computeRoadSetbackMr55,
  computeSlopedSetbackMr55,
  evaluateConceptRules,
  overallVerdict,
} from './rules';
export type {
  BuildingType,
  SiteLegalInputs,
  RuleEvaluation,
  SiteMetrics,
  RuleOverrides,
} from './rules';

export { ACTIVE_PLAN_LABEL, compileFeasibility } from './compiler';
export type {
  PlayId,
  PlayEnvelope,
  ConceptEvaluation,
  FeasibilitySnapshot,
} from './compiler';
