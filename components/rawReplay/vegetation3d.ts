import {
  Color3,
  DynamicTexture,
  Material,
  Matrix,
  Mesh,
  MeshBuilder,
  Quaternion,
  Scene,
  ShadowGenerator,
  StandardMaterial,
  TransformNode,
  Vector3,
  VertexBuffer,
  VertexData,
} from '@babylonjs/core';
import type { FastTinSampler, WorldMapping3D } from './scene3dHelpers';
import type { VegetationPlacement, VegetationSample } from '../../utils/vegetationSegmentation';

export interface VegetationRenderStats {
  trees: number;
  grass: number;
  canopyCoverage: number;
  grassCoverage: number;
  /** Species split; Raw Replay grows exactly two procedural tree types. */
  treeMix?: { deciduous: number; pine: number };
  sourceLabel?: string;
  /** Present when the map could not be sampled (tainted canvas, no imagery). */
  note?: string;
}

/** Matches the variant written by `sampleVegetationFromMap`. */
export const DECIDUOUS_TREE_VARIANT = 0;
export const PINE_TREE_VARIANT = 1;

const DECIDUOUS_COLORS = { dark: '#274d1f', light: '#7ba94c' };
const PINE_COLORS = { dark: '#16341d', light: '#3d7338' };

const clamp = (value: number, min: number, max: number): number => Math.min(max, Math.max(min, value));

/** Deterministic PRNG so a card texture looks the same on every rebuild. */
function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state += 0x6d2b79f5;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

/** Shared low-poly trunk, unit-height tree scale. */
function createTreeTrunk(scene: Scene, name: string, height: number, diameterBottom: number): Mesh {
  const trunk = MeshBuilder.CreateCylinder(name, {
    height,
    diameterTop: 0.05,
    diameterBottom,
    tessellation: 6,
  }, scene);
  trunk.bakeTransformIntoVertices(Matrix.Translation(0, height / 2, 0));
  return trunk;
}

/** Paints a vertical dark-to-light gradient so merged canopies are not flat. */
function paintByHeight(
  mesh: Mesh,
  darkHex: string,
  lightHex: string,
  minY: number,
  maxY: number,
  jitterAmount: number,
): void {
  const positions = mesh.getVerticesData(VertexBuffer.PositionKind) ?? [];
  const dark = Color3.FromHexString(darkHex);
  const light = Color3.FromHexString(lightHex);
  const span = Math.max(1e-4, maxY - minY);
  const colors: number[] = [];
  for (let index = 0; index < positions.length; index += 3) {
    const heightT = clamp((positions[index + 1] - minY) / span, 0, 1);
    // Hash jitter breaks up flat shading inside the merged crown.
    const jitter = (((index * 37) % 11) / 11 - 0.5) * jitterAmount;
    const color = Color3.Lerp(dark, light, clamp(heightT + jitter, 0, 1));
    colors.push(color.r, color.g, color.b, 1);
  }
  mesh.setVerticesData(VertexBuffer.ColorKind, colors, false, 4);
}

/** Deciduous: rounded clustered crown, unit height. */
function createDeciduousCanopy(scene: Scene): Mesh {
  const blobs: Mesh[] = [];
  const specs = [
    { diameter: 0.78, x: 0, y: 0.66, z: 0 },
    { diameter: 0.56, x: 0.24, y: 0.7, z: 0.1 },
    { diameter: 0.52, x: -0.2, y: 0.76, z: -0.12 },
    { diameter: 0.42, x: 0.04, y: 0.92, z: 0.02 },
  ];
  specs.forEach((spec, index) => {
    const blob = MeshBuilder.CreateSphere(`raw-replay-deciduous-canopy-${index}`, {
      diameter: spec.diameter,
      segments: 7,
    }, scene);
    blob.position.set(spec.x, spec.y, spec.z);
    blobs.push(blob);
  });

  const merged = Mesh.MergeMeshes(blobs, true, true, undefined, false, false)
    ?? MeshBuilder.CreateSphere('raw-replay-deciduous-canopy', { diameter: 0.9, segments: 8 }, scene);
  merged.name = 'raw-replay-deciduous-canopy';
  paintByHeight(merged, DECIDUOUS_COLORS.dark, DECIDUOUS_COLORS.light, 0.24, 1.06, 0.07);
  return merged;
}

