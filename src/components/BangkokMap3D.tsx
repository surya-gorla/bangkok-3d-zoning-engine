/**
 * Full-bleed MapLibre GL viewport with a Three.js zoning/concept layer and an
 * interactive parcel editor.
 *
 * This component is a dumb projection of engine snapshots plus a geometry
 * editor. It contains zero legal math: it renders `evalId` props and emits
 * edited parcel rings / frontage toggles upward.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import maplibregl from 'maplibre-gl';
import type { Feature, FeatureCollection, LineString, Point, Polygon } from 'geojson';
import 'maplibre-gl/dist/maplibre-gl.css';
import { createLocalProjection } from '../engine/projection';
import type { LngLat } from '../engine/types';
import sw38Context from '../data/sw38Context.json';
import {
  BangkokThreeLayer,
  type EnvelopeSlice,
  type FloorPlate,
} from './threeLayer';

export type { EnvelopeSlice, FloorPlate } from './threeLayer';

export interface BangkokMap3DProps {
  center?: LngLat;
  zoom?: number;
  pitch?: number;
  bearing?: number;
  /** Local-metre projection origin. Must match the engine snapshot origin. */
  origin?: LngLat;
  evalId?: string;
  parcelRing?: LngLat[];
  frontageEdgeIndices?: number[];
  drawMode?: boolean;
  envelopeSlices?: EnvelopeSlice[];
  floorPlates?: FloorPlate[];
  /** Human-readable name of the active concept, e.g. "< 23 m Low-Rise". */
  activeConceptName?: string;
  /** Optional status badge for the active concept, e.g. "Fits" or "Over capacity". */
  activeConceptStatus?: string;
  /** Governing height of the active concept in metres, e.g. 21.0. */
  activeConceptHeightM?: number;
  /** Storey count of the active concept, e.g. 7. */
  activeConceptFloors?: number;
  /** Modelled front / side-rear setbacks in metres, shown when the envelope has slices. */
  modeledSetbacks?: { frontM: number; sideRearM: number } | null;
  showEnvelope?: boolean;
  showMassing?: boolean;
  showSurroundingBuildings?: boolean;
  /** Drop OSM context footprints that fall inside the preset parcel. Default true. */
  hidePresetParcelBuildings?: boolean;
  onParcelChange?: (ring: LngLat[], nextFrontageEdgeIndices?: number[]) => void;
  onToggleFrontageEdge?: (edgeIndex: number) => void;
  /** Fires when the parcel interior crosses a mapped public road centreline. */
  onRoadOverlapChange?: (crossesPublicRoad: boolean) => void;
}

const DEFAULT_CENTER: LngLat = [100.5778622, 13.7186141];

/** Camera-only Bangkok destinations: never mutate the parcel or `evalId`. */
const NEIGHBORHOOD_JUMPS: { name: string; center: LngLat }[] = [
  { name: 'Sukhumvit 38', center: [100.5778622, 13.7186141] },
  { name: 'Thonglor', center: [100.5785, 13.7242] },
  { name: 'Phrom Phong', center: [100.5698, 13.7305] },
  { name: 'Ekkamai', center: [100.5853, 13.7196] },
];
const STYLE_URL = 'https://tiles.openfreemap.org/styles/positron';
const BUILDING_LAYER_ID = 'osm-3d-buildings';
const CITY_SIBLING_BUILDINGS_SOURCE = 'city-sibling-buildings-source';
const CITY_SIBLING_BUILDINGS_LAYER = 'city-sibling-buildings-3d';
/** Only public carriageways count; private driveways must never false-alarm. */
const PUBLIC_ROAD_CLASSES = new Set([
  'motorway',
  'trunk',
  'primary',
  'secondary',
  'tertiary',
  'minor',
]);
/** ~3.3 m in degrees: a road running along the frontage edge is not "crossing". */
const MIN_INTERIOR_MARGIN_DEG = 0.00003;
const SW38_CONTEXT_SOURCE = 'sw38-osm-context';
const SW38_ROADS_LAYER_ID = 'sw38-osm-roads';
const SW38_BUILDINGS_LAYER_ID = 'sw38-osm-buildings-3d';

const FALLBACK_STYLE: maplibregl.StyleSpecification = {
  version: 8,
  name: 'offline-fallback',
  sources: {},
  layers: [
    {
      id: 'fallback-background',
      type: 'background',
      paint: { 'background-color': '#e6ebf0' },
    },
  ],
};

const PARCEL_FILL_SOURCE = 'parcel-fill-source';
const PARCEL_EDGE_SOURCE = 'parcel-edge-source';
const DRAW_LINE_SOURCE = 'parcel-draw-source';
const DRAW_POINT_SOURCE = 'parcel-draw-point-source';
const ENVELOPE_3D_SOURCE = 'zoning-envelope-source';
const MASSING_3D_SOURCE = 'concept-massing-source';
const ENVELOPE_3D_LAYER = 'zoning-envelope-3d';
const MASSING_3D_LAYER = 'concept-massing-3d';

function localPolyToGeoJsonCoords(
  poly: { outer: [number, number][]; holes?: [number, number][][] },
  projection: ReturnType<typeof createLocalProjection>,
): number[][][] {
  const closeRing = (pts: LngLat[]): number[][] => {
    if (pts.length < 3) return [];
    const ring = pts.map(([lng, lat]) => [lng, lat]);
    const first = ring[0]!;
    ring.push([first[0]!, first[1]!]);
    return ring;
  };
  const rings: number[][][] = [closeRing(projection.ringToLngLat(poly.outer))];
  for (const hole of poly.holes ?? []) {
    if (hole.length >= 3) rings.push(closeRing(projection.ringToLngLat(hole)));
  }
  return rings;
}

function updateNative3DLayers(
  map: maplibregl.Map,
  origin: LngLat,
  envelopeSlices: EnvelopeSlice[] | undefined,
  floorPlates: FloorPlate[] | undefined,
  showEnvelope: boolean,
  showMassing: boolean,
): void {
  const projection = createLocalProjection(origin);

  const envSrc = map.getSource(ENVELOPE_3D_SOURCE) as maplibregl.GeoJSONSource | undefined;
  if (envSrc) {
    const features: Feature<Polygon>[] = [];
    if (showEnvelope && envelopeSlices) {
      for (const slice of envelopeSlices) {
        if (slice.zMax <= slice.zMin) continue;
        for (const poly of slice.polygons) {
          if (poly.outer.length < 3) continue;
          features.push({
            type: 'Feature',
            properties: {
              base: Math.max(0.05, slice.zMin),
              height: slice.zMax,
            },
            geometry: {
              type: 'Polygon',
              coordinates: localPolyToGeoJsonCoords(poly, projection),
            },
          });
        }
      }
    }
    envSrc.setData({ type: 'FeatureCollection', features });
  }

  const massSrc = map.getSource(MASSING_3D_SOURCE) as maplibregl.GeoJSONSource | undefined;
  if (massSrc) {
    const features: Feature<Polygon>[] = [];
    if (showMassing && floorPlates) {
      for (const plate of floorPlates) {
        if (plate.polygon.outer.length < 3) continue;
        const isEven = plate.floorIndex % 2 === 0;
        const color =
          plate.kind === 'tower'
            ? isEven
              ? '#0284c7'
              : '#0369a1'
            : plate.kind === 'podium'
              ? isEven
                ? '#0f766e'
                : '#115e59'
              : isEven
                ? '#0d9488'
                : '#0f766e';
        features.push({
          type: 'Feature',
          properties: {
            base: Math.max(0.1, plate.zBase + 0.08),
            height: Math.max(plate.zBase + 0.25, plate.zBase + plate.floorHeight - 0.14),
            color,
            floorIndex: plate.floorIndex,
          },
          geometry: {
            type: 'Polygon',
            coordinates: localPolyToGeoJsonCoords(plate.polygon, projection),
          },
        });
      }
    }
    massSrc.setData({ type: 'FeatureCollection', features });
  }
}

interface EdgeProperties {
  edgeIndex: number;
  isFrontage: boolean;
}

