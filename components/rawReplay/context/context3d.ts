/**
 * Babylon renderer for the third-party context layer.
 *
 * One mesh per feature family keeps draw calls low: terrain, buildings, roads
 * (including rail), water and two thin-instanced tree meshes. All geometry is
 * already in Raw Replay world coordinates; this module only creates materials,
 * meshes and disposal ownership.
 */

import {
  Color3,
  Matrix,
  Mesh,
  MeshBuilder,
  Quaternion,
  StandardMaterial,
  TransformNode,
  Vector3,
  VertexData,
  type Scene,
  type ShadowGenerator,
} from '@babylonjs/core';
import type { SceneContextDocument } from '../../../utils/sceneContext';
import type { WorldMapping3D } from '../scene3dHelpers';
import { createDemSampler } from '../../../services/rawReplay/context/dem';
import {
  buildContextGeometry,
  shouldShowOuterTerrain,
  type ContextLayerVisibility,
  type ContextMeshData,
  type ContextSceneGeometry,
} from '../../../services/rawReplay/context/sceneGeometry';
import { createWgs84Projector } from '../../../services/rawReplay/context/site';

export interface ContextLayerStats {
  buildings: number;
  roads: number;
  barriers: number;
  water: number;
  landuse: number;
  trees: number;
  hasTerrain: boolean;
  hasOuterTerrain: boolean;
  skippedBuildings: number;
}

export interface ContextSceneLayer {
  root: TransformNode;
  stats: ContextLayerStats;
  /** Hide the coarse horizon ring below ~15 m AGL (§8.4.1). */
  updateCameraAgl: (aglMeters: number) => void;
  dispose: () => void;
}

export interface CreateContextSceneLayerOptions {
  scene: Scene;
  document: SceneContextDocument;
  mapping: WorldMapping3D;
  layers: ContextLayerVisibility;
  verticalMetersPerUnit: number;
  horizontalUnitsPerMeter: number;
  fallbackElevation: number;
  shadowGenerator?: ShadowGenerator | null;
}

interface MaterialOptions {
  alpha?: number;
  zOffset?: number;
  emissive?: number;
  backFaceCulling?: boolean;
}

function makeMaterial(
  scene: Scene,
  name: string,
  options: MaterialOptions = {},
): StandardMaterial {
  const material = new StandardMaterial(name, scene);
  material.diffuseColor = Color3.White();
  material.specularColor = new Color3(0.035, 0.035, 0.04);
  material.emissiveColor = new Color3(
    options.emissive ?? 0.12,
    options.emissive ?? 0.12,
    options.emissive ?? 0.12,
  );
  material.alpha = options.alpha ?? 1;
  material.backFaceCulling = options.backFaceCulling ?? false;
  material.twoSidedLighting = true;
  material.zOffset = options.zOffset ?? 0;
  return material;
}

function makeVertexMesh(
  scene: Scene,
  root: TransformNode,
  name: string,
  data: ContextMeshData,
  material: StandardMaterial,
  options: {
    receiveShadows?: boolean;
    castShadow?: boolean;
    shadowGenerator?: ShadowGenerator | null;
    hasVertexAlpha?: boolean;
  } = {},
): Mesh | null {
  if (data.positions.length === 0 || data.indices.length === 0) return null;

  const normals: number[] = [];
  VertexData.ComputeNormals(data.positions, data.indices, normals);

  const mesh = new Mesh(name, scene);
  const vertexData = new VertexData();
  vertexData.positions = data.positions;
  vertexData.indices = data.indices;
  vertexData.normals = normals;
  vertexData.colors = data.colors;
  vertexData.applyToMesh(mesh, false);

  mesh.parent = root;
  mesh.material = material;
  mesh.useVertexColors = true;
  mesh.hasVertexAlpha = options.hasVertexAlpha ?? false;
  mesh.isPickable = false;
  mesh.receiveShadows = options.receiveShadows ?? false;
  if (options.castShadow && options.shadowGenerator) {
    options.shadowGenerator.addShadowCaster(mesh, false);
  }
  return mesh;
}

