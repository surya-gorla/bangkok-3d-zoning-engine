/**
 * MapLibre custom Three.js layer for the Bangkok 3D zoning viewport.
 *
 * This file is a dumb projection surface: it receives already-computed local
 * metre geometry from the headless engine and renders it on the real Bangkok
 * street. No legal rules, setbacks or envelope math live here.
 *
 * Local frame (metres): +X = East, +Y = North, +Z = Up (height).
 */
import * as THREE from 'three';
import { MercatorCoordinate } from 'maplibre-gl';
import type {
  CustomLayerInterface,
  CustomRenderMethodInput,
  Map as MapLibreMap,
} from 'maplibre-gl';
import type { LngLat, Polygon2D, Ring2D } from '../engine/types';

export interface EnvelopeSlice {
  zMin: number;
  zMax: number;
  polygons: Polygon2D[];
}

export type FloorPlateKind = 'podium' | 'tower' | 'lowrise' | 'core';

export interface FloorPlate {
  floorIndex: number;
  zBase: number;
  floorHeight: number;
  polygon: Polygon2D;
  kind: FloorPlateKind;
}

/** Atomic snapshot consumed by the Three layer. All geometry is local metres. */
export interface ThreeScenePayload {
  origin: LngLat;
  footprint?: Polygon2D | null;
  envelopeSlices?: EnvelopeSlice[];
  floorPlates?: FloorPlate[];
  showEnvelope?: boolean;
  showMassing?: boolean;
}

const ENVELOPE_COLOR = 0x38bdf8;
const ENVELOPE_EDGE_COLOR = 0x7dd3fc;
const FOOTPRINT_COLOR = 0x22d3ee;
const FOOTPRINT_EDGE_COLOR = 0xfbbf24;

const PLATE_MATERIALS: Record<
  FloorPlateKind,
  { color: number; roughness: number; metalness: number; opacity: number }
> = {
  podium: { color: 0x0f766e, roughness: 0.72, metalness: 0.08, opacity: 0.96 },
  tower: { color: 0x0284c7, roughness: 0.25, metalness: 0.35, opacity: 0.92 },
  lowrise: { color: 0x0d9488, roughness: 0.65, metalness: 0.12, opacity: 0.96 },
  core: { color: 0x334155, roughness: 0.55, metalness: 0.25, opacity: 1 },
};