interface MarkerCallbacks {
  onParcelChange?: (ring: LngLat[], nextFrontageEdgeIndices?: number[]) => void;
  frontageEdgeIndices: number[];
}

/**
 * Edge `i` was split into edges `i` and `i + 1` by inserting a midpoint.
 * Frontage edges below the split keep their index, the split edge becomes two
 * frontage edges (preserving the full frontage length), and edges above shift.
 */
function remapFrontageAfterSplit(frontage: number[], splitEdge: number): number[] {
  const next = frontage.map((edge) => {
    if (edge < splitEdge) return edge;
    if (edge === splitEdge) return edge;
    return edge + 1;
  });
  if (frontage.includes(splitEdge)) next.push(splitEdge + 1);
  return [...new Set(next)].sort((a, b) => a - b);
}

/**
 * Vertex `vertexIndex` was deleted, merging its two incident edges. Surviving
 * frontage edges keep their status and indices shift by one above the merge.
 */
function remapFrontageAfterVertexDelete(
  frontage: number[],
  vertexCount: number,
  vertexIndex: number,
): number[] {
  const previousEdge = (vertexIndex - 1 + vertexCount) % vertexCount;
  const mergedEdge = vertexIndex === 0 ? vertexCount - 2 : vertexIndex - 1;
  const next = new Set<number>();
  for (const edge of frontage) {
    if (edge === vertexIndex || edge === previousEdge) {
      next.add(mergedEdge);
    } else if (vertexIndex === 0) {
      next.add(edge - 1);
    } else if (edge < previousEdge) {
      next.add(edge);
    } else if (edge > vertexIndex) {
      next.add(edge - 1);
    }
  }
  return [...next].sort((a, b) => a - b);
}

function openRing(ring: LngLat[] | undefined): LngLat[] {
  if (!ring || ring.length < 2) return ring ? [...ring] : [];
  const first = ring[0];
  const last = ring[ring.length - 1];
  if (
    first &&
    last &&
    Math.abs(first[0] - last[0]) < 1e-12 &&
    Math.abs(first[1] - last[1]) < 1e-12
  ) {
    return ring.slice(0, -1);
  }
  return [...ring];
}

function pixelDistance(a: { x: number; y: number }, b: { x: number; y: number }): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function createHandleElement(kind: 'vertex' | 'midpoint'): HTMLDivElement {
  const element = document.createElement('div');
  const size = kind === 'vertex' ? 14 : 10;
  element.style.width = `${size}px`;
  element.style.height = `${size}px`;
  element.style.borderRadius = '9999px';
  element.style.background = kind === 'vertex' ? '#0ea5e9' : '#fbbf24';
  element.style.border = '2px solid #f8fafc';
  element.style.boxShadow = '0 1px 5px rgba(2, 6, 23, 0.5)';
  element.style.cursor = kind === 'vertex' ? 'grab' : 'copy';
  element.style.display = 'flex';
  element.style.alignItems = 'center';
  element.style.justifyContent = 'center';
  element.style.color = '#0f172a';
  element.style.fontSize = '10px';
  element.style.fontWeight = '700';
  element.style.lineHeight = '1';
  if (kind === 'midpoint') element.textContent = '+';
  return element;
}

function installStyleLayers(map: maplibregl.Map): void {
  // Hide any basemap-supplied 3D building extrusion layer (e.g. OpenFreeMap Liberty's
  // built-in `building-3d`) so it never double-renders or ghosts through the active
  // redevelopment parcel; our managed `osm-3d-buildings` + `sw38-osm-buildings-3d`
  // layers own 3D context cleanly.
  const styleLayers = map.getStyle()?.layers ?? [];
  for (const layer of styleLayers) {
    if (
      layer.type === 'fill-extrusion' &&
      layer.id !== BUILDING_LAYER_ID &&
      layer.id !== CITY_SIBLING_BUILDINGS_LAYER &&
      layer.id !== SW38_BUILDINGS_LAYER_ID &&
      layer.id !== MASSING_3D_LAYER &&
      layer.id !== ENVELOPE_3D_LAYER
    ) {
      map.setLayoutProperty(layer.id, 'visibility', 'none');
    }
  }

  if (!map.getLayer(BUILDING_LAYER_ID)) {
    const sourceId = findBuildingSource(map);
    if (sourceId) {
      map.addLayer({
        id: BUILDING_LAYER_ID,
        type: 'fill-extrusion',
        source: sourceId,
        'source-layer': 'building',
        minzoom: 14,
        paint: {
          'fill-extrusion-color': [
            'interpolate',
            ['linear'],
            ['coalesce', ['get', 'render_height'], ['get', 'height'], 12],
            0,
            '#dbe3ea',
            40,
            '#b7c2cd',
            120,
            '#94a3b1',
            260,
            '#7b8a9b',
          ],
          'fill-extrusion-height': [
            'coalesce',
            ['get', 'render_height'],
            ['get', 'height'],
            [
              'case',
              ['has', 'levels'],
              ['*', ['to-number', ['get', 'levels']], 3.5],
              12,
            ],
          ],
          'fill-extrusion-base': [
            'coalesce',
            ['get', 'render_min_height'],
            ['get', 'min_height'],
            0,
          ],
          'fill-extrusion-opacity': 0.72,
          'fill-extrusion-vertical-gradient': true,
        },
      });
    }
  }

  if (!map.getSource(CITY_SIBLING_BUILDINGS_SOURCE)) {
    map.addSource(CITY_SIBLING_BUILDINGS_SOURCE, {
      type: 'geojson',
      data: { type: 'FeatureCollection', features: [] },
    });
  }
  if (!map.getLayer(CITY_SIBLING_BUILDINGS_LAYER) && map.getLayer(BUILDING_LAYER_ID)) {
    const styleLayers = map.getStyle()?.layers ?? [];
    const buildingIndex = styleLayers.findIndex((layer) => layer.id === BUILDING_LAYER_ID);
    const beforeId = buildingIndex >= 0 ? styleLayers[buildingIndex + 1]?.id : undefined;
    map.addLayer(
      {
        id: CITY_SIBLING_BUILDINGS_LAYER,
        type: 'fill-extrusion',
        source: CITY_SIBLING_BUILDINGS_SOURCE,
        minzoom: 14,
        paint: {
          'fill-extrusion-color': [
            'interpolate',
            ['linear'],
            ['coalesce', ['get', 'render_height'], ['get', 'height'], 12],
            0,
            '#dbe3ea',
            40,
            '#b7c2cd',
            120,
            '#94a3b1',
            260,
            '#7b8a9b',
          ],
          'fill-extrusion-height': [
            'coalesce',
            ['get', 'render_height'],
            ['get', 'height'],
            [
              'case',
              ['has', 'levels'],
              ['*', ['to-number', ['get', 'levels']], 3.5],
              12,
            ],
          ],
          'fill-extrusion-base': [
            'coalesce',
            ['get', 'render_min_height'],
            ['get', 'min_height'],
            0,
          ],
          'fill-extrusion-opacity': 0.72,
          'fill-extrusion-vertical-gradient': true,
        },
      },
      beforeId,
    );
  }

  if (!map.getLayer('bkk-3d-zoning')) {
    map.addLayer(new BangkokThreeLayer());
  }

  if (!map.getSource(PARCEL_FILL_SOURCE)) {
    map.addSource(PARCEL_FILL_SOURCE, {
      type: 'geojson',
      data: { type: 'FeatureCollection', features: [] },
    });
  }
  if (!map.getSource(PARCEL_EDGE_SOURCE)) {
    map.addSource(PARCEL_EDGE_SOURCE, {
      type: 'geojson',
      data: { type: 'FeatureCollection', features: [] },
    });
  }
  if (!map.getSource(DRAW_LINE_SOURCE)) {
    map.addSource(DRAW_LINE_SOURCE, {
      type: 'geojson',
      data: { type: 'FeatureCollection', features: [] },
    });
  }
  if (!map.getSource(DRAW_POINT_SOURCE)) {
    map.addSource(DRAW_POINT_SOURCE, {
      type: 'geojson',
      data: { type: 'FeatureCollection', features: [] },
    });
  }
  if (!map.getSource(ENVELOPE_3D_SOURCE)) {
    map.addSource(ENVELOPE_3D_SOURCE, {
      type: 'geojson',
      data: { type: 'FeatureCollection', features: [] },
    });
  }
  if (!map.getSource(MASSING_3D_SOURCE)) {
    map.addSource(MASSING_3D_SOURCE, {
      type: 'geojson',
      data: { type: 'FeatureCollection', features: [] },
    });
  }

  if (!map.getLayer('parcel-fill')) {
    map.addLayer({
      id: 'parcel-fill',
      type: 'fill',
      source: PARCEL_FILL_SOURCE,
      paint: { 'fill-color': '#22d3ee', 'fill-opacity': 0.14 },
    });
  }
  if (!map.getLayer('parcel-outline')) {
    map.addLayer({
      id: 'parcel-outline',
      type: 'line',
      source: PARCEL_FILL_SOURCE,
      paint: {
        'line-color': '#22d3ee',
        'line-width': 2,
        'line-opacity': 0.85,
      },
    });
  }
  if (!map.getLayer('parcel-edges')) {
    map.addLayer({
      id: 'parcel-edges',
      type: 'line',
      source: PARCEL_EDGE_SOURCE,
      paint: {
        'line-color': [
          'case',
          ['get', 'isFrontage'],
          '#f59e0b',
          '#22d3ee',
        ],
        'line-width': ['case', ['get', 'isFrontage'], 6, 3.5],
        'line-opacity': 0.95,
      },
    });
  }
  if (!map.getLayer('parcel-edges-hit')) {
    map.addLayer({
      id: 'parcel-edges-hit',
      type: 'line',
      source: PARCEL_EDGE_SOURCE,
      paint: { 'line-color': '#000000', 'line-width': 18, 'line-opacity': 0.01 },
    });
  }
  if (!map.getLayer('parcel-draw-line')) {
    map.addLayer({
      id: 'parcel-draw-line',
      type: 'line',
      source: DRAW_LINE_SOURCE,
      paint: {
        'line-color': '#f97316',
        'line-width': 2.5,
        'line-dasharray': [2, 1.5],
      },
    });
  }
  if (!map.getLayer('parcel-draw-points')) {
    map.addLayer({
      id: 'parcel-draw-points',
      type: 'circle',
      source: DRAW_POINT_SOURCE,
      paint: {
        'circle-radius': 5,
        'circle-color': '#f97316',
        'circle-stroke-color': '#fff7ed',
        'circle-stroke-width': 2,
      },
    });
  }
  if (!map.getLayer(MASSING_3D_LAYER)) {
    map.addLayer({
      id: MASSING_3D_LAYER,
      type: 'fill-extrusion',
      source: MASSING_3D_SOURCE,
      paint: {
        'fill-extrusion-color': ['get', 'color'],
        'fill-extrusion-base': ['get', 'base'],
        'fill-extrusion-height': ['get', 'height'],
        'fill-extrusion-opacity': 0.94,
        'fill-extrusion-vertical-gradient': true,
      },
    });
  }
  if (!map.getLayer(ENVELOPE_3D_LAYER)) {
    map.addLayer({
      id: ENVELOPE_3D_LAYER,
      type: 'fill-extrusion',
      source: ENVELOPE_3D_SOURCE,
      paint: {
        'fill-extrusion-color': '#38bdf8',
        'fill-extrusion-base': ['get', 'base'],
        'fill-extrusion-height': ['get', 'height'],
        'fill-extrusion-opacity': 0.22,
        'fill-extrusion-vertical-gradient': false,
      },
    });
  }
}