function addTreeInstances(
  scene: Scene,
  root: TransformNode,
  trees: ContextSceneGeometry['trees'],
): Mesh[] {
  if (trees.count === 0) return [];

  const trunk = MeshBuilder.CreateCylinder('raw-replay-context-tree-trunks', {
    height: 1,
    diameterTop: 0.65,
    diameterBottom: 0.95,
    tessellation: 5,
  }, scene);
  trunk.parent = root;
  trunk.isPickable = false;
  const trunkMaterial = makeMaterial(scene, 'raw-replay-context-trunk-mat', { emissive: 0.08 });
  trunkMaterial.diffuseColor = new Color3(0.3, 0.24, 0.18);
  trunk.material = trunkMaterial;

  const canopy = MeshBuilder.CreateSphere('raw-replay-context-tree-canopies', {
    diameter: 2,
    segments: 5,
  }, scene);
  canopy.parent = root;
  canopy.isPickable = false;
  const canopyMaterial = makeMaterial(scene, 'raw-replay-context-canopy-mat', { emissive: 0.06 });
  canopyMaterial.diffuseColor = new Color3(0.27, 0.38, 0.22);
  canopy.material = canopyMaterial;

  for (let index = 0; index < trees.count; index += 1) {
    const x = trees.positions[index * 3];
    const y = trees.positions[index * 3 + 1];
    const z = trees.positions[index * 3 + 2];
    const height = trees.heights[index];
    const radius = trees.radii[index];
    if (![x, y, z, height, radius].every(Number.isFinite)) continue;

    const trunkHeight = Math.max(0.4, height * 0.45);
    trunk.thinInstanceAdd(Matrix.Compose(
      new Vector3(Math.max(0.1, radius * 0.08), trunkHeight, Math.max(0.1, radius * 0.08)),
      Quaternion.Identity(),
      new Vector3(x, y + trunkHeight / 2, z),
    ));

    canopy.thinInstanceAdd(Matrix.Compose(
      new Vector3(radius, height * 0.32, radius),
      Quaternion.Identity(),
      new Vector3(x, y + height * 0.62, z),
    ));
  }

  trunk.thinInstanceRefreshBoundingInfo(true);
  canopy.thinInstanceRefreshBoundingInfo(true);
  return [trunk, canopy];
}

/**
 * Build the whole layer. Returns null when the document has no usable CRS; a
 * missing DEM or malformed feature array degrades to the remaining layers.
 */
