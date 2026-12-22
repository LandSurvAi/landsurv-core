/**
 * Raw Replay — Procedural Terrestrial Wild Turkey (Galliform) 3D Rig Builder.
 *
 * Generates an articulated Wild Turkey for the Thanksgiving seasonal theme:
 * - Plump iridescent bronze torso + chest beard
 * - Upright fanned tail with banded bronze/dark/buff feathers
 * - Folded barred wings that tuck while waddling and flutter if startled
 * - Articulated neck & bare slate-blue head with crimson wattle, snood, and
 *   pecking/walking head-bob kinematics
 * - Alternating left/right legs and 3-toed feet synced to `agent.gaitPhase`
 */

import {
  Color3,
  Matrix,
  Mesh,
  MeshBuilder,
  Scene,
  StandardMaterial,
  TransformNode,
  VertexBuffer,
  VertexData,
} from '@babylonjs/core';
import type {
  AnimalSpeciesDefinition,
  AvianMorphParams,
  SimulatedAnimalAgent,
} from '../../../services/rawReplay/animals/types';
import type { ArticulatedAnimalRig } from './avianRig';
import { getOrCreateSpeciesMaterials } from './coatTextures';

function remapTurkeyBodyUvs(mesh: Mesh, zMin: number, zMax: number): void {
  const positions = mesh.getVerticesData(VertexBuffer.PositionKind);
  const normals = mesh.getVerticesData(VertexBuffer.NormalKind);
  if (!positions || !normals) return;

  const spanZ = Math.max(1e-4, zMax - zMin);
  const uvs = new Float32Array((positions.length / 3) * 2);
  for (let i = 0, uvIdx = 0; i < positions.length; i += 3, uvIdx += 2) {
    const x = positions[i];
    const z = positions[i + 2];
    const ny = normals[i + 1];
    const forwardT = Math.min(1, Math.max(0, (z - zMin) / spanZ));
    // Stay inside upper portion of body quadrants (v ∈ [0.68..0.97]) to avoid tail-band strip
    const v = 0.68 + forwardT * 0.29;
    const lateral = Math.min(1, Math.max(0, Math.abs(x) * 2.4));
    const u = ny >= -0.08 ? 0.1 + lateral * 0.32 : 0.58 + (1 - lateral) * 0.34;
    uvs[uvIdx] = u;
    uvs[uvIdx + 1] = v;
  }
  mesh.setVerticesData(VertexBuffer.UVKind, uvs, false);
}

/**
 * Builds the upright semicircular fanned turkey tail in the XY/YZ plane relative to `tailPivot`.
 * Uses dorsal tail-band UVs (v ∈ [0.505..0.635]) so every feather shows bronze + dark + buff tip bands.
 */
function buildTurkeyTailFanMesh(
  scene: Scene,
  name: string,
  tailLen: number,
  spreadRad: number,
): Mesh {
  const featherCount = 9;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i < featherCount; i += 1) {
    const frac = featherCount > 1 ? i / (featherCount - 1) : 0.5;
    const centerAngle = (frac - 0.5) * spreadRad;
    const halfFeatherAngle = (spreadRad / featherCount) * 0.56;
    const a0 = centerAngle - halfFeatherAngle;
    const a1 = centerAngle + halfFeatherAngle;
    const fanDepth = -Math.cos(centerAngle) * tailLen * 0.07;
    const rootR = tailLen * 0.16;
    const tipR = tailLen * (0.94 + 0.06 * Math.cos(centerAngle * 1.4));

    const baseIdx = i * 4;
    positions.push(
      Math.sin(a0) * rootR * 0.45, Math.cos(a0) * rootR, 0,
      Math.sin(a1) * rootR * 0.45, Math.cos(a1) * rootR, 0,
      Math.sin(a0) * tipR, Math.cos(a0) * tipR, fanDepth,
      Math.sin(a1) * tipR, Math.cos(a1) * tipR, fanDepth,
    );

    const uBase = 0.08 + frac * 0.34;
    uvs.push(
      uBase - 0.02, 0.635,
      uBase + 0.02, 0.635,
      uBase - 0.02, 0.505,
      uBase + 0.02, 0.505,
    );

    indices.push(
      baseIdx, baseIdx + 2, baseIdx + 1,
      baseIdx + 1, baseIdx + 2, baseIdx + 3,
    );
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
  mesh.isPickable = false;
  return mesh;
}

/**
 * Builds one folded/cambered barred turkey wing extending along `side` (+1 right, -1 left).
 */