function pointInRingLngLat(pt: LngLat, ring: LngLat[]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i]![0];
    const yi = ring[i]![1];
    const xj = ring[j]![0];
    const yj = ring[j]![1];
    const intersect =
      yi > pt[1] !== yj > pt[1] &&
      pt[0] < ((xj - xi) * (pt[1] - yi)) / (yj - yi + 1e-18) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function segmentsCrossLngLat(a: LngLat, b: LngLat, c: LngLat, d: LngLat): boolean {
  const ccw = (p1: LngLat, p2: LngLat, p3: LngLat) =>
    (p3[1] - p1[1]) * (p2[0] - p1[0]) > (p2[1] - p1[1]) * (p3[0] - p1[0]);
  return ccw(a, c, d) !== ccw(b, c, d) && ccw(a, b, c) !== ccw(a, b, d);
}

function buildingOverlapsParcel(buildingRing: number[][], parcelRing: LngLat[]): boolean {
  if (parcelRing.length < 3 || buildingRing.length < 3) return false;
  const pts: LngLat[] = buildingRing.map((c) => [c[0]!, c[1]!]);
  // Fast bounding-box rejection
  let pMinX = Infinity, pMaxX = -Infinity, pMinY = Infinity, pMaxY = -Infinity;
  for (const [x, y] of parcelRing) {
    if (x < pMinX) pMinX = x;
    if (x > pMaxX) pMaxX = x;
    if (y < pMinY) pMinY = y;
    if (y > pMaxY) pMaxY = y;
  }
  let bMinX = Infinity, bMaxX = -Infinity, bMinY = Infinity, bMaxY = -Infinity;
  let cx = 0, cy = 0;
  for (const [x, y] of pts) {
    if (x < bMinX) bMinX = x;
    if (x > bMaxX) bMaxX = x;
    if (y < bMinY) bMinY = y;
    if (y > bMaxY) bMaxY = y;
    cx += x;
    cy += y;
  }
  if (bMaxX < pMinX || bMinX > pMaxX || bMaxY < pMinY || bMinY > pMaxY) return false;
  if (pointInRingLngLat([cx / pts.length, cy / pts.length], parcelRing)) return true;
  for (const p of pts) {
    if (pointInRingLngLat(p, parcelRing)) return true;
  }
  for (const p of parcelRing) {
    if (pointInRingLngLat(p, pts)) return true;
  }
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i]!;
    const b = pts[(i + 1) % pts.length]!;
    for (let j = 0; j < parcelRing.length; j++) {
      const c = parcelRing[j]!;
      const d = parcelRing[(j + 1) % parcelRing.length]!;
      if (segmentsCrossLngLat(a, b, c, d)) return true;
    }
  }
  return false;
}

function distPointToSegmentDeg(pt: LngLat, a: LngLat, b: LngLat): number {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const lengthSquared = dx * dx + dy * dy;
  const t =
    lengthSquared === 0
      ? 0
      : Math.max(
          0,
          Math.min(1, ((pt[0] - a[0]) * dx + (pt[1] - a[1]) * dy) / lengthSquared),
        );
  return Math.hypot(pt[0] - (a[0] + t * dx), pt[1] - (a[1] + t * dy));
}

function minDistanceToRingEdges(pt: LngLat, ring: LngLat[]): number {
  let minDistance = Infinity;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i]!;
    const b = ring[(i + 1) % ring.length]!;
    minDistance = Math.min(minDistance, distPointToSegmentDeg(pt, a, b));
  }
  return minDistance;
}

/** Parameter `t` along `a -> b` where segment `ab` meets segment `cd`, or null. */
function segmentIntersectionT(a: LngLat, b: LngLat, c: LngLat, d: LngLat): number | null {
  const rx = b[0] - a[0];
  const ry = b[1] - a[1];
  const sx = d[0] - c[0];
  const sy = d[1] - c[1];
  const denominator = rx * sy - ry * sx;
  if (Math.abs(denominator) < 1e-18) return null;
  const qx = c[0] - a[0];
  const qy = c[1] - a[1];
  const t = (qx * sy - qy * sx) / denominator;
  const u = (qx * ry - qy * rx) / denominator;
  if (t > 0 && t < 1 && u >= 0 && u <= 1) return t;
  return null;
}

function lerpLngLat(a: LngLat, b: LngLat, t: number): LngLat {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
}

function lineStringsFromGeometry(geometry: {
  type: string;
  coordinates?: unknown;
}): LngLat[][] {
  if (geometry.type === 'LineString') {
    return [
      (geometry.coordinates as number[][]).map((c): LngLat => [c[0]!, c[1]!]),
    ];
  }
  if (geometry.type === 'MultiLineString') {
    return (geometry.coordinates as number[][][]).map((line) =>
      line.map((c): LngLat => [c[0]!, c[1]!]),
    );
  }
  return [];
}