export async function createContextSceneLayer(
  options: CreateContextSceneLayerOptions,
): Promise<ContextSceneLayer | null> {
  const { scene, document, mapping, layers } = options;
  const project = createWgs84Projector(document.crs);
  if (!project) return null;

  const sampler = await createDemSampler(document);
  const root = new TransformNode('raw-replay-context', scene);

  const geometry = buildContextGeometry({
    document,
    project,
    toWorld: (easting, northing, elevation) => {
      const world = mapping.toWorld(easting, northing, elevation);
      return [world.x, world.y, world.z];
    },
    groundMeters: sampler.sample,
    verticalMetersPerUnit: options.verticalMetersPerUnit,
    horizontalUnitsPerMeter: options.horizontalUnitsPerMeter,
    fallbackElevation: options.fallbackElevation,
    layers,
    terrain: sampler.inner
      ? {
        width: sampler.inner.width,
        height: sampler.inner.height,
        bboxWgs84: sampler.inner.bboxWgs84,
        heightsM: sampler.inner.heightsM,
        minM: sampler.inner.minM,
        maxM: sampler.inner.maxM,
      }
      : null,
    outerTerrain: sampler.outer
      ? {
        width: sampler.outer.width,
        height: sampler.outer.height,
        bboxWgs84: sampler.outer.bboxWgs84,
        heightsM: sampler.outer.heightsM,
        minM: sampler.outer.minM,
        maxM: sampler.outer.maxM,
      }
      : null,
  });

  const meshes: Mesh[] = [];

  const terrainMaterial = makeMaterial(scene, 'raw-replay-context-terrain-mat', {
    alpha: 0.97,
    zOffset: 3,
    emissive: 0.16,
  });
  const terrain = geometry.terrain
    ? makeVertexMesh(scene, root, 'raw-replay-context-terrain', geometry.terrain, terrainMaterial, {
      receiveShadows: true,
    })
    : null;
  if (terrain) meshes.push(terrain);
  else terrainMaterial.dispose();

  const outerTerrainMaterial = makeMaterial(scene, 'raw-replay-context-outer-terrain-mat', {
    alpha: 0.98,
    zOffset: 1,
    emissive: 0.14,
  });
  const outerTerrain = geometry.outerTerrain
    ? makeVertexMesh(scene, root, 'raw-replay-context-outer-terrain', geometry.outerTerrain, outerTerrainMaterial, {
      receiveShadows: false,
      hasVertexAlpha: true,
    })
    : null;
  if (outerTerrain) meshes.push(outerTerrain);
  else outerTerrainMaterial.dispose();

  const buildingMaterial = makeMaterial(scene, 'raw-replay-context-building-mat', {
    zOffset: 0,
    emissive: 0.1,
  });
  const buildings = makeVertexMesh(scene, root, 'raw-replay-context-buildings', geometry.buildings, buildingMaterial, {
    receiveShadows: true,
    castShadow: true,
    shadowGenerator: options.shadowGenerator,
  });
  if (buildings) meshes.push(buildings);
  else buildingMaterial.dispose();

  const roadMaterial = makeMaterial(scene, 'raw-replay-context-road-mat', {
    alpha: 0.96,
    zOffset: 2,
    emissive: 0.08,
  });
  const roads = makeVertexMesh(scene, root, 'raw-replay-context-roads', geometry.roads, roadMaterial, {
    receiveShadows: true,
  });
  if (roads) meshes.push(roads);
  else roadMaterial.dispose();

  const landuseMaterial = makeMaterial(scene, 'raw-replay-context-landuse-mat', {
    zOffset: 1,
    emissive: 0.14,
  });
  const landuse = makeVertexMesh(scene, root, 'raw-replay-context-landuse', geometry.landuse, landuseMaterial, {
    receiveShadows: true,
  });
  if (landuse) meshes.push(landuse);
  else landuseMaterial.dispose();

  const barrierMaterial = makeMaterial(scene, 'raw-replay-context-barrier-mat', {
    zOffset: 1,
    emissive: 0.1,
  });
  const barriers = makeVertexMesh(scene, root, 'raw-replay-context-barriers', geometry.barriers, barrierMaterial, {
    receiveShadows: true,
  });
  if (barriers) meshes.push(barriers);
  else barrierMaterial.dispose();

  const waterMaterial = makeMaterial(scene, 'raw-replay-context-water-mat', {
    alpha: 0.62,
    zOffset: 2,
    emissive: 0.2,
  });
  const water = makeVertexMesh(scene, root, 'raw-replay-context-water', geometry.water, waterMaterial, {
    receiveShadows: false,
  });
  if (water) meshes.push(water);
  else waterMaterial.dispose();

  const treeMeshes = addTreeInstances(scene, root, geometry.trees);
  meshes.push(...treeMeshes);

  const stats: ContextLayerStats = {
    buildings: geometry.buildings.count,
    roads: geometry.roads.count,
    barriers: geometry.barriers.count,
    water: geometry.water.count,
    landuse: geometry.landuse.count,
    trees: geometry.trees.count,
    hasTerrain: Boolean(terrain),
    hasOuterTerrain: Boolean(outerTerrain),
    skippedBuildings: geometry.buildings.skipped,
  };

  // The coarse ring is only useful as a horizon; hide it at eye level so the
  // 40 m seam never fills the view.
  let outerTerrainVisible = true;
  const updateCameraAgl = (aglMeters: number) => {
    if (!outerTerrain) return;
    const visible = shouldShowOuterTerrain(aglMeters);
    if (visible === outerTerrainVisible) return;
    outerTerrainVisible = visible;
    outerTerrain.setEnabled(visible);
  };

  let disposed = false;
  const dispose = () => {
    if (disposed) return;
    disposed = true;
    root.dispose(false, true);
  };

  return { root, stats, updateCameraAgl, dispose };
}
