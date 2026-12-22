/**
 * Raw Replay — Procedural Animal Coat & Plumage Atlas Generator.
 *
 * Synthesizes lightweight 256×256 UV textures from a declarative `CoatRecipe`
 * and caches one shared `StandardMaterial` per species on the Babylon scene.
 *
 * UV Layout Convention (shared across avian, chiroptera, and future rigs):
 * - v ∈ [0.50 .. 1.00] (top half of canvas y ∈ [0 .. 128]): Body, Head, Tail
 *   - u ∈ [0.00 .. 0.50]: Dorsal (crown at high v, back at mid v, tail at u ~ 0.25, v ~ 0.55)
 *   - u ∈ [0.50 .. 1.00]: Ventral (throat at high v, breast/chest at mid v, belly at v ~ 0.55)
 * - v ∈ [0.00 .. 0.50] (bottom half of canvas y ∈ [128 .. 256]): Wings / Membranes
 *   - u ∈ [0.00 .. 1.00]: Wing spanwise root (u = 0) to primary wingtip (u = 1),
 *     leading edge near y = 132, trailing edge near y = 252.
 */

import {
  Color3,
  DynamicTexture,
  Material,
  NullEngine,
  RawTexture,
  Scene,
  StandardMaterial,
  Texture,
} from '@babylonjs/core';
import type { AnimalSpeciesDefinition, CoatRecipe } from '../../../services/rawReplay/animals/types';
import { hashSurveySeed, createSeededRng } from '../../../services/rawReplay/animals/simulation';

const ATLAS_SIZE = 256;

const parseHexRgb = (hex: string): [number, number, number] => {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return [120, 120, 120];
  return [
    parseInt(clean.slice(0, 2), 16) || 0,
    parseInt(clean.slice(2, 4), 16) || 0,
    parseInt(clean.slice(4, 6), 16) || 0,
  ];
};

const rgbCss = (rgb: [number, number, number], alpha = 1): string =>
  alpha >= 0.999
    ? `rgb(${Math.round(rgb[0])}, ${Math.round(rgb[1])}, ${Math.round(rgb[2])})`
    : `rgba(${Math.round(rgb[0])}, ${Math.round(rgb[1])}, ${Math.round(rgb[2])}, ${alpha.toFixed(3)})`;

const mixRgb = (
  a: [number, number, number],
  b: [number, number, number],
  t: number,
): [number, number, number] => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];