/**
 * True when a mapped public road runs through the parcel interior. Road
 * centrelines that merely touch or follow the frontage edge stay false thanks
 * to the interior margin, and service roads / paths are excluded entirely.
 */
function parcelCrossesPublicRoad(map: maplibregl.Map, parcelRing: LngLat[]): boolean {
  try {
    if (parcelRing.length < 3) return false;
    const sourceId = findSourceForLayer(map, 'transportation');
    if (!sourceId) return false;
    const features = map.querySourceFeatures(sourceId, { sourceLayer: 'transportation' });
    for (const feature of features) {
      const roadClass = feature.properties?.['class'];
      if (typeof roadClass !== 'string' || !PUBLIC_ROAD_CLASSES.has(roadClass)) continue;
      for (const line of lineStringsFromGeometry(feature.geometry)) {
        for (let i = 0; i < line.length - 1; i++) {
          const a = line[i]!;
          const b = line[i + 1]!;
          // Exact parametric clipping: a long road segment can span the whole
          // parcel with both endpoints and its midpoint outside the ring, so
          // test every sub-segment midpoint between edge intersections.
          const intersectionTs: number[] = [];
          for (let j = 0; j < parcelRing.length; j++) {
            const c = parcelRing[j]!;
            const d = parcelRing[(j + 1) % parcelRing.length]!;
            const t = segmentIntersectionT(a, b, c, d);
            if (t !== null) intersectionTs.push(t);
          }
          intersectionTs.sort((left, right) => left - right);
          const stops = [0, ...intersectionTs, 1];
          const candidates: LngLat[] = [a, b];
          for (let k = 0; k < stops.length - 1; k++) {
            candidates.push(lerpLngLat(a, b, (stops[k]! + stops[k + 1]!) / 2));
          }
          for (const candidate of candidates) {
            if (
              pointInRingLngLat(candidate, parcelRing) &&
              minDistanceToRingEdges(candidate, parcelRing) >= MIN_INTERIOR_MARGIN_DEG
            ) {
              return true;
            }
          }
        }
      }
    }
    return false;
  } catch {
    return false;
  }
}

function buildFilteredContextGeoJson(
  parcelRing: LngLat[],
  hideOverlapping: boolean,
): FeatureCollection {
  const raw = sw38Context as unknown as FeatureCollection;
  if (!hideOverlapping || parcelRing.length < 3) return raw;
  return {
    type: 'FeatureCollection',
    features: raw.features.filter((feature) => {
      if (feature.properties?.['kind'] !== 'building') return true;
      if (feature.geometry.type !== 'Polygon') return true;
      const outer = feature.geometry.coordinates[0];
      if (!outer) return true;
      return !buildingOverlapsParcel(outer, parcelRing);
    }),
  };
}

function updateContextForParcel(
  map: maplibregl.Map,
  parcelRing: LngLat[],
  hideOverlapping: boolean,
): void {
  const source = map.getSource(SW38_CONTEXT_SOURCE) as maplibregl.GeoJSONSource | undefined;
  if (!source) return;
  source.setData(buildFilteredContextGeoJson(parcelRing, hideOverlapping));
}

function installSw38ContextLayers(
  map: maplibregl.Map,
  hidePresetParcelBuildings: boolean,
  activeParcelRing: LngLat[] = [],
): void {
  if (!map.getSource(SW38_CONTEXT_SOURCE)) {
    map.addSource(SW38_CONTEXT_SOURCE, {
      type: 'geojson',
      data: buildFilteredContextGeoJson(activeParcelRing, hidePresetParcelBuildings),
    });
  }

  const beforeId = map.getLayer('parcel-fill') ? 'parcel-fill' : undefined;

  if (!map.getLayer(SW38_ROADS_LAYER_ID)) {
    map.addLayer(
      {
        id: SW38_ROADS_LAYER_ID,
        type: 'line',
        source: SW38_CONTEXT_SOURCE,
        filter: ['==', ['get', 'kind'], 'road'],
        paint: {
          'line-color': '#64748b',
          'line-width': [
            'interpolate',
            ['linear'],
            ['zoom'],
            14,
            0.6,
            17,
            2.2,
            18,
            3.2,
          ],
          'line-opacity': 0.55,
        },
      },
      beforeId,
    );
  }

  if (!map.getLayer(SW38_BUILDINGS_LAYER_ID)) {
    map.addLayer(
      {
        id: SW38_BUILDINGS_LAYER_ID,
        type: 'fill-extrusion',
        source: SW38_CONTEXT_SOURCE,
        filter: ['==', ['get', 'kind'], 'building'],
        paint: {
          'fill-extrusion-color': [
            'interpolate',
            ['linear'],
            ['coalesce', ['get', 'heightM'], 8],
            0,
            '#cbd5e1',
            40,
            '#94a3b8',
            120,
            '#64748b',
          ],
          'fill-extrusion-height': ['coalesce', ['get', 'heightM'], 8],
          'fill-extrusion-base': 0,
          'fill-extrusion-opacity': 0.88,
          'fill-extrusion-vertical-gradient': true,
        },
      },
      map.getLayer(MASSING_3D_LAYER) ? MASSING_3D_LAYER : undefined,
    );
  }

  if (map.getLayer(SW38_BUILDINGS_LAYER_ID)) {
    map.setFilter(
      SW38_BUILDINGS_LAYER_ID,
      hidePresetParcelBuildings
        ? [
            'all',
            ['==', ['get', 'kind'], 'building'],
            ['!=', ['get', 'insidePresetParcel'], true],
          ]
        : ['==', ['get', 'kind'], 'building'],
    );
  }
}

function findSourceForLayer(map: maplibregl.Map, sourceLayer: string): string | null {
  const style = map.getStyle();
  for (const layer of style.layers ?? []) {
    const candidate = layer as { source?: unknown; 'source-layer'?: unknown };
    if (
      candidate['source-layer'] === sourceLayer &&
      typeof candidate.source === 'string'
    ) {
      return candidate.source;
    }
  }
  for (const [id, source] of Object.entries(style.sources ?? {})) {
    if (source.type === 'vector') return id;
  }
  return null;
}

function findBuildingSource(map: maplibregl.Map): string | null {
  return findSourceForLayer(map, 'building');
}

/**
 * City-wide demolition mask: hides OSM building footprints that overlap the
 * active parcel so a custom plot never renders inside an existing tower.
 */
interface CityBuildingOverlapState {
  overlappingIds: (string | number)[];
  siblingFeatures: Feature<Polygon>[];
  signature: string;
}

const SIBLING_BUILDING_PROPERTIES = [
  'render_height',
  'height',
  'levels',
  'render_min_height',
  'min_height',
] as const;

function computeCityBuildingOverlap(
  map: maplibregl.Map,
  parcelRing: LngLat[],
  hideOverlapping: boolean,
): CityBuildingOverlapState {
  if (!hideOverlapping || parcelRing.length < 3) {
    return { overlappingIds: [], siblingFeatures: [], signature: 'all' };
  }

  const overlappingIdSet = new Set<string | number>();
  const siblingFeatures: Feature<Polygon>[] = [];
  const sourceId = findBuildingSource(map);
  if (sourceId) {
    try {
      const features = map.querySourceFeatures(sourceId, { sourceLayer: 'building' });
      for (const feature of features) {
        const id = feature.id;
        if (typeof id !== 'number' && typeof id !== 'string') continue;
        const geometry = feature.geometry;
        const polygons: number[][][][] =
          geometry.type === 'Polygon'
            ? [geometry.coordinates]
            : geometry.type === 'MultiPolygon'
              ? geometry.coordinates
              : [];
        let overlapsFeature = false;
        for (const polygon of polygons) {
          const outer = polygon[0];
          if (outer && buildingOverlapsParcel(outer, parcelRing)) {
            overlapsFeature = true;
            break;
          }
        }
        if (!overlapsFeature) continue;
        overlappingIdSet.add(id);
        if (geometry.type === 'MultiPolygon') {
          for (const polygon of polygons) {
            const outer = polygon[0];
            if (!outer || buildingOverlapsParcel(outer, parcelRing)) continue;
            const properties: NonNullable<Feature<Polygon>['properties']> = {};
            for (const key of SIBLING_BUILDING_PROPERTIES) {
              const value = feature.properties?.[key];
              if (value !== undefined) properties[key] = value;
            }
            siblingFeatures.push({
              type: 'Feature',
              properties,
              geometry: { type: 'Polygon', coordinates: polygon },
            });
          }
        }
      }
    } catch {
      /* source not ready */
    }
  }

  const overlappingIds = [...overlappingIdSet];
  const signature = `${overlappingIds.map(String).sort().join('|')}#${siblingFeatures.length}`;
  return { overlappingIds, siblingFeatures, signature };
}

