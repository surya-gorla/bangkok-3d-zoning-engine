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
  showEnvelope?: boolean;
  showMassing?: boolean;
  showSurroundingBuildings?: boolean;
  /** Drop OSM context footprints that fall inside the preset parcel. Default true. */
  hidePresetParcelBuildings?: boolean;
  onParcelChange?: (ring: LngLat[]) => void;
  onToggleFrontageEdge?: (edgeIndex: number) => void;
}

const DEFAULT_CENTER: LngLat = [100.5778622, 13.7186141];
const STYLE_URL = 'https://tiles.openfreemap.org/styles/positron';
const BUILDING_LAYER_ID = 'osm-3d-buildings';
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
  onParcelChange?: (ring: LngLat[]) => void;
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

function installSw38ContextLayers(
  map: maplibregl.Map,
  hidePresetParcelBuildings: boolean,
): void {
  if (!map.getSource(SW38_CONTEXT_SOURCE)) {
    map.addSource(SW38_CONTEXT_SOURCE, {
      type: 'geojson',
      data: sw38Context as unknown as FeatureCollection,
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
      beforeId,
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

function findBuildingSource(map: maplibregl.Map): string | null {
  const style = map.getStyle();
  for (const layer of style.layers ?? []) {
    const candidate = layer as { source?: unknown; 'source-layer'?: unknown };
    if (
      candidate['source-layer'] === 'building' &&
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
      callbacks.onParcelChange?.(ring.filter((_, pointIndex) => pointIndex !== index));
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
      callbacks.onParcelChange?.(nextRing);
    });
    markers.push(midpointMarker);
  });
}

const panelStyle: React.CSSProperties = {
  position: 'absolute',
  top: 12,
  left: 12,
  zIndex: 5,
  display: 'flex',
  flexDirection: 'column',
  gap: 8,
  padding: 10,
  borderRadius: 10,
  background: 'rgba(15, 23, 42, 0.86)',
  color: '#e2e8f0',
  font: '500 12px/1.35 system-ui, sans-serif',
  boxShadow: '0 8px 24px rgba(2, 6, 23, 0.35)',
  backdropFilter: 'blur(8px)',
};

const buttonStyle: React.CSSProperties = {
  padding: '6px 9px',
  borderRadius: 7,
  border: '1px solid rgba(148, 163, 184, 0.35)',
  background: 'rgba(30, 41, 59, 0.9)',
  color: '#e2e8f0',
  fontSize: 12,
  fontWeight: 600,
  cursor: 'pointer',
  textAlign: 'left',
};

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
    showEnvelope = true,
    showMassing = true,
    showSurroundingBuildings = true,
    hidePresetParcelBuildings = true,
    onParcelChange,
    onToggleFrontageEdge,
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

  const callbacksRef = useRef({ onParcelChange, onToggleFrontageEdge });
  callbacksRef.current = { onParcelChange, onToggleFrontageEdge };

  const [envelopeVisible, setEnvelopeVisible] = useState(showEnvelope);
  const [massingVisible, setMassingVisible] = useState(showMassing);
  const [buildingsVisible, setBuildingsVisible] = useState(showSurroundingBuildings);
  const buildingsVisibleRef = useRef(buildingsVisible);
  buildingsVisibleRef.current = buildingsVisible;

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
      pitch: initial.pitch ?? 56,
      bearing: initial.bearing ?? -25,
      canvasContextAttributes: { antialias: true, preserveDrawingBuffer: true },
      attributionControl: { compact: true },
    });
    mapRef.current = map;
    drawModeRef.current = initial.drawMode ?? false;
    threeLayerRef.current = new BangkokThreeLayer();

    map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), 'top-right');
    map.addControl(new maplibregl.ScaleControl({ unit: 'metric' }), 'bottom-right');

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
      );
      if (map.getLayer(SW38_BUILDINGS_LAYER_ID)) {
        map.setLayoutProperty(
          SW38_BUILDINGS_LAYER_ID,
          'visibility',
          buildingsVisibleRef.current ? 'visible' : 'none',
        );
      }
      if (map.getLayer(BUILDING_LAYER_ID)) {
        map.setLayoutProperty(
          BUILDING_LAYER_ID,
          'visibility',
          map.getLayer(SW38_BUILDINGS_LAYER_ID)
            ? 'none'
            : buildingsVisibleRef.current
              ? 'visible'
              : 'none',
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

    map.on('style.load', onStyleLoad);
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
      map.off('style.load', onStyleLoad);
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
    rebuildParcelMarkers(map, ring, markersRef.current, {
      onParcelChange: (next) => callbacksRef.current.onParcelChange?.(next),
    });
  }, [ring, frontageEdgeIndices]);

  useEffect(() => {
    drawModeRef.current = drawMode;
    const map = mapRef.current;
    if (!map) return;

    if (!drawMode) {
      drawPointsRef.current = [];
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
      map.setLayoutProperty(
        BUILDING_LAYER_ID,
        'visibility',
        map.getLayer(SW38_BUILDINGS_LAYER_ID)
          ? 'none'
          : buildingsVisible
            ? 'visible'
            : 'none',
      );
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
        padding: 90,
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

  const topDown = useCallback((): void => {
    mapRef.current?.easeTo({ pitch: 0, bearing: 0, zoom: 18.2, duration: 600 });
  }, []);

  const isometric = useCallback((): void => {
    mapRef.current?.easeTo({ pitch: 56, bearing: -25, zoom: 17.2, duration: 600 });
  }, []);

  return (
    <div style={{ position: 'relative', width: '100%', height: '100%', overflow: 'hidden' }}>
      <div ref={containerRef} style={{ position: 'absolute', inset: 0 }} />

      <div style={panelStyle} data-testid="viewport-controls">
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          <button type="button" style={buttonStyle} onClick={resetToParcel}>
            Reset to Parcel
          </button>
          <button type="button" style={buttonStyle} onClick={topDown}>
            Top-Down 2D
          </button>
          <button type="button" style={buttonStyle} onClick={isometric}>
            Isometric 3D
          </button>
        </div>
        <label style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <input
            type="checkbox"
            checked={envelopeVisible}
            onChange={(event) => setEnvelopeVisible(event.target.checked)}
          />
          Envelope Shell
        </label>
        <label style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <input
            type="checkbox"
            checked={massingVisible}
            onChange={(event) => setMassingVisible(event.target.checked)}
          />
          Concept Massing
        </label>
        <label style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <input
            type="checkbox"
            checked={buildingsVisible}
            onChange={(event) => setBuildingsVisible(event.target.checked)}
          />
          Surrounding 3D Buildings
        </label>
      </div>

      {drawMode ? (
        <div
          style={{
            ...panelStyle,
            top: 'auto',
            bottom: 44,
            left: 12,
            maxWidth: 320,
            background: 'rgba(124, 45, 18, 0.9)',
          }}
        >
          <strong>Draw New Plot</strong>
          <span>
            Click to add vertices. Click the first vertex or double-click to finish.
          </span>
          <div style={{ display: 'flex', gap: 6 }}>
            <button
              type="button"
              style={buttonStyle}
              onClick={() => finishDrawRef.current()}
            >
              Finish
            </button>
            <button
              type="button"
              style={buttonStyle}
              onClick={() => clearDrawRef.current()}
            >
              Clear
            </button>
          </div>
        </div>
      ) : null}

      <div
        data-testid="viewport-eval-id"
        style={{
          position: 'absolute',
          left: 10,
          bottom: 10,
          zIndex: 5,
          padding: '4px 8px',
          borderRadius: 6,
          background: 'rgba(15, 23, 42, 0.78)',
          color: '#bae6fd',
          font: '500 11px/1.2 ui-monospace, SFMono-Regular, Menlo, monospace',
          letterSpacing: '0.02em',
          pointerEvents: 'none',
        }}
      >
        evalId: {evalId}
      </div>
    </div>
  );
}