function paintCoatAtlas(
  ctx: CanvasRenderingContext2D,
  size: number,
  speciesId: string,
  coat: CoatRecipe,
): void {
  const half = size * 0.5;
  const rng = createSeededRng(hashSurveySeed(speciesId));

  const dorsal = parseHexRgb(coat.dorsal);
  const ventral = parseHexRgb(coat.ventral);
  const crown = parseHexRgb(coat.crown ?? coat.dorsal);
  const throat = parseHexRgb(coat.throat ?? coat.ventral);
  const breast = parseHexRgb(coat.breastPatch ?? coat.ventral);
  const wingBar = parseHexRgb(coat.wingBar ?? coat.dorsal);
  const wingTip = parseHexRgb(coat.wingTip ?? coat.dorsal);
  const tail = parseHexRgb(coat.tail ?? coat.dorsal);
  const collar = coat.collar ? parseHexRgb(coat.collar) : null;
  const memAlpha = coat.pattern === 'membrane-translucent' ? (coat.membraneAlpha ?? 0.88) : 1;

  ctx.clearRect(0, 0, size, size);

  // ── 1. Top-left quadrant: Dorsal body, crown & tail ────────────────────────
  const dorsalGrad = ctx.createLinearGradient(0, 0, 0, half);
  dorsalGrad.addColorStop(0, rgbCss(crown));
  dorsalGrad.addColorStop(0.35, rgbCss(dorsal));
  dorsalGrad.addColorStop(0.78, rgbCss(dorsal));
  dorsalGrad.addColorStop(1, rgbCss(tail));
  ctx.fillStyle = dorsalGrad;
  ctx.fillRect(0, 0, half, half);

  // ── 2. Top-right quadrant: Ventral throat, breast & belly ──────────────────
  const ventralGrad = ctx.createLinearGradient(half, 0, half, half);
  ventralGrad.addColorStop(0, rgbCss(throat));
  ventralGrad.addColorStop(0.24, rgbCss(throat));
  ventralGrad.addColorStop(0.34, rgbCss(breast));
  ventralGrad.addColorStop(0.72, rgbCss(coat.pattern === 'robin-breast' ? breast : ventral));
  ventralGrad.addColorStop(1, rgbCss(ventral));
  ctx.fillStyle = ventralGrad;
  ctx.fillRect(half, 0, half, half);

  // Pattern-specific markings on body quadrants
  if (coat.pattern === 'robin-breast') {
    // Rich warm rufous oval across the chest, crisp pale lower belly
    ctx.fillStyle = rgbCss(breast);
    ctx.beginPath();
    ctx.ellipse(half * 1.5, half * 0.56, half * 0.44, half * 0.3, 0, 0, Math.PI * 2);
    ctx.fill();
  } else if (coat.pattern === 'jay-barred' && collar) {
    // Distinct black necklace collar across throat/upper chest
    ctx.strokeStyle = rgbCss(collar);
    ctx.lineWidth = size * 0.032;
    ctx.beginPath();
    ctx.arc(half * 1.5, half * 0.16, half * 0.32, 0.15 * Math.PI, 0.85 * Math.PI);
    ctx.stroke();
  } else if (coat.pattern === 'swallow-bib') {
    // Dark chest band below cinnamon throat
    ctx.fillStyle = rgbCss(breast);
    ctx.fillRect(half, half * 0.26, half, half * 0.13);
  } else if (coat.pattern === 'raptor-mottle') {
    // Belly band speckles on red-tailed hawk
    ctx.fillStyle = rgbCss(breast, 0.72);
    for (let s = 0; s < 48; s += 1) {
      const sx = half + rng() * half;
      const sy = half * (0.42 + rng() * 0.32);
      ctx.fillRect(sx, sy, size * 0.018, size * 0.01);
    }
  } else if (coat.pattern === 'turkey-bronze') {
    // Iridescent bronze/copper dorsal & breast feather scallops + banded tail tip
    ctx.fillStyle = rgbCss(dorsal);
    ctx.fillRect(0, 0, half, half);
    ctx.fillStyle = rgbCss(breast);
    ctx.fillRect(half, 0, half, half);

    const copper = collar ?? [156, 102, 49];
    for (let row = 0; row < 6; row += 1) {
      const y = size * (0.04 + row * 0.055);
      ctx.fillStyle = rgbCss(copper, 0.52);
      ctx.fillRect(0, y, size, size * 0.016);
      ctx.fillStyle = rgbCss(wingTip, 0.65);
      ctx.fillRect(0, y + size * 0.016, size, size * 0.008);
    }

    // Tail fan bands along bottom of dorsal quadrant (v ~ 0.50..0.64)
    ctx.fillStyle = rgbCss(tail);
    ctx.fillRect(0, half * 0.72, half, half * 0.28);
    ctx.fillStyle = rgbCss(wingTip);
    ctx.fillRect(0, half * 0.84, half, half * 0.07);
    ctx.fillStyle = rgbCss(wingBar);
    ctx.fillRect(0, half * 0.91, half, half * 0.09);
  }

  // ── 3. Bottom half: Spanwise Wing (u: root -> wingtip, y: leading -> trailing)
  const wingGrad = ctx.createLinearGradient(0, half, size, half);
  wingGrad.addColorStop(0, rgbCss(dorsal, memAlpha));
  wingGrad.addColorStop(0.58, rgbCss(mixRgb(dorsal, wingTip, 0.25), memAlpha));
  wingGrad.addColorStop(1, rgbCss(wingTip, memAlpha));
  ctx.fillStyle = wingGrad;
  ctx.fillRect(0, half, size, half);

  if (coat.pattern === 'jay-barred') {
    // Bold black secondary bars + crisp white covert & trailing spots
    ctx.fillStyle = rgbCss(collar ?? [20, 24, 32]);
    for (let bar = 1; bar <= 5; bar += 1) {
      const bx = size * (0.14 + bar * 0.11);
      ctx.fillRect(bx, half + size * 0.04, size * 0.018, half * 0.84);
    }
    ctx.fillStyle = rgbCss(wingBar);
    ctx.fillRect(size * 0.12, half + half * 0.34, size * 0.54, size * 0.035);
    ctx.fillRect(size * 0.16, half + half * 0.74, size * 0.48, size * 0.04);
  } else if (coat.pattern === 'raptor-mottle') {
    // Pale under-wing / covert mottling + dark patagial leading bar
    ctx.fillStyle = rgbCss(wingBar, 0.65);
    ctx.fillRect(0, half, size * 0.62, size * 0.045);
    for (let bar = 0; bar < 7; bar += 1) {
      ctx.fillStyle = rgbCss(ventral, 0.22);
      ctx.fillRect(0, half + half * (0.2 + bar * 0.1), size * 0.85, size * 0.014);
    }
  } else if (coat.pattern === 'turkey-bronze') {
    // Iconic wild-turkey dark primaries with crisp pale/buff barring
    ctx.fillStyle = rgbCss(wingBar, 0.85);
    for (let bar = 1; bar <= 6; bar += 1) {
      const bx = size * (0.1 + bar * 0.125);
      ctx.fillRect(bx, half + size * 0.03, size * 0.022, half * 0.88);
    }
    ctx.fillStyle = rgbCss(collar ?? [156, 102, 49], 0.45);
    ctx.fillRect(0, half, size * 0.45, size * 0.055);
  } else if (coat.pattern === 'membrane-translucent') {
    // Darker leathery forearm leading edge & subtle collagen veins across bat patagium
    ctx.fillStyle = rgbCss(crown, 1);
    ctx.fillRect(0, half, size, size * 0.045);
    ctx.strokeStyle = rgbCss(wingBar, 0.55);
    ctx.lineWidth = Math.max(1.2, size * 0.008);
    for (let rib = 0; rib < 4; rib += 1) {
      ctx.beginPath();
      ctx.moveTo(size * 0.26, half + size * 0.03);
      ctx.lineTo(size * (0.38 + rib * 0.19), size - 2);
      ctx.stroke();
    }
  }

  // ── 4. Procedural micro-grain (feather shingles / fur texture) ─────────────
  const grain = coat.grainStrength ?? 0.14;
  if (grain > 0.01) {
    const strokes = 220;
    for (let i = 0; i < strokes; i += 1) {
      const gx = rng() * size;
      const gy = rng() * size;
      const bright = rng() > 0.5;
      ctx.fillStyle = bright
        ? `rgba(255, 255, 255, ${(grain * 0.38).toFixed(3)})`
        : `rgba(0, 0, 0, ${(grain * 0.45).toFixed(3)})`;
      const w = gy < half ? size * 0.016 : size * 0.032;
      const h = gy < half ? size * 0.024 : size * 0.01;
      ctx.fillRect(gx, gy, w, h);
    }
  }
}