function updateCityBuildingFilter(
  map: maplibregl.Map,
  parcelRing: LngLat[],
  hideOverlapping: boolean,
): string {
  if (!map.getLayer(BUILDING_LAYER_ID)) return 'missing';
  const state = computeCityBuildingOverlap(map, parcelRing, hideOverlapping);
  const siblingSource = map.getSource(CITY_SIBLING_BUILDINGS_SOURCE) as
    | maplibregl.GeoJSONSource
    | undefined;
  siblingSource?.setData({ type: 'FeatureCollection', features: state.siblingFeatures });

  const filterExpr =
    state.overlappingIds.length > 0
      ? ['!', ['in', ['id'], ['literal', state.overlappingIds]]]
      : null;

  try {
    map.setFilter(BUILDING_LAYER_ID, filterExpr as maplibregl.FilterSpecification | null);
  } catch {
    /* ignore on fallback style */
  }
  return state.signature;
}

function updateParcelData(
  map: maplibregl.Map,
  ring: LngLat[],
  frontage: number[],
): void {
  const fillSource = map.getSource(PARCEL_FILL_SOURCE);
  const edgeSource = map.getSource(PARCEL_EDGE_SOURCE);
  if (!fillSource || !edgeSource) return;

  const first = ring[0];
  const polygonFeatures: Feature<Polygon>[] = [];
  if (ring.length >= 3 && first) {
    polygonFeatures.push({
      type: 'Feature',
      properties: {},
      geometry: { type: 'Polygon', coordinates: [[...ring, first]] },
    });
  }
  const fillData: FeatureCollection<Polygon> = {
    type: 'FeatureCollection',
    features: polygonFeatures,
  };
  (fillSource as maplibregl.GeoJSONSource).setData(fillData);

  const frontageSet = new Set(frontage);
  const edgeFeatures: Feature<LineString, EdgeProperties>[] = [];
  ring.forEach((start, index) => {
    const end = ring[(index + 1) % ring.length];
    if (!end) return;
    edgeFeatures.push({
      type: 'Feature',
      properties: { edgeIndex: index, isFrontage: frontageSet.has(index) },
      geometry: { type: 'LineString', coordinates: [start, end] },
    });
  });
  const edgeData: FeatureCollection<LineString, EdgeProperties> = {
    type: 'FeatureCollection',
    features: edgeFeatures,
  };
  (edgeSource as maplibregl.GeoJSONSource).setData(edgeData);
}

function updateDrawData(map: maplibregl.Map, points: LngLat[]): void {
  const lineSource = map.getSource(DRAW_LINE_SOURCE);
  const pointSource = map.getSource(DRAW_POINT_SOURCE);
  if (lineSource) {
    const lineFeatures: Feature<LineString>[] =
      points.length >= 2
        ? [
            {
              type: 'Feature',
              properties: {},
              geometry: { type: 'LineString', coordinates: points },
            },
          ]
        : [];
    const lineData: FeatureCollection<LineString> = {
      type: 'FeatureCollection',
      features: lineFeatures,
    };
    (lineSource as maplibregl.GeoJSONSource).setData(lineData);
  }
  if (pointSource) {
    const pointFeatures: Feature<Point>[] = points.map((point) => ({
      type: 'Feature',
      properties: {},
      geometry: { type: 'Point', coordinates: point },
    }));
    const pointData: FeatureCollection<Point> = {
      type: 'FeatureCollection',
      features: pointFeatures,
    };
    (pointSource as maplibregl.GeoJSONSource).setData(pointData);
  }
}

function rebuildParcelMarkers(
  map: maplibregl.Map,
  ring: LngLat[],
  markers: maplibregl.Marker[],
  callbacks: MarkerCallbacks,
): void {
  markers.forEach((marker) => marker.remove());
  markers.length = 0;

  ring.forEach((coordinate, index) => {
    const vertexElement = createHandleElement('vertex');
    const vertexMarker = new maplibregl.Marker({
      element: vertexElement,
      draggable: true,
      anchor: 'center',
    })
      .setLngLat(coordinate)
      .addTo(map);

    vertexMarker.on('dragend', () => {
      const placed = vertexMarker.getLngLat();
      const next = ring.map((point, pointIndex): LngLat =>
        pointIndex === index ? [placed.lng, placed.lat] : point,
      );
      callbacks.onParcelChange?.(next);
    });

    vertexElement.addEventListener('contextmenu', (event) => {
      event.preventDefault();
      event.stopPropagation();
      if (ring.length <= 3) return;
      callbacks.onParcelChange?.(
        ring.filter((_, pointIndex) => pointIndex !== index),
        remapFrontageAfterVertexDelete(
          callbacks.frontageEdgeIndices,
          ring.length,
          index,
        ),
      );
    });

    markers.push(vertexMarker);

    const next = ring[(index + 1) % ring.length];
    if (!next) return;
    const midpoint: LngLat = [
      (coordinate[0] + next[0]) / 2,
      (coordinate[1] + next[1]) / 2,
    ];
    const midpointElement = createHandleElement('midpoint');
    const midpointMarker = new maplibregl.Marker({
      element: midpointElement,
      anchor: 'center',
    })
      .setLngLat(midpoint)
      .addTo(map);
    midpointElement.addEventListener('click', (event) => {
      event.stopPropagation();
      const nextRing = [...ring];
      nextRing.splice(index + 1, 0, midpoint);
      callbacks.onParcelChange?.(
        nextRing,
        remapFrontageAfterSplit(callbacks.frontageEdgeIndices, index),
      );
    });
    markers.push(midpointMarker);
  });
}

const FROSTED_GLASS = 'rgba(255, 255, 255, 0.92)';
const HAIRLINE = '1px solid rgba(0, 0, 0, 0.08)';
const INK = '#222222';
const MUTED_INK = '#555555';

const panelStyle: React.CSSProperties = {
  position: 'absolute',
  top: 10,
  left: 10,
  zIndex: 5,
  display: 'flex',
  alignItems: 'center',
  flexWrap: 'wrap',
  gap: 4,
  maxWidth: 'calc(100% - 96px)',
  padding: '5px 6px',
  borderRadius: 8,
  background: FROSTED_GLASS,
  border: HAIRLINE,
  color: INK,
  font: '500 11px/1.2 system-ui, sans-serif',
  boxShadow: '0 1px 2px rgba(0,0,0,0.04), 0 2px 6px rgba(0,0,0,0.04)',
  backdropFilter: 'blur(8px)',
  WebkitBackdropFilter: 'blur(8px)',
};

const buttonStyle: React.CSSProperties = {
  padding: '3px 7px',
  borderRadius: 6,
  border: HAIRLINE,
  background: 'rgba(255, 255, 255, 0.72)',
  color: INK,
  fontSize: 11,
  fontWeight: 600,
  lineHeight: 1.3,
  cursor: 'pointer',
  whiteSpace: 'nowrap',
};

const pillStyle = (active: boolean): React.CSSProperties => ({  padding: '3px 7px',
  borderRadius: 9999,
  border: active ? '1px solid rgba(2, 132, 199, 0.35)' : HAIRLINE,
  background: active ? 'rgba(2, 132, 199, 0.10)' : 'rgba(255, 255, 255, 0.6)',
  color: active ? '#0369a1' : MUTED_INK,
  fontSize: 10,
  fontWeight: 600,
  lineHeight: 1.3,
  cursor: 'pointer',
  whiteSpace: 'nowrap',
});