/** Pine: three stacked conical tiers, unit height. */
function createPineCanopy(scene: Scene): Mesh {
  const tiers = [
    { diameter: 0.62, height: 0.54, y: 0.41 },
    { diameter: 0.48, height: 0.44, y: 0.63 },
    { diameter: 0.34, height: 0.36, y: 0.83 },
  ];
  const cones = tiers.map((tier, index) => {
    const cone = MeshBuilder.CreateCylinder(`raw-replay-pine-tier-${index}`, {
      height: tier.height,
      diameterTop: 0,
      diameterBottom: tier.diameter,
      tessellation: 7,
    }, scene);
    cone.position.set(0, tier.y, 0);
    return cone;
  });

  const merged = Mesh.MergeMeshes(cones, true, true, undefined, false, false)
    ?? MeshBuilder.CreateCylinder('raw-replay-pine-canopy', {
      height: 0.9,
      diameterTop: 0,
      diameterBottom: 0.62,
      tessellation: 7,
    }, scene);
  merged.name = 'raw-replay-pine-canopy';
  paintByHeight(merged, PINE_COLORS.dark, PINE_COLORS.light, 0.14, 1.01, 0.05);
  return merged;
}

const CARD_TEXTURE_SIZE = 256;

interface GrassCardPalette {
  blades: number;
  base: string;
  mid: string;
  tip: string;
}

const GRASS_CARD_PALETTES: GrassCardPalette[] = [
  { blades: 24, base: '#16310f', mid: '#3f6c22', tip: '#93bc54' },
  { blades: 20, base: '#13280d', mid: '#35601f', tip: '#82ac49' },
];

const FLOWER_PALETTES = [
  { petal: '#f5f2e7', center: '#e3b73a', stem: '#3b662b' },
  { petal: '#f0d049', center: '#b67c17', stem: '#3a662c' },
  { petal: '#c9a6e2', center: '#e6c75b', stem: '#3d6a2f' },
];

function createCardTexture(
  scene: Scene,
  name: string,
  paint: (ctx: CanvasRenderingContext2D, size: number) => void,
): DynamicTexture {
  const texture = new DynamicTexture(
    name,
    { width: CARD_TEXTURE_SIZE, height: CARD_TEXTURE_SIZE },
    scene,
    true,
  );
  const ctx = texture.getContext() as unknown as CanvasRenderingContext2D;
  ctx.clearRect(0, 0, CARD_TEXTURE_SIZE, CARD_TEXTURE_SIZE);
  paint(ctx, CARD_TEXTURE_SIZE);
  texture.hasAlpha = true;
  // Canvas top maps to v = 1, so blades and blooms grow upward on the card.
  texture.update(true);
  return texture;
}