function buildTurkeyWingMesh(
  scene: Scene,
  name: string,
  morph: AvianMorphParams,
  side: 1 | -1,
): Mesh {
  const halfSpan = Math.max(0.14, morph.wingspanM * 0.42);
  const rootChord = halfSpan * morph.wingChordRatio;
  const tipChord = rootChord * 0.65;
  const camber = halfSpan * 0.05;

  const stations = [
    { s: 0.0, leadZ: rootChord * 0.42, trailZ: -rootChord * 0.58, y: 0 },
    { s: 0.45, leadZ: rootChord * 0.36, trailZ: -rootChord * 0.62, y: camber },
    { s: 0.82, leadZ: tipChord * 0.25, trailZ: -tipChord * 0.78, y: camber * 0.45 },
    { s: 1.0, leadZ: tipChord * 0.05, trailZ: -tipChord * 0.65, y: -camber * 0.15 },
  ];

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i < stations.length; i += 1) {
    const st = stations[i];
    const x = side * st.s * halfSpan;
    positions.push(x, st.y, st.leadZ);
    uvs.push(st.s, 0.47);
    positions.push(x, st.y * 0.6, st.trailZ);
    uvs.push(st.s, 0.03);
  }

  for (let seg = 0; seg < stations.length - 1; seg += 1) {
    const a = seg * 2;
    const b = a + 1;
    const c = a + 2;
    const d = a + 3;
    if (side === 1) {
      indices.push(a, c, b, b, c, d);
    } else {
      indices.push(a, b, c, b, d, c);
    }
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
  mesh.isPickable = false;
  return mesh;
}

function getOrCreateAccentMaterial(
  scene: Scene,
  matName: string,
  hexColor: string,
  emissiveScale = 0.16,
): StandardMaterial {
  const existing = scene.getMaterialByName(matName) as StandardMaterial | null;
  if (existing) return existing;
  const mat = new StandardMaterial(matName, scene);
  const col = Color3.FromHexString(hexColor);
  mat.diffuseColor = col;
  mat.emissiveColor = col.scale(emissiveScale);
  mat.specularColor = new Color3(0.12, 0.12, 0.12);
  mat.ambientColor = new Color3(0.32, 0.32, 0.32);
  return mat;
}

function buildTurkeyLeg(
  scene: Scene,
  prefix: string,
  side: 1 | -1,
  legLen: number,
  bodyW: number,
  coatMat: StandardMaterial,
  legMat: StandardMaterial,
): TransformNode {
  const pivot = new TransformNode(`${prefix}-leg-${side > 0 ? 'r' : 'l'}-pivot`, scene);
  pivot.position.set(side * bodyW * 0.21, legLen, -legLen * 0.05);

  const thighH = legLen * 0.44;
  const thigh = MeshBuilder.CreateCylinder(
    `${prefix}-thigh-${side}`,
    {
      height: thighH,
      diameterTop: legLen * 0.28,
      diameterBottom: legLen * 0.12,
      tessellation: 6,
    },
    scene,
  );
  remapTurkeyBodyUvs(thigh, -legLen * 0.2, legLen * 0.2);
  thigh.position.set(0, -thighH * 0.46, 0);
  thigh.parent = pivot;
  thigh.material = coatMat;
  thigh.isPickable = false;

  const tarsusH = legLen * 0.58;
  const tarsus = MeshBuilder.CreateCylinder(
    `${prefix}-tarsus-${side}`,
    {
      height: tarsusH,
      diameterTop: legLen * 0.085,
      diameterBottom: legLen * 0.075,
      tessellation: 5,
    },
    scene,
  );
  tarsus.position.set(0, -thighH - tarsusH * 0.46, -legLen * 0.02);
  tarsus.parent = pivot;
  tarsus.material = legMat;
  tarsus.isPickable = false;

  // Splayed 3-toed foot at ground level (y = -legLen)
  const toeLen = legLen * 0.34;
  const toeAngles = [-0.42, 0, 0.42];
  const toeParts = toeAngles.map((ang, idx) => {
    const toe = MeshBuilder.CreateBox(
      `${prefix}-toe-${side}-${idx}`,
      { width: legLen * 0.05, height: legLen * 0.035, depth: toeLen },
      scene,
    );
    toe.bakeTransformIntoVertices(
      Matrix.Translation(0, 0, toeLen * 0.42)
        .multiply(Matrix.RotationY(ang))
        .multiply(Matrix.Translation(0, -legLen + legLen * 0.02, 0)),
    );
    return toe;
  });
  const foot = Mesh.MergeMeshes(toeParts, true, true, undefined, false, false);
  if (foot) {
    foot.name = `${prefix}-foot-${side}`;
    foot.parent = pivot;
    foot.material = legMat;
    foot.isPickable = false;
  }

  return pivot;
}