function ToolbarDivider(): React.ReactElement {
  return (
    <span
      aria-hidden="true"
      className="mx-0.5 h-3.5 w-px shrink-0 self-center bg-black/10"
    />
  );
}

const LEGEND_ITEMS: { key: 'parcel' | 'frontage' | 'envelope' | 'massing'; color: string; label: string }[] = [
  { key: 'parcel', color: '#22d3ee', label: 'Parcel' },
  { key: 'frontage', color: '#f59e0b', label: 'Frontage' },
  { key: 'envelope', color: '#38bdf8', label: 'Envelope' },
  { key: 'massing', color: '#0284c7', label: 'Floor Slabs' },
];

export default function BangkokMap3D(props: BangkokMap3DProps): React.JSX.Element {
  const {
    center = DEFAULT_CENTER,
    origin,
    evalId = 'unspecified',
    parcelRing,
    frontageEdgeIndices,
    drawMode = false,
    envelopeSlices,
    floorPlates,
    activeConceptName,
    activeConceptStatus,
    activeConceptHeightM,
    activeConceptFloors,
    showEnvelope = true,
    showMassing = true,
    showSurroundingBuildings = true,
    hidePresetParcelBuildings = true,
    modeledSetbacks,
    onParcelChange,
    onToggleFrontageEdge,
    onRoadOverlapChange,
  } = props;

  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const threeLayerRef = useRef<BangkokThreeLayer | null>(null);
  const markersRef = useRef<maplibregl.Marker[]>([]);
  const drawPointsRef = useRef<LngLat[]>([]);
  const drawModeRef = useRef(drawMode);
  const finishDrawRef = useRef<() => void>(() => {});
  const clearDrawRef = useRef<() => void>(() => {});
  const propsRef = useRef(props);
  propsRef.current = props;

  const callbacksRef = useRef({ onParcelChange, onToggleFrontageEdge, onRoadOverlapChange });
  callbacksRef.current = { onParcelChange, onToggleFrontageEdge, onRoadOverlapChange };

  const [envelopeVisible, setEnvelopeVisible] = useState(showEnvelope);
  const [massingVisible, setMassingVisible] = useState(showMassing);
  const [buildingsVisible, setBuildingsVisible] = useState(showSurroundingBuildings);
  const [editMode, setEditMode] = useState(false);
  const [drawPointsCount, setDrawPointsCount] = useState(0);

  // Draw and edit are strictly mutually exclusive: a stale vertex/midpoint
  // handle must never remain clickable while the user is drawing a new ring.
  useEffect(() => {
    if (drawMode) setEditMode(false);
  }, [drawMode]);
  const buildingsVisibleRef = useRef(buildingsVisible);
  buildingsVisibleRef.current = buildingsVisible;
  const lastCityFilterSignatureRef = useRef<string | null>(null);
  const lastRoadOverlapRef = useRef<boolean | null>(null);

  const refreshParcelDerived = useCallback(
    (map: maplibregl.Map, parcelRingArg: LngLat[], hideOverlapping: boolean): void => {
      lastCityFilterSignatureRef.current = updateCityBuildingFilter(
        map,
        parcelRingArg,
        hideOverlapping,
      );
      const crosses = parcelCrossesPublicRoad(map, parcelRingArg);
      lastRoadOverlapRef.current = crosses;
      callbacksRef.current.onRoadOverlapChange?.(crosses);
    },
    [],
  );

  const ring = useMemo(() => openRing(parcelRing), [parcelRing]);
  const originLng = origin?.[0] ?? center[0];
  const originLat = origin?.[1] ?? center[1];

  useEffect(() => {
    setEnvelopeVisible(showEnvelope);
  }, [showEnvelope]);
  useEffect(() => {
    setMassingVisible(showMassing);
  }, [showMassing]);
  useEffect(() => {
    setBuildingsVisible(showSurroundingBuildings);
  }, [showSurroundingBuildings]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const initial = propsRef.current;
    const map = new maplibregl.Map({
      container,
      style: STYLE_URL,
      center: initial.center ?? DEFAULT_CENTER,
      zoom: initial.zoom ?? 17.2,
      pitch: initial.pitch ?? 54,
      bearing: initial.bearing ?? 35,
      canvasContextAttributes: { antialias: true, preserveDrawingBuffer: true },
      attributionControl: { compact: true },
    });
    mapRef.current = map;
    drawModeRef.current = initial.drawMode ?? false;
    threeLayerRef.current = new BangkokThreeLayer();

    map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), 'top-right');
    map.addControl(new maplibregl.ScaleControl({ unit: 'metric' }), 'bottom-right');

    // Keep the WebGL drawing buffer in sync with responsive layout changes so
    // pointer picking and vertex dragging stay aligned with the rendered scene.
    const resizeObserver = new ResizeObserver(() => {
      map.resize();
    });
    resizeObserver.observe(container);

    const syncCityBuildingLayer = (): void => {
      if (!map.getLayer(BUILDING_LAYER_ID)) return;
      const c = map.getCenter();
      const insideSw38Bundle =
        Math.abs(c.lng - DEFAULT_CENTER[0]) < 0.003 &&
        Math.abs(c.lat - DEFAULT_CENTER[1]) < 0.0029;
      const showCity = buildingsVisibleRef.current && (!map.getLayer(SW38_BUILDINGS_LAYER_ID) || !insideSw38Bundle);
      map.setLayoutProperty(BUILDING_LAYER_ID, 'visibility', showCity ? 'visible' : 'none');
      if (map.getLayer(CITY_SIBLING_BUILDINGS_LAYER)) {
        map.setLayoutProperty(
          CITY_SIBLING_BUILDINGS_LAYER,
          'visibility',
          showCity ? 'visible' : 'none',
        );
      }
      if (showCity) {
        map.setPaintProperty(BUILDING_LAYER_ID, 'fill-extrusion-opacity', 0.72);
      }
    };

    const onStyleLoad = (): void => {
      styleReady = true;
      if (fallbackTimer !== null) {
        window.clearTimeout(fallbackTimer);
        fallbackTimer = null;
      }
      installStyleLayers(map);
      installSw38ContextLayers(
        map,
        propsRef.current.hidePresetParcelBuildings ?? true,
        openRing(propsRef.current.parcelRing),
      );
      if (map.getLayer(SW38_BUILDINGS_LAYER_ID)) {
        map.setLayoutProperty(
          SW38_BUILDINGS_LAYER_ID,
          'visibility',
          buildingsVisibleRef.current ? 'visible' : 'none',
        );
      }
      syncCityBuildingLayer();
      {
        const activeRing = openRing(propsRef.current.parcelRing);
        refreshParcelDerived(
          map,
          activeRing,
          propsRef.current.hidePresetParcelBuildings ?? true,
        );
      }
      updateParcelData(
        map,
        openRing(propsRef.current.parcelRing),
        propsRef.current.frontageEdgeIndices ?? [],
      );
      updateDrawData(map, drawPointsRef.current);
      {
        const current = propsRef.current;
        const orig: LngLat = current.origin ?? current.center ?? DEFAULT_CENTER;
        updateNative3DLayers(
          map,
          orig,
          current.envelopeSlices,
          current.floorPlates,
          current.showEnvelope ?? true,
          current.showMassing ?? true,
        );
      }
      container.setAttribute('data-map-ready', 'true');
      map.triggerRepaint();
    };

    let styleReady = false;
    let fallbackTimer: number | null = window.setTimeout(() => {
      fallbackTimer = null;
      if (!styleReady) map.setStyle(FALLBACK_STYLE);
    }, 2000);

    const onMoveEnd = (): void => {
      syncCityBuildingLayer();
      const activeRing = openRing(propsRef.current.parcelRing);
      refreshParcelDerived(
        map,
        activeRing,
        propsRef.current.hidePresetParcelBuildings ?? true,
      );
    };

    // Tiles streaming in after a move can change both the building overlap set
    // and the road-crossing result. Recompute on idle, but only repaint when the
    // signature or boolean actually changed, so idle can never self-trigger.
    const onIdle = (): void => {
      const activeRing = openRing(propsRef.current.parcelRing);
      const hideOverlapping = propsRef.current.hidePresetParcelBuildings ?? true;
      const state = computeCityBuildingOverlap(map, activeRing, hideOverlapping);
      if (state.signature !== lastCityFilterSignatureRef.current) {
        lastCityFilterSignatureRef.current = state.signature;
        updateCityBuildingFilter(map, activeRing, hideOverlapping);
      }
      const crosses = parcelCrossesPublicRoad(map, activeRing);
      if (crosses !== lastRoadOverlapRef.current) {
        lastRoadOverlapRef.current = crosses;
        callbacksRef.current.onRoadOverlapChange?.(crosses);
      }
    };

    map.on('style.load', onStyleLoad);
    map.on('moveend', onMoveEnd);
    map.on('idle', onIdle);
    map.on('error', () => {
      if (!styleReady) {
        styleReady = true;
        if (fallbackTimer !== null) {
          window.clearTimeout(fallbackTimer);
          fallbackTimer = null;
        }
        map.setStyle(FALLBACK_STYLE);
      }
    });

    map.on('click', 'parcel-edges-hit', (event) => {
      if (drawModeRef.current) return;
      const feature = event.features?.[0];
      if (!feature) return;
      const raw = feature.properties?.['edgeIndex'];
      const edgeIndex = typeof raw === 'number' ? raw : Number(raw);
      if (Number.isFinite(edgeIndex)) {
        callbacksRef.current.onToggleFrontageEdge?.(edgeIndex);
      }
    });
    map.on('mouseenter', 'parcel-edges-hit', () => {
      map.getCanvas().style.cursor = drawModeRef.current ? 'crosshair' : 'pointer';
    });
    map.on('mouseleave', 'parcel-edges-hit', () => {
      map.getCanvas().style.cursor = '';
    });

    return () => {
      if (fallbackTimer !== null) window.clearTimeout(fallbackTimer);
      resizeObserver.disconnect();
      map.off('style.load', onStyleLoad);
      map.off('moveend', onMoveEnd);
      map.off('idle', onIdle);
      markersRef.current.forEach((marker) => marker.remove());
      markersRef.current = [];
      map.remove();
      mapRef.current = null;
      threeLayerRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    updateParcelData(map, ring, frontageEdgeIndices ?? []);
    updateContextForParcel(map, ring, hidePresetParcelBuildings);
    refreshParcelDerived(map, ring, hidePresetParcelBuildings);
    if (!editMode || drawMode) {
      markersRef.current.forEach((marker) => marker.remove());
      markersRef.current = [];
      return;
    }
    rebuildParcelMarkers(map, ring, markersRef.current, {
      onParcelChange: (next, nextFrontage) =>
        callbacksRef.current.onParcelChange?.(next, nextFrontage),
      frontageEdgeIndices: frontageEdgeIndices ?? [],
    });
  }, [ring, frontageEdgeIndices, hidePresetParcelBuildings, editMode, drawMode, refreshParcelDerived]);

  useEffect(() => {
    drawModeRef.current = drawMode;
    const map = mapRef.current;
    if (!map) return;

    if (!drawMode) {
      drawPointsRef.current = [];
      setDrawPointsCount(0);
      updateDrawData(map, []);
      finishDrawRef.current = () => {};
      clearDrawRef.current = () => {};
      return;
    }

    map.doubleClickZoom.disable();
    map.getCanvas().style.cursor = 'crosshair';

    const finishDraw = (): void => {
      const points = drawPointsRef.current;
      if (points.length < 3) {
        drawPointsRef.current = [];
        setDrawPointsCount(0);
        updateDrawData(map, []);
        return;
      }
      const nextRing = [...points];
      const first = nextRing[0];
      const last = nextRing[nextRing.length - 1];
      if (
        first &&
        last &&
        nextRing.length > 3 &&
        pixelDistance(map.project(first), map.project(last)) < 6
      ) {
        nextRing.pop();
      }
      drawPointsRef.current = [];
      setDrawPointsCount(0);
      updateDrawData(map, []);
      callbacksRef.current.onParcelChange?.(nextRing);
    };

    const onClick = (event: maplibregl.MapMouseEvent): void => {
      if (event.originalEvent.detail > 1) return;
      const point: LngLat = [event.lngLat.lng, event.lngLat.lat];
      const points = drawPointsRef.current;
      const first = points[0];
      if (first && points.length >= 3) {
        if (pixelDistance(map.project(first), event.point) < 12) {
          finishDraw();
          return;
        }
      }
      const last = points[points.length - 1];
      if (last && pixelDistance(map.project(last), event.point) < 4) return;
      points.push(point);
      setDrawPointsCount(points.length);
      updateDrawData(map, points);
    };

    const onDoubleClick = (event: maplibregl.MapMouseEvent): void => {
      event.preventDefault();
      finishDraw();
    };

    map.on('click', onClick);
    map.on('dblclick', onDoubleClick);
    finishDrawRef.current = finishDraw;
    clearDrawRef.current = () => {
      drawPointsRef.current = [];
      setDrawPointsCount(0);
      updateDrawData(map, []);
    };

    return () => {
      map.off('click', onClick);
      map.off('dblclick', onDoubleClick);
      map.doubleClickZoom.enable();
      map.getCanvas().style.cursor = '';
    };
  }, [drawMode]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    updateNative3DLayers(
      map,
      [originLng, originLat],
      envelopeSlices,
      floorPlates,
      envelopeVisible,
      massingVisible,
    );
  }, [
    ring,
    envelopeSlices,
    floorPlates,
    originLng,
    originLat,
    envelopeVisible,
    massingVisible,
  ]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (map.getLayer(SW38_BUILDINGS_LAYER_ID)) {
      map.setLayoutProperty(
        SW38_BUILDINGS_LAYER_ID,
        'visibility',
        buildingsVisible ? 'visible' : 'none',
      );
    }
    if (map.getLayer(BUILDING_LAYER_ID)) {
      const c = map.getCenter();
      const insideSw38Bundle =
        Math.abs(c.lng - DEFAULT_CENTER[0]) < 0.003 &&
        Math.abs(c.lat - DEFAULT_CENTER[1]) < 0.0029;
      const showCity = buildingsVisible && (!map.getLayer(SW38_BUILDINGS_LAYER_ID) || !insideSw38Bundle);
      map.setLayoutProperty(BUILDING_LAYER_ID, 'visibility', showCity ? 'visible' : 'none');
      if (map.getLayer(CITY_SIBLING_BUILDINGS_LAYER)) {
        map.setLayoutProperty(
          CITY_SIBLING_BUILDINGS_LAYER,
          'visibility',
          showCity ? 'visible' : 'none',
        );
      }
      if (showCity) {
        map.setPaintProperty(BUILDING_LAYER_ID, 'fill-extrusion-opacity', 0.72);
      }
    }
  }, [buildingsVisible]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !map.getLayer(SW38_BUILDINGS_LAYER_ID)) return;
    map.setFilter(
      SW38_BUILDINGS_LAYER_ID,
      hidePresetParcelBuildings
        ? [
            'all',
            ['==', ['get', 'kind'], 'building'],
            ['!=', ['get', 'insidePresetParcel'], true],
          ]
        : ['==', ['get', 'kind'], 'building'],
    );
  }, [hidePresetParcelBuildings]);

  const resetToParcel = useCallback((): void => {
    const map = mapRef.current;
    if (!map) return;
    const currentRing = openRing(propsRef.current.parcelRing);
    const first = currentRing[0];
    if (currentRing.length >= 3 && first) {
      const bounds = currentRing.reduce(
        (accumulator, coordinate) => accumulator.extend(coordinate),
        new maplibregl.LngLatBounds(first, first),
      );
      map.fitBounds(bounds, {
        padding: { top: 110, bottom: 70, left: 48, right: 48 },
        maxZoom: 17.2,
        pitch: propsRef.current.pitch ?? 56,
        bearing: propsRef.current.bearing ?? -25,
        duration: 700,
      });
      return;
    }
    map.flyTo({
      center: propsRef.current.center ?? DEFAULT_CENTER,
      zoom: 17.2,
      pitch: 56,
      bearing: -25,
      duration: 700,
    });
  }, []);

  const jumpToNeighborhood = useCallback((center: LngLat): void => {
    // Camera-only: the active parcel and `evalId` stay untouched.
    mapRef.current?.flyTo({
      center,
      zoom: 17.0,
      pitch: 0,
      bearing: 0,
      duration: 700,
    });
  }, []);

  const topDown = useCallback((): void => {
    mapRef.current?.easeTo({ pitch: 0, bearing: 0, zoom: 18.2, duration: 600 });
  }, []);

  const isometric = useCallback((): void => {
    mapRef.current?.easeTo({ pitch: 56, bearing: -25, zoom: 17.2, duration: 600 });
  }, []);

  const toggleEditMode = useCallback((): void => {
    if (drawMode) return;
    setEditMode((previous) => {
      const next = !previous;
      if (next) {
        // Plan view keeps vertex dragging accurate and prevents HTML handles
        // from floating across 3D facades.
        mapRef.current?.easeTo({ pitch: 0, bearing: 0, duration: 550 });
      }
      return next;
    });
  }, [drawMode]);

  const visibleLegendItems = LEGEND_ITEMS.filter((item) =>
    item.key === 'envelope'
      ? envelopeVisible
      : item.key === 'massing'
        ? massingVisible
        : true,
  );

  return (
    <div className="relative flex h-full w-full flex-col overflow-hidden lg:block">
      <div className="relative min-h-0 flex-1 lg:absolute lg:inset-0">
        <div ref={containerRef} style={{ position: 'absolute', inset: 0 }} />

      <div style={panelStyle} data-testid="viewport-controls">
        <button type="button" style={buttonStyle} onClick={resetToParcel}>
          Reset view
        </button>
        <button type="button" style={buttonStyle} onClick={topDown}>
          2D
        </button>
        <button type="button" style={buttonStyle} onClick={isometric}>
          3D
        </button>
        <ToolbarDivider />
        <button
          type="button"
          aria-pressed={editMode}
          disabled={drawMode}
          style={{ ...pillStyle(editMode), ...(drawMode ? { opacity: 0.4, cursor: 'not-allowed' } : {}) }}
          onClick={toggleEditMode}
        >
          Edit
        </button>
        <ToolbarDivider />
        <button
          type="button"
          aria-pressed={envelopeVisible}
          style={pillStyle(envelopeVisible)}
          onClick={() => setEnvelopeVisible((value) => !value)}
        >
          Envelope
        </button>
        <button
          type="button"
          aria-pressed={massingVisible}
          style={pillStyle(massingVisible)}
          onClick={() => setMassingVisible((value) => !value)}
        >
          Massing
        </button>
        <button
          type="button"
          aria-pressed={buildingsVisible}
          style={pillStyle(buildingsVisible)}
          onClick={() => setBuildingsVisible((value) => !value)}
          title="Approximate OSM 3D heights; buildings outside SW38 come from vector tiles and may overlap custom plots"
        >
          3D Context
        </button>
        <ToolbarDivider />
        <span
          aria-hidden="true"
          className="hidden items-center text-[10px] font-semibold uppercase tracking-wide sm:inline-flex"
          style={{ color: MUTED_INK, opacity: 0.7 }}
        >
          Jump:
        </span>
        {NEIGHBORHOOD_JUMPS.map((destination) => (
          <button
            key={destination.name}
            type="button"
            className="hidden h-6 items-center rounded-md border px-2 text-[11px] font-semibold whitespace-nowrap sm:inline-flex"
            style={{
              border: HAIRLINE,
              background: 'rgba(255, 255, 255, 0.72)',
              color: INK,
              cursor: 'pointer',
              lineHeight: 1,
            }}
            onClick={() => jumpToNeighborhood(destination.center)}
          >
            {destination.name}
          </button>
        ))}
        <select
          aria-label="Jump to neighborhood"
          data-testid="mobile-jump-select"
          className="h-6 max-w-[132px] min-w-0 rounded-md border bg-white/80 px-1 text-[11px] font-semibold text-[#222] sm:hidden"
          style={{ border: HAIRLINE, cursor: 'pointer' }}
          defaultValue=""
          onChange={(event) => {
            const destination = NEIGHBORHOOD_JUMPS.find(
              (item) => item.name === event.target.value,
            );
            if (destination) jumpToNeighborhood(destination.center);
            event.target.value = '';
          }}
        >
          <option value="" disabled>
            Jump to area…
          </option>
          {NEIGHBORHOOD_JUMPS.map((destination) => (
            <option key={destination.name} value={destination.name}>
              {destination.name}
            </option>
          ))}
        </select>
      </div>

      {drawMode ? (
        <div
          className="absolute left-1/2 top-[84px] z-[6] flex -translate-x-1/2 items-center gap-1.5 whitespace-nowrap rounded-full border border-white/40 bg-[rgba(124,45,18,0.92)] px-2.5 py-1 text-[11px] font-semibold text-white shadow-md backdrop-blur lg:top-2"
          data-testid="draw-toolbar"
        >
          <span>Draw plot · {drawPointsCount} pts</span>
          <button
            type="button"
            style={{ ...buttonStyle, padding: '2px 6px' }}
            onClick={() => finishDrawRef.current()}
          >
            Finish
          </button>
          <button
            type="button"
            style={{ ...buttonStyle, padding: '2px 6px' }}
            onClick={() => clearDrawRef.current()}
          >
            Cancel
          </button>
        </div>
      ) : null}
      </div>

      <div
        className="pointer-events-none z-[5] flex shrink-0 flex-col items-stretch gap-1 overflow-hidden border-t border-black/[0.06] bg-white/95 px-2 py-1.5 text-[10px] leading-tight text-[#222] backdrop-blur lg:absolute lg:bottom-2.5 lg:left-2.5 lg:w-auto lg:max-w-[calc(100%-20px)] lg:items-start lg:rounded-lg lg:border lg:border-black/[0.08] lg:px-2.5 lg:py-1.5 lg:text-[11px] lg:shadow-sm"
        data-testid="viewport-legend"
      >
        {activeConceptName ? (
          <div
            className="block w-full min-w-0 truncate font-semibold"
            style={{
              fontVariantNumeric: 'tabular-nums',
              letterSpacing: '0.01em',
            }}
          >
            {activeConceptName}
            {activeConceptStatus ? ` · ${activeConceptStatus}` : ''}
            {typeof activeConceptFloors === 'number' ? ` · ${activeConceptFloors}F` : ''}
            {typeof activeConceptHeightM === 'number'
              ? ` · ${activeConceptHeightM.toFixed(1)} m`
              : ''}
          </div>
        ) : null}
        <div className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1 text-[#555]">
          {visibleLegendItems.map((item) => (
            <span
              key={item.label}
              className="inline-flex shrink-0 items-center gap-1"
            >
              <span
                aria-hidden="true"
                style={{
                  width: 7,
                  height: 7,
                  borderRadius: 2,
                  background: item.color,
                  display: 'inline-block',
                }}
              />
              {item.label}
            </span>
          ))}
        </div>
        {envelopeVisible &&
        modeledSetbacks &&
        (envelopeSlices?.length ?? 0) > 0 ? (
          <div
            className="w-full min-w-0 text-[#555]"
            style={{ fontVariantNumeric: 'tabular-nums' }}
            data-testid="viewport-modeled-setbacks"
          >
            {`Modeled setbacks · Front ${modeledSetbacks.frontM.toFixed(1).replace(/\.0$/, '')} m · Side/rear ${modeledSetbacks.sideRearM.toFixed(1).replace(/\.0$/, '')} m`}
          </div>
        ) : null}
        <span
          data-testid="viewport-eval-id"
          className="w-full min-w-0 truncate"
          style={{
            color: MUTED_INK,
            opacity: 0.65,
            font: '400 10px/1.2 ui-monospace, SFMono-Regular, Menlo, monospace',
            letterSpacing: '0.02em',
          }}
        >
          {evalId}
        </span>
      </div>
    </div>
  );
}