/** Paints a clump of bent, tapered blades with a bright tip. */
function paintGrassClump(ctx: CanvasRenderingContext2D, size: number, variant: number): void {
  const palette = GRASS_CARD_PALETTES[variant] ?? GRASS_CARD_PALETTES[0];
  const rng = mulberry32(0x5e11 + variant * 787);
  const base = Color3.FromHexString(palette.base);
  const mid = Color3.FromHexString(palette.mid);
  const tip = Color3.FromHexString(palette.tip);
  const blades: Array<{
    baseX: number; baseY: number; tipX: number; tipY: number;
    bendX: number; bendY: number; width: number; tint: number;
  }> = [];

  for (let blade = 0; blade < palette.blades; blade += 1) {
    const baseX = size * (0.5 + (rng() - 0.5) * 0.3);
    const baseY = size - 1;
    const height = size * (0.34 + rng() * 0.58);
    const tipY = Math.max(2, baseY - height);
    const tipX = clamp(baseX + (rng() - 0.5) * size * 0.62, size * 0.03, size * 0.97);
    blades.push({
      baseX,
      baseY,
      tipX,
      tipY,
      bendX: (baseX + tipX) * 0.5 + (rng() - 0.5) * size * 0.08,
      bendY: baseY - height * (0.45 + rng() * 0.2),
      width: size * (0.016 + rng() * 0.014),
      tint: rng(),
    });
  }

  // Taller blades sit behind shorter ones.
  blades.sort((a, b) => a.tipY - b.tipY).forEach(blade => {
    const color = blade.tint < 0.55
      ? Color3.Lerp(base, mid, 0.4 + blade.tint * 0.9)
      : Color3.Lerp(mid, tip, (blade.tint - 0.55) * 1.8);
    ctx.fillStyle = `rgb(${Math.round(color.r * 255)}, ${Math.round(color.g * 255)}, ${Math.round(color.b * 255)})`;
    ctx.beginPath();
    ctx.moveTo(blade.baseX - blade.width, blade.baseY);
    ctx.quadraticCurveTo(blade.bendX - blade.width * 0.45, blade.bendY, blade.tipX, blade.tipY);
    ctx.quadraticCurveTo(blade.bendX + blade.width * 0.55, blade.bendY, blade.baseX + blade.width, blade.baseY);
    ctx.closePath();
    ctx.fill();
  });
}

/** Paints a few thin stems topped with small, simple flowers. */
function paintFlowerClump(ctx: CanvasRenderingContext2D, size: number, variant: number): void {
  const palette = FLOWER_PALETTES[variant] ?? FLOWER_PALETTES[0];
  const rng = mulberry32(0x9d31 + variant * 613);
  const blooms = 4;

  for (let bloom = 0; bloom < blooms; bloom += 1) {
    const baseX = size * (0.28 + rng() * 0.44);
    const baseY = size - 1;
    const topX = clamp(baseX + (rng() - 0.5) * size * 0.34, size * 0.12, size * 0.88);
    const topY = size * (0.12 + rng() * 0.34);

    ctx.strokeStyle = palette.stem;
    ctx.lineWidth = Math.max(1.5, size * 0.014);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(baseX, baseY);
    ctx.quadraticCurveTo(baseX + (topX - baseX) * 0.2, baseY - (baseY - topY) * 0.55, topX, topY);
    ctx.stroke();

    ctx.fillStyle = palette.stem;
    ctx.beginPath();
    ctx.ellipse(
      baseX + (topX - baseX) * 0.22 + size * 0.028,
      baseY - (baseY - topY) * 0.32,
      size * 0.034,
      size * 0.013,
      -0.55,
      0,
      Math.PI * 2,
    );
    ctx.fill();

    const head = size * (0.045 + rng() * 0.018);
    ctx.fillStyle = palette.petal;
    for (let petal = 0; petal < 6; petal += 1) {
      const angle = (petal / 6) * Math.PI * 2 + rng() * 0.15;
      ctx.beginPath();
      ctx.ellipse(
        topX + Math.cos(angle) * head * 0.62,
        topY + Math.sin(angle) * head * 0.62,
        head * 0.58,
        head * 0.42,
        angle,
        0,
        Math.PI * 2,
      );
      ctx.fill();
    }
    ctx.fillStyle = palette.center;
    ctx.beginPath();
    ctx.arc(topX, topY, head * 0.4, 0, Math.PI * 2);
    ctx.fill();
  }
}

/** Top-down grass patch for the flat card under each clump. */
function paintGrassPatch(ctx: CanvasRenderingContext2D, size: number): void {
  const rng = mulberry32(0x77a1);
  ctx.lineCap = 'round';
  for (let tuft = 0; tuft < 700; tuft += 1) {
    const angle = rng() * Math.PI * 2;
    const radius = Math.sqrt(rng()) * size * 0.45;
    const x = size * 0.5 + Math.cos(angle) * radius;
    const y = size * 0.5 + Math.sin(angle) * radius;
    const stroke = rng() * Math.PI * 2;
    const length = size * (0.02 + rng() * 0.055);
    ctx.strokeStyle = `rgb(${22 + Math.floor(rng() * 18)}, ${70 + Math.floor(rng() * 60)}, ${24 + Math.floor(rng() * 20)})`;
    ctx.lineWidth = size * (0.006 + rng() * 0.008);
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(stroke) * length, y + Math.sin(stroke) * length);
    ctx.stroke();
  }
}