export function createTurkeyRig(
  scene: Scene,
  species: AnimalSpeciesDefinition,
  instanceKey: string | number,
): ArticulatedAnimalRig {
  const morph: AvianMorphParams =
    species.morph.family === 'avian'
      ? species.morph.params
      : {
          bodyLengthM: 0.68,
          bodyPlumpness: 0.62,
          wingspanM: 1.05,
          wingChordRatio: 0.42,
          wingSweep: 0.16,
          wingTipRoundness: 0.85,
          tailLengthRatio: 0.54,
          tailFanRatio: 1.85,
          tailFork: -0.35,
          headScale: 0.13,
          neckLengthRatio: 0.42,
          beakLengthRatio: 0.82,
          beakHook: 0.14,
          crestHeightRatio: 0,
          galliform: {
            legLengthRatio: 0.42,
            tailFanSpreadRad: 2.15,
            wattleScale: 1.0,
            snoodScale: 1.0,
            beardLengthRatio: 0.24,
          },
        };

  const galliform = morph.galliform ?? {
    legLengthRatio: 0.42,
    tailFanSpreadRad: 2.15,
    wattleScale: 1.0,
    snoodScale: 1.0,
    beardLengthRatio: 0.24,
  };

  const { coatMaterial, beakMaterial } = getOrCreateSpeciesMaterials(scene, species);
  const headMaterial = getOrCreateAccentMaterial(
    scene,
    `raw-replay-turkey-head-mat-${species.id}`,
    species.coat.crown ?? '#4a6e8c',
    0.16,
  );
  const wattleMaterial = getOrCreateAccentMaterial(
    scene,
    `raw-replay-turkey-wattle-mat-${species.id}`,
    species.coat.throat ?? '#c92a2a',
    0.22,
  );
  const legMaterial = getOrCreateAccentMaterial(
    scene,
    `raw-replay-turkey-leg-mat-${species.id}`,
    '#c88c58',
    0.14,
  );
  const beardMaterial = getOrCreateAccentMaterial(
    scene,
    `raw-replay-turkey-beard-mat-${species.id}`,
    '#1b1715',
    0.1,
  );

  const prefix = `raw-replay-turkey-${species.id}-${instanceKey}`;
  const root = new TransformNode(`${prefix}-root`, scene);
  const bodyTiltNode = new TransformNode(`${prefix}-tilt`, scene);
  bodyTiltNode.parent = root;

  const L = morph.bodyLengthM;
  const bodyW = L * morph.bodyPlumpness;
  const bodyH = bodyW * 0.88;
  const legLen = L * galliform.legLengthRatio;
  const torsoCenterY = legLen + bodyH * 0.34;

  // 1. Plump rounded torso
  const torso = MeshBuilder.CreateSphere(
    `${prefix}-torso`,
    { diameterX: bodyW, diameterY: bodyH, diameterZ: L * 0.88, segments: 7 },
    scene,
  );
  torso.position.set(0, torsoCenterY, 0);
  remapTurkeyBodyUvs(torso, -L * 0.44, L * 0.44);
  torso.parent = bodyTiltNode;
  torso.material = coatMaterial;
  torso.isPickable = false;

  // Chest beard tuft
  const beardLen = L * galliform.beardLengthRatio;
  const beard = MeshBuilder.CreateCylinder(
    `${prefix}-beard`,
    {
      height: beardLen,
      diameterTop: L * 0.032,
      diameterBottom: L * 0.065,
      tessellation: 5,
    },
    scene,
  );
  beard.position.set(0, torsoCenterY - bodyH * 0.14, L * 0.35);
  beard.rotation.x = 0.25;
  beard.parent = bodyTiltNode;
  beard.material = beardMaterial;
  beard.isPickable = false;

  // 2. Upright Fanned Turkey Tail
  const tailPivot = new TransformNode(`${prefix}-tail-pivot`, scene);
  tailPivot.parent = bodyTiltNode;
  tailPivot.position.set(0, torsoCenterY + bodyH * 0.12, -L * 0.33);
  const tailFan = buildTurkeyTailFanMesh(
    scene,
    `${prefix}-tail-fan`,
    L * morph.tailLengthRatio,
    galliform.tailFanSpreadRad,
  );
  tailFan.parent = tailPivot;
  tailFan.material = coatMaterial;

  // 3. Folded Barred Wings
  const shoulderX = bodyW * 0.42;
  const shoulderY = torsoCenterY + bodyH * 0.12;
  const shoulderZ = L * 0.08;

  const rightWingPivot = new TransformNode(`${prefix}-wing-r-pivot`, scene);
  rightWingPivot.parent = bodyTiltNode;
  rightWingPivot.position.set(shoulderX, shoulderY, shoulderZ);
  const rightWingMesh = buildTurkeyWingMesh(scene, `${prefix}-wing-r`, morph, 1);
  rightWingMesh.parent = rightWingPivot;
  rightWingMesh.material = coatMaterial;

  const leftWingPivot = new TransformNode(`${prefix}-wing-l-pivot`, scene);
  leftWingPivot.parent = bodyTiltNode;
  leftWingPivot.position.set(-shoulderX, shoulderY, shoulderZ);
  const leftWingMesh = buildTurkeyWingMesh(scene, `${prefix}-wing-l`, morph, -1);
  leftWingMesh.parent = leftWingPivot;
  leftWingMesh.material = coatMaterial;

  // 4. Articulated Neck + Slate-Blue Head + Crimson Wattle & Snood + Beak
  const neckPivot = new TransformNode(`${prefix}-neck-pivot`, scene);
  neckPivot.parent = bodyTiltNode;
  neckPivot.position.set(0, torsoCenterY + bodyH * 0.26, L * 0.29);

  const neckH = L * morph.neckLengthRatio * 0.72;
  const headR = L * morph.headScale;
  const neck = MeshBuilder.CreateCylinder(
    `${prefix}-neck`,
    {
      height: neckH,
      diameterTop: headR * 1.15,
      diameterBottom: headR * 1.85,
      tessellation: 6,
    },
    scene,
  );
  neck.bakeTransformIntoVertices(
    Matrix.Translation(0, neckH * 0.48, 0).multiply(Matrix.RotationX(0.18)),
  );
  const headCenterY = neckH * 0.94;
  const headCenterZ = neckH * 0.18;
  const head = MeshBuilder.CreateSphere(
    `${prefix}-head`,
    { diameter: headR * 2, segments: 6 },
    scene,
  );
  head.bakeTransformIntoVertices(Matrix.Translation(0, headCenterY, headCenterZ));

  const headAssembly = Mesh.MergeMeshes([neck, head], true, true, undefined, false, false) ?? neck;
  headAssembly.name = `${prefix}-head-assembly`;
  headAssembly.parent = neckPivot;
  headAssembly.material = headMaterial;
  headAssembly.isPickable = false;

  // Pale horn beak
  const beakLen = headR * 2 * morph.beakLengthRatio;
  const beak = MeshBuilder.CreateCylinder(
    `${prefix}-beak`,
    {
      height: beakLen,
      diameterTop: 0.002,
      diameterBottom: headR * 0.72,
      tessellation: 5,
    },
    scene,
  );
  beak.bakeTransformIntoVertices(
    Matrix.RotationX(Math.PI * 0.54).multiply(
      Matrix.Translation(0, headCenterY - headR * 0.1, headCenterZ + headR * 0.85 + beakLen * 0.36),
    ),
  );
  beak.parent = neckPivot;
  beak.material = beakMaterial;
  beak.isPickable = false;

  // Crimson throat wattle/caruncle + drooping snood
  const wattleScale = galliform.wattleScale;
  const wattleMain = MeshBuilder.CreateSphere(
    `${prefix}-wattle-main`,
    {
      diameterX: headR * 0.95 * wattleScale,
      diameterY: headR * 1.55 * wattleScale,
      diameterZ: headR * 0.95 * wattleScale,
      segments: 5,
    },
    scene,
  );
  wattleMain.bakeTransformIntoVertices(
    Matrix.Translation(0, headCenterY - headR * 1.25, headCenterZ + headR * 0.42),
  );
  const throatCaruncle = MeshBuilder.CreateSphere(
    `${prefix}-caruncle`,
    {
      diameterX: headR * 1.25 * wattleScale,
      diameterY: headR * 1.15 * wattleScale,
      diameterZ: headR * 1.15 * wattleScale,
      segments: 5,
    },
    scene,
  );
  throatCaruncle.bakeTransformIntoVertices(
    Matrix.Translation(0, headCenterY - headR * 2.15, headCenterZ + headR * 0.15),
  );
  const snood = MeshBuilder.CreateCylinder(
    `${prefix}-snood`,
    {
      height: headR * 1.25 * galliform.snoodScale,
      diameterTop: headR * 0.34,
      diameterBottom: headR * 0.22,
      tessellation: 5,
    },
    scene,
  );
  snood.bakeTransformIntoVertices(
    Matrix.RotationX(0.38).multiply(
      Matrix.Translation(0, headCenterY - headR * 0.06, headCenterZ + headR * 1.08),
    ),
  );
  const wattleMesh = Mesh.MergeMeshes([wattleMain, throatCaruncle, snood], true, true, undefined, false, false);
  if (wattleMesh) {
    wattleMesh.name = `${prefix}-wattle`;
    wattleMesh.parent = neckPivot;
    wattleMesh.material = wattleMaterial;
    wattleMesh.isPickable = false;
  }

  // Dark eyes
  ([-1, 1] as const).forEach(side => {
    const eye = MeshBuilder.CreateSphere(
      `${prefix}-eye-${side}`,
      { diameter: headR * 0.32, segments: 4 },
      scene,
    );
    eye.position.set(side * headR * 0.72, headCenterY + headR * 0.18, headCenterZ + headR * 0.48);
    eye.parent = neckPivot;
    eye.material = beardMaterial;
    eye.isPickable = false;
  });

  // 5. Articulated Left & Right Legs + Feet
  const rightLegPivot = buildTurkeyLeg(scene, prefix, 1, legLen, bodyW, coatMaterial, legMaterial);
  rightLegPivot.parent = root;
  const leftLegPivot = buildTurkeyLeg(scene, prefix, -1, legLen, bodyW, coatMaterial, legMaterial);
  leftLegPivot.parent = root;

  const shadowMeshes = [torso, tailFan, rightWingMesh, leftWingMesh, headAssembly];

  return {
    speciesId: species.id,
    root,
    shadowMeshes,
    setEnabled(enabled: boolean) {
      root.setEnabled(enabled);
    },
    applyPose(agent: SimulatedAnimalAgent, unitsPerMeter: number) {
      root.position.set(agent.x, agent.y, agent.z);
      const scale =
        unitsPerMeter *
        species.visualScale *
        agent.individualScale *
        Math.max(0.05, agent.presence);
      root.scaling.setAll(scale);
      root.rotation.set(0, agent.yaw, 0);

      const speedMps = Math.hypot(agent.vx, agent.vz) / Math.max(0.01, unitsPerMeter);
      const walkBlend = Math.min(1, speedMps / Math.max(0.2, species.brain.cruiseSpeedMps));

      // Subtle step-bob vertically and classic turkey side-to-side waddle roll
      const stepBob = Math.abs(Math.sin(agent.gaitPhase)) * 0.032 * L * walkBlend;
      const peckPitch = agent.peckProgress * 0.58;
      bodyTiltNode.position.set(0, stepBob, 0);
      bodyTiltNode.rotation.set(-agent.pitch + peckPitch * 0.45, 0, agent.bank);

      // Upright tail fan gently bobs while strutting
      tailPivot.rotation.set(-0.34 + Math.sin(agent.gaitPhase * 2) * 0.04 * walkBlend, 0, 0);

      // Neck bobs rhythmically forward/back on each stride, and dips down when pecking
      const walkHeadBob = Math.sin(agent.gaitPhase * 2) * 0.13 * walkBlend;
      neckPivot.rotation.set(walkHeadBob + peckPitch * 0.85, 0, 0);

      // Wings stay neatly tucked while waddling; flutter gently if startled/flushing
      const flutter = agent.flapEffort > 0.05 ? Math.sin(agent.wingPhase) * 0.55 * agent.flapEffort : 0;
      const tuckY = 1.28 * (1 - agent.flapEffort * 0.75);
      const tuckZ = -0.78 * (1 - agent.flapEffort * 0.85);
      rightWingPivot.rotation.set(0, tuckY, tuckZ + flutter);
      leftWingPivot.rotation.set(0, -tuckY, -tuckZ - flutter);

      // Alternating leg stride synced to `gaitPhase`
      const strideAmp = 0.48 * Math.min(1.25, speedMps / 1.1);
      const legBobOffset = stepBob * 0.35;
      rightLegPivot.position.y = legLen + legBobOffset;
      leftLegPivot.position.y = legLen + legBobOffset;
      rightLegPivot.rotation.set(Math.sin(agent.gaitPhase) * strideAmp, 0, 0);
      leftLegPivot.rotation.set(-Math.sin(agent.gaitPhase) * strideAmp, 0, 0);
    },
    dispose() {
      root.dispose(false, false);
    },
  };
}