function ringToShape(ring: Ring2D): THREE.Shape | null {
  if (ring.length < 3) return null;
  const shape = new THREE.Shape();
  ring.forEach(([x, y], index) => {
    if (index === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  });
  shape.closePath();
  return shape;
}

function polygonToShape(polygon: Polygon2D): THREE.Shape | null {
  const shape = ringToShape(polygon.outer);
  if (!shape) return null;
  for (const hole of polygon.holes ?? []) {
    if (hole.length < 3) continue;
    const path = new THREE.Path();
    hole.forEach(([x, y], index) => {
      if (index === 0) path.moveTo(x, y);
      else path.lineTo(x, y);
    });
    path.closePath();
    shape.holes.push(path);
  }
  return shape;
}

/** Closed line loop geometry for a ring at height `z`. */
function ringLineGeometry(ring: Ring2D, z: number): THREE.BufferGeometry | null {
  if (ring.length < 2) return null;
  const points = ring.map(([x, y]) => new THREE.Vector3(x, y, z));
  return new THREE.BufferGeometry().setFromPoints(points);
}

export class BangkokThreeLayer implements CustomLayerInterface {
  readonly id: string;
  readonly type = 'custom' as const;
  readonly renderingMode = '3d' as const;

  private map: MapLibreMap | null = null;
  private renderer: THREE.WebGLRenderer | null = null;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.Camera();
  private readonly root = new THREE.Group();
  private originMercator: MercatorCoordinate | null = null;
  private payload: ThreeScenePayload | null = null;

  constructor(id = 'bkk-3d-zoning') {
    this.id = id;
    this.scene.add(this.root);

    const hemisphere = new THREE.HemisphereLight(0xdff2ff, 0x2b2f36, 1.3);
    this.scene.add(hemisphere);

    const sun = new THREE.DirectionalLight(0xfff4e6, 2.5);
    sun.position.set(160, -120, 240);
    this.scene.add(sun);

    const fill = new THREE.DirectionalLight(0xbcd7ff, 0.7);
    fill.position.set(-180, 140, 120);
    this.scene.add(fill);
  }

  onAdd(map: MapLibreMap, gl: WebGLRenderingContext | WebGL2RenderingContext): void {
    this.map = map;
    const renderer = new THREE.WebGLRenderer({
      canvas: map.getCanvas(),
      context: gl as unknown as WebGLRenderingContext,
      antialias: true,
      alpha: true,
    });
    renderer.autoClear = false;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    this.renderer = renderer;
  }

  onRemove(_map: MapLibreMap, _gl: WebGLRenderingContext | WebGL2RenderingContext): void {
    this.disposeRoot();
    this.renderer?.dispose();
    this.renderer = null;
    this.map = null;
    this.originMercator = null;
  }

  /** Atomically replace all rendered geometry with a new engine snapshot. */
  updateGeometry(payload: ThreeScenePayload): void {
    this.payload = payload;
    const [lng, lat] = payload.origin;
    this.originMercator = MercatorCoordinate.fromLngLat([lng, lat], 0);
    this.rebuild();
    this.map?.triggerRepaint();
  }

  render(
    _gl: WebGLRenderingContext | WebGL2RenderingContext,
    options: CustomRenderMethodInput,
  ): void {
    const renderer = this.renderer;
    const origin = this.originMercator;
    if (!renderer || !origin || !this.payload) return;

    const scale = origin.meterInMercatorCoordinateUnits();
    // Mercator +X = East, +Y = South, +Z = Up. Convert our +Y = North frame.
    // THREE.Matrix4.set() takes row-major arguments; translation goes in column 4.
    const localFrame = new THREE.Matrix4().set(
      scale, 0, 0, origin.x,
      0, -scale, 0, origin.y,
      0, 0, scale, origin.z,
      0, 0, 0, 1,
    );
    const rawMatrix =
      options.defaultProjectionData?.mainMatrix ?? options.modelViewProjectionMatrix;
    const worldToClip = new THREE.Matrix4().fromArray(Array.from(rawMatrix));
    this.camera.projectionMatrix.copy(worldToClip.multiply(localFrame));
    this.camera.projectionMatrixInverse.copy(this.camera.projectionMatrix).invert();

    renderer.resetState();
    renderer.render(this.scene, this.camera);
  }

  private rebuild(): void {
    this.disposeRoot();
    const payload = this.payload;
    if (!payload) return;

    if (payload.footprint) this.buildFootprint(payload.footprint);

    if (payload.showEnvelope !== false && payload.envelopeSlices) {
      for (const slice of payload.envelopeSlices) this.buildEnvelopeSlice(slice);
    }

    if (payload.showMassing !== false && payload.floorPlates) {
      for (const plate of payload.floorPlates) this.buildFloorPlate(plate);
    }

    // Negative-Y Mercator mirror inverts Three.js frustum planes; disable
    // frustum culling on every generated object so meshes are never culled.
    this.root.traverse((obj) => {
      obj.frustumCulled = false;
    });
  }

  private buildFootprint(polygon: Polygon2D): void {
    const shape = polygonToShape(polygon);
    if (shape) {
      const geometry = new THREE.ShapeGeometry(shape);
      const material = new THREE.MeshBasicMaterial({
        color: FOOTPRINT_COLOR,
        transparent: true,
        opacity: 0.16,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const pad = new THREE.Mesh(geometry, material);
      pad.position.z = 0.05;
      this.root.add(pad);
    }

    const outline = ringLineGeometry(polygon.outer, 0.08);
    if (outline) {
      const line = new THREE.LineLoop(
        outline,
        new THREE.LineBasicMaterial({
          color: FOOTPRINT_EDGE_COLOR,
          transparent: true,
          opacity: 0.9,
        }),
      );
      this.root.add(line);
    }
  }

  private buildEnvelopeSlice(slice: EnvelopeSlice): void {
    const depth = Math.max(slice.zMax - slice.zMin, 0.01);
    for (const polygon of slice.polygons) {
      const shape = polygonToShape(polygon);
      if (!shape) continue;

      const geometry = new THREE.ExtrudeGeometry(shape, {
        depth,
        bevelEnabled: false,
        steps: 1,
      });
      const material = new THREE.MeshStandardMaterial({
        color: ENVELOPE_COLOR,
        transparent: true,
        opacity: 0.14,
        depthWrite: false,
        side: THREE.DoubleSide,
        roughness: 0.55,
        metalness: 0.1,
      });
      const shell = new THREE.Mesh(geometry, material);
      shell.position.z = slice.zMin;
      this.root.add(shell);

      const edges = new THREE.EdgesGeometry(geometry, 25);
      const wire = new THREE.LineSegments(
        edges,
        new THREE.LineBasicMaterial({
          color: ENVELOPE_EDGE_COLOR,
          transparent: true,
          opacity: 0.75,
        }),
      );
      wire.position.z = slice.zMin;
      this.root.add(wire);
    }
  }

  private buildFloorPlate(plate: FloorPlate): void {
    const shape = polygonToShape(plate.polygon);
    if (!shape) return;

    const spec = PLATE_MATERIALS[plate.kind];
    const geometry = new THREE.ExtrudeGeometry(shape, {
      depth: Math.max(plate.floorHeight, 0.01),
      bevelEnabled: false,
      steps: 1,
    });
    const material = new THREE.MeshStandardMaterial({
      color: spec.color,
      roughness: spec.roughness,
      metalness: spec.metalness,
      transparent: spec.opacity < 1,
      opacity: spec.opacity,
      side: THREE.DoubleSide,
    });
    const slab = new THREE.Mesh(geometry, material);
    slab.position.z = plate.zBase;
    this.root.add(slab);

    const edges = new THREE.EdgesGeometry(geometry, 20);
    const wire = new THREE.LineSegments(
      edges,
      new THREE.LineBasicMaterial({
        color: 0x1e293b,
        transparent: true,
        opacity: 0.55,
      }),
    );
    wire.position.z = plate.zBase;
    this.root.add(wire);
  }

  /** Dispose every geometry/material in the root group exactly once. */
  private disposeRoot(): void {
    const geometries = new Set<THREE.BufferGeometry>();
    const materials = new Set<THREE.Material>();

    this.root.traverse((object) => {
      const drawable = object as THREE.Object3D & {
        geometry?: THREE.BufferGeometry;
        material?: THREE.Material | THREE.Material[];
      };
      if (drawable.geometry) geometries.add(drawable.geometry);
      const material = drawable.material;
      if (Array.isArray(material)) material.forEach((entry) => materials.add(entry));
      else if (material) materials.add(material);
    });

    geometries.forEach((geometry) => geometry.dispose());
    materials.forEach((material) => material.dispose());

    while (this.root.children.length > 0) {
      const child = this.root.children[0];
      if (child) this.root.remove(child);
    }
  }
}