/** Unit-height crossed cards, with an optional flat base patch. */
function createCardMesh(scene: Scene, name: string, planes: number, skirt = false): Mesh {
  const positions: number[] = [];
  const indices: number[] = [];
  const uvs: number[] = [];

  const addQuad = (
    ax: number, ay: number, az: number,
    bx: number, by: number, bz: number,
    cx: number, cy: number, cz: number,
    dx: number, dy: number, dz: number,
  ) => {
    const vertex = positions.length / 3;
    positions.push(ax, ay, az, bx, by, bz, cx, cy, cz, dx, dy, dz);
    // v = 0 at the ground so painted blades grow upward.
    uvs.push(0, 0, 1, 0, 1, 1, 0, 1);
    indices.push(vertex, vertex + 1, vertex + 2, vertex, vertex + 2, vertex + 3);
  };

  for (let plane = 0; plane < planes; plane += 1) {
    const angle = (plane / planes) * Math.PI;
    const halfX = Math.cos(angle) * 0.5;
    const halfZ = Math.sin(angle) * 0.5;
    addQuad(
      -halfX, 0, -halfZ,
      halfX, 0, halfZ,
      halfX, 1, halfZ,
      -halfX, 1, -halfZ,
    );
  }
  if (skirt) {
    addQuad(-0.5, 0.03, -0.5, 0.5, 0.03, -0.5, 0.5, 0.03, 0.5, -0.5, 0.03, 0.5);
  }

  const normals: number[] = [];
  VertexData.ComputeNormals(positions, indices, normals);
  const data = new VertexData();
  data.positions = positions;
  data.indices = indices;
  data.uvs = uvs;
  data.normals = normals;
  const mesh = new Mesh(name, scene);
  data.applyToMesh(mesh, false);
  return mesh;
}

function createCardMaterial(
  scene: Scene,
  name: string,
  texture: DynamicTexture,
  emissive: Color3,
  ambient: Color3,
  zOffset = 0,
): StandardMaterial {
  const material = createFoliageMaterial(scene, name, emissive, ambient, true);
  material.diffuseTexture = texture;
  material.useAlphaFromDiffuseTexture = true;
  material.transparencyMode = Material.MATERIAL_ALPHATEST;
  material.alphaCutOff = 0.25;
  material.zOffset = zOffset;
  return material;
}

function createFoliageMaterial(
  scene: Scene,
  name: string,
  emissive: Color3,
  ambient: Color3,
  twoSided = false,
): StandardMaterial {
  const material = new StandardMaterial(name, scene);
  material.diffuseColor = Color3.White();
  material.specularColor = Color3.Black();
  material.emissiveColor = emissive;
  material.ambientColor = ambient;
  if (twoSided) {
    material.backFaceCulling = false;
    material.twoSidedLighting = true;
  }
  return material;
}

/**
 * Grows the sampled vegetation in the Babylon scene. Trees are two low-poly
 * species — deciduous and pine. Grass is crossed alpha-tested clump cards with
 * a flat base patch, and three small-flower cards ride the grass placements.
 * Everything is thin-instanced, so the whole layer stays a handful of draw
 * calls. Grasses and flowers are deliberately kept out of the shadow map:
 * alpha-tested cards would otherwise cast solid quads.
 *
 * Kept async to match the scene effect that awaits the layer.
 */