function buildCoatTextureSafe(
  scene: Scene,
  name: string,
  speciesId: string,
  coat: CoatRecipe,
): Texture {
  const engine = scene.getEngine();
  if (!engine || engine instanceof NullEngine || engine.getClassName?.() === 'NullEngine') {
    const rgb = parseHexRgb(coat.dorsal);
    const fallback = RawTexture.CreateRGBATexture(
      new Uint8Array([rgb[0], rgb[1], rgb[2], 255]),
      1,
      1,
      scene,
      false,
      false,
      Texture.TRILINEAR_SAMPLINGMODE,
    );
    fallback.name = name;
    return fallback;
  }

  const tex = new DynamicTexture(name, { width: ATLAS_SIZE, height: ATLAS_SIZE }, scene, true);
  const ctx = tex.getContext() as unknown as CanvasRenderingContext2D | null;
  if (ctx) {
    paintCoatAtlas(ctx, ATLAS_SIZE, speciesId, coat);
  }
  tex.hasAlpha = coat.pattern === 'membrane-translucent';
  tex.update(true);
  tex.wrapU = Texture.CLAMP_ADDRESSMODE;
  tex.wrapV = Texture.CLAMP_ADDRESSMODE;
  return tex;
}

export interface SpeciesMaterialBundle {
  coatMaterial: StandardMaterial;
  beakMaterial: StandardMaterial;
}

/**
 * Returns (or creates and caches on `scene`) the coat and beak materials for a species.
 */
export function getOrCreateSpeciesMaterials(
  scene: Scene,
  species: AnimalSpeciesDefinition,
): SpeciesMaterialBundle {
  const coatMatName = `raw-replay-animal-coat-mat-${species.id}`;
  const beakMatName = `raw-replay-animal-beak-mat-${species.id}`;

  let coatMat = scene.getMaterialByName(coatMatName) as StandardMaterial | null;
  if (!coatMat) {
    coatMat = new StandardMaterial(coatMatName, scene);
    const tex = buildCoatTextureSafe(
      scene,
      `raw-replay-animal-coat-tex-${species.id}`,
      species.id,
      species.coat,
    );
    coatMat.diffuseTexture = tex;
    coatMat.diffuseColor = Color3.White();
    coatMat.specularColor = new Color3(0.08, 0.08, 0.09);
    // Modest ambient/emissive floor so dark crows & nocturnal bats remain readable against night skies
    const baseTint = Color3.FromHexString(species.coat.dorsal);
    coatMat.emissiveColor = baseTint.scale(species.activity === 'nocturnal' ? 0.24 : 0.12);
    coatMat.ambientColor = new Color3(0.35, 0.35, 0.38);
    coatMat.backFaceCulling = false;
    coatMat.twoSidedLighting = true;
    if (species.coat.pattern === 'membrane-translucent') {
      coatMat.useAlphaFromDiffuseTexture = true;
      coatMat.transparencyMode = Material.MATERIAL_ALPHABLEND;
    }
  }

  let beakMat = scene.getMaterialByName(beakMatName) as StandardMaterial | null;
  if (!beakMat) {
    beakMat = new StandardMaterial(beakMatName, scene);
    const beakCol = Color3.FromHexString(species.coat.beak ?? '#2b2d34');
    beakMat.diffuseColor = beakCol;
    beakMat.emissiveColor = beakCol.scale(0.14);
    beakMat.specularColor = new Color3(0.18, 0.18, 0.18);
  }

  return { coatMaterial: coatMat, beakMaterial: beakMat };
}