export async function createVegetationLayer(
  scene: Scene,
  mapping: WorldMapping3D,
  sampler: FastTinSampler | null,
  sample: VegetationSample,
  shadowGenerator?: ShadowGenerator | null,
): Promise<{ root: TransformNode; stats: VegetationRenderStats; dispose: () => void }> {
  const root = new TransformNode('raw-replay-vegetation', scene);
  const casters: Mesh[] = [];
  const treeCount = sample.trees.length;
  const grassCount = sample.grass.length;

  const groundHeight = (placement: VegetationPlacement): number => (
    sampler
      ? sampler.resolveElevation(undefined, placement.easting, placement.northing, 0)
      : mapping.originZ
  );

  const matricesFor = (
    placements: VegetationPlacement[],
    scaleFor: (placement: VegetationPlacement) => Vector3,
    sink = 0,
  ): Float32Array => {
    const buffer: number[] = [];
    placements.forEach(placement => {
      const world = mapping.toWorld(placement.easting, placement.northing, groundHeight(placement));
      world.y -= placement.scale * sink;
      const matrix = Matrix.Compose(
        scaleFor(placement),
        Quaternion.RotationYawPitchRoll(placement.rotation, 0, 0),
        world,
      );
      for (let element = 0; element < 16; element += 1) buffer.push(matrix.m[element]);
    });
    return new Float32Array(buffer);
  };

  const applyInstances = (
    mesh: Mesh,
    matrices: Float32Array,
    count: number,
    castsShadows = true,
  ): void => {
    if (count === 0) {
      mesh.dispose();
      return;
    }
    mesh.setEnabled(true);
    mesh.parent = root;
    mesh.isPickable = false;
    mesh.receiveShadows = true;
    mesh.alwaysSelectAsActiveMesh = true;
    mesh.thinInstanceSetBuffer('matrix', matrices, 16, false);
    mesh.thinInstanceCount = count;
    mesh.thinInstanceRefreshBoundingInfo();
    if (castsShadows) {
      shadowGenerator?.addShadowCaster(mesh, true);
      casters.push(mesh);
    }
  };

  const trunkMaterial = new StandardMaterial('raw-replay-tree-trunk-mat', scene);
  trunkMaterial.diffuseColor = Color3.FromHexString('#5b4632');
  trunkMaterial.specularColor = Color3.Black();
  trunkMaterial.emissiveColor = Color3.FromHexString('#5b4632').scale(0.05);

  const uniformScale = (placement: VegetationPlacement) => {
    const scale = placement.scale;
    return new Vector3(scale * 0.85, scale, scale * 0.85);
  };

  const deciduous = sample.trees.filter(tree => tree.variant !== PINE_TREE_VARIANT);
  const pine = sample.trees.filter(tree => tree.variant === PINE_TREE_VARIANT);

  if (deciduous.length > 0) {
    const trunk = createTreeTrunk(scene, 'raw-replay-deciduous-trunks', 0.4, 0.1);
    trunk.material = trunkMaterial;
    applyInstances(trunk, matricesFor(deciduous, uniformScale, 0.02), deciduous.length);

    const canopy = createDeciduousCanopy(scene);
    canopy.material = createFoliageMaterial(
      scene,
      'raw-replay-deciduous-mat',
      new Color3(0.05, 0.085, 0.03),
      new Color3(0.4, 0.45, 0.34),
    );
    applyInstances(canopy, matricesFor(deciduous, uniformScale, 0.02), deciduous.length);
  }

  if (pine.length > 0) {
    const trunk = createTreeTrunk(scene, 'raw-replay-pine-trunks', 0.3, 0.09);
    trunk.material = trunkMaterial;
    applyInstances(trunk, matricesFor(pine, uniformScale, 0.02), pine.length);

    const canopy = createPineCanopy(scene);
    canopy.material = createFoliageMaterial(
      scene,
      'raw-replay-pine-mat',
      new Color3(0.035, 0.07, 0.03),
      new Color3(0.34, 0.42, 0.32),
    );
    applyInstances(canopy, matricesFor(pine, uniformScale, 0.02), pine.length);
  }

  if (grassCount > 0) {
    // Clump cards: three crossed alpha-tested quads plus a flat base patch. A
    // clump is a handful of triangles instead of ~50 blades, and each card
    // covers far more ground at survey scale.
    const cardStyles = [
      { emissive: new Color3(0.05, 0.085, 0.028), ambient: new Color3(0.38, 0.48, 0.28) },
      { emissive: new Color3(0.042, 0.075, 0.03), ambient: new Color3(0.34, 0.45, 0.27) },
    ];
    const cardScale = (placement: VegetationPlacement) =>
      new Vector3(placement.scale * 1.45, placement.scale, placement.scale * 1.45);

    cardStyles.forEach((style, variant) => {
      const placements = sample.grass.filter((_, index) => index % 2 === variant);
      if (placements.length === 0) return;
      const mesh = createCardMesh(scene, `raw-replay-grass-card-${variant}`, 3);
      const texture = createCardTexture(
        scene,
        `raw-replay-grass-card-tex-${variant}`,
        (ctx, size) => paintGrassClump(ctx, size, variant),
      );
      mesh.material = createCardMaterial(
        scene,
        `raw-replay-grass-card-mat-${variant}`,
        texture,
        style.emissive,
        style.ambient,
      );
      applyInstances(mesh, matricesFor(placements, cardScale, 0.045), placements.length, false);
    });

    // A flat tinted patch under every clump fills the ground between cards, so
    // the layer reads as a blanket from above instead of a field of thin lines.
    const skirtMesh = createCardMesh(scene, 'raw-replay-grass-skirts', 0, true);
    const skirtTexture = createCardTexture(scene, 'raw-replay-grass-skirt-tex', paintGrassPatch);
    skirtMesh.material = createCardMaterial(
      scene,
      'raw-replay-grass-skirt-mat',
      skirtTexture,
      new Color3(0.045, 0.075, 0.028),
      new Color3(0.36, 0.46, 0.27),
      -2,
    );
    applyInstances(
      skirtMesh,
      matricesFor(
        sample.grass,
        placement => new Vector3(placement.scale * 1.7, 1, placement.scale * 1.7),
        0,
      ),
      sample.grass.length,
      false,
    );

    // Small flowers ride the grass placements, offset off the clump centre so
    // they are not buried inside a card. Three colours, one texture each.
    const flowerPlacements = sample.grass
      .filter((_, index) => index % 9 === 0)
      .map((placement, flowerIndex) => {
        const angle = flowerIndex * 2.399963229728653;
        return {
          variant: flowerIndex % 3,
          placement: {
            ...placement,
            easting: placement.easting + Math.cos(angle) * placement.scale * 0.35,
            northing: placement.northing + Math.sin(angle) * placement.scale * 0.35,
          },
        };
      });
    const flowerStyles = [
      { emissive: new Color3(0.07, 0.065, 0.05), ambient: new Color3(0.55, 0.52, 0.45) },
      { emissive: new Color3(0.08, 0.07, 0.02), ambient: new Color3(0.58, 0.52, 0.32) },
      { emissive: new Color3(0.055, 0.04, 0.075), ambient: new Color3(0.5, 0.45, 0.55) },
    ];
    flowerStyles.forEach((style, variant) => {
      const placements = flowerPlacements
        .filter(flower => flower.variant === variant)
        .map(flower => flower.placement);
      if (placements.length === 0) return;
      const mesh = createCardMesh(scene, `raw-replay-flower-card-${variant}`, 2);
      const texture = createCardTexture(
        scene,
        `raw-replay-flower-card-tex-${variant}`,
        (ctx, size) => paintFlowerClump(ctx, size, variant),
      );
      mesh.material = createCardMaterial(
        scene,
        `raw-replay-flower-card-mat-${variant}`,
        texture,
        style.emissive,
        style.ambient,
      );
      applyInstances(
        mesh,
        matricesFor(
          placements,
          placement => new Vector3(
            placement.scale * 0.85,
            placement.scale * 0.8,
            placement.scale * 0.85,
          ),
          0.03,
        ),
        placements.length,
        false,
      );
    });
  }

  return {
    root,
    stats: {
      trees: treeCount,
      grass: grassCount,
      canopyCoverage: sample.canopyCoverage,
      grassCoverage: sample.grassCoverage,
      treeMix: { deciduous: deciduous.length, pine: pine.length },
      sourceLabel: undefined,
    },
    dispose: () => {
      // Detach from the live shadow map before the meshes go away.
      casters.forEach(mesh => shadowGenerator?.removeShadowCaster(mesh, true));
      root.dispose(false, true);
    },
  };
}
