/**
 * Raw Replay — Parametric Base Avian (Bird) 3D Rig Builder.
 *
 * Generates any bird species from `AvianMorphParams` + `CoatRecipe`:
 * - Sculpted fusiform body mapped to dorsal (u < 0.5) & ventral (u > 0.5) atlas quadrants
 * - Proportioned head, optional crown crest (Blue Jay / Cardinal), and straight or hooked beak
 * - Fanned or forked tail plane
 * - Left & right hinged wing pivots with inner/outer sweep, taper, and wingtip roundness
 *
 * Local coordinate convention:
 * - +Z = forward (beak direction)
 * - +Y = dorsal up
 * - +X = right wing, -X = left wing
 */

import {
  Matrix,
  Mesh,
  MeshBuilder,
  Scene,
  TransformNode,
  Vector3,
  VertexBuffer,
  VertexData,
} from '@babylonjs/core';
import type {
  AnimalSpeciesDefinition,
  AvianMorphParams,
  SimulatedAnimalAgent,
} from '../../../services/rawReplay/animals/types';
import { getOrCreateSpeciesMaterials } from './coatTextures';
import { createTurkeyRig } from './turkeyRig';

export interface ArticulatedAnimalRig {
  readonly speciesId: string;
  readonly root: TransformNode;
  readonly shadowMeshes: ReadonlyArray<Mesh>;
  setEnabled: (enabled: boolean) => void;
  applyPose: (agent: SimulatedAnimalAgent, unitsPerMeter: number) => void;
  dispose: () => void;
}

/**
 * Remaps sphere/fuselage UVs into the CoatAtlas body quadrants:
 * - vertices with normal.y >= 0 -> dorsal quadrant (u ∈ [0.06..0.44], v ∈ [0.54..0.96])
 * - vertices with normal.y < 0  -> ventral quadrant (u ∈ [0.56..0.94], v ∈ [0.54..0.96])
 * where forward (+Z) maps to high v (crown / throat) and aft (-Z) maps to v ~ 0.56 (rump / belly).
 */
function remapBodyAtlasUvs(mesh: Mesh, zMin: number, zMax: number): void {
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
    // Canvas top (y = 0) corresponds to Babylon DynamicTexture v = 1
    const v = 0.56 + forwardT * 0.41;
    const lateral = Math.min(1, Math.max(0, Math.abs(x) * 2.5));
    const u = ny >= -0.05 ? 0.1 + lateral * 0.32 : 0.58 + (1 - lateral) * 0.34;
    uvs[uvIdx] = u;
    uvs[uvIdx + 1] = v;
  }
  mesh.setVerticesData(VertexBuffer.UVKind, uvs, false);
}

/**
 * Builds one custom low-poly double-sided cambered wing mesh extending along `side` (+1 right, -1 left).
 */
function buildWingMesh(
  scene: Scene,
  name: string,
  morph: AvianMorphParams,
  side: 1 | -1,
): Mesh {
  const halfSpan = Math.max(0.06, morph.wingspanM * 0.5 - morph.bodyLengthM * morph.bodyPlumpness * 0.28);
  const rootChord = halfSpan * morph.wingChordRatio;
  const sweepDist = halfSpan * morph.wingSweep;
  const tipChord = rootChord * (0.22 + morph.wingTipRoundness * 0.45);
  const camber = halfSpan * 0.035;

  // 4 spanwise stations: s = 0 (shoulder), 0.38 (wrist), 0.76 (outer primaries), 1.0 (wingtip)
  const stations = [
    { s: 0.0, leadZ: rootChord * 0.44, trailZ: -rootChord * 0.56, y: 0 },
    {
      s: 0.38,
      leadZ: rootChord * 0.46 - sweepDist * 0.15,
      trailZ: -rootChord * 0.54 - sweepDist * 0.18,
      y: camber,
    },
    {
      s: 0.76,
      leadZ: rootChord * 0.28 - sweepDist * 0.65,
      trailZ: -tipChord * 0.72 - sweepDist * 0.72,
      y: camber * 0.45,
    },
    {
      s: 1.0,
      leadZ: tipChord * 0.12 - sweepDist,
      trailZ: -tipChord * 0.52 - sweepDist * 1.05,
      y: -camber * 0.2,
    },
  ];

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i < stations.length; i += 1) {
    const st = stations[i];
    const x = side * st.s * halfSpan;
    // Leading vertex (atlas y = 128 -> v = 0.49) and trailing vertex (atlas y = 255 -> v = 0.02)
    positions.push(x, st.y, st.leadZ);
    uvs.push(st.s, 0.48);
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

/**
 * Builds the tail fan/fork mesh extending behind the torso (-Z).
 */
function buildTailMesh(scene: Scene, name: string, morph: AvianMorphParams): Mesh {
  const L = morph.bodyLengthM;
  const tailLen = L * morph.tailLengthRatio;
  const rootHalfW = L * morph.bodyPlumpness * 0.22;
  const tipHalfW = L * morph.bodyPlumpness * 0.5 * morph.tailFanRatio;
  const zRoot = -L * 0.42;
  const zOuterTip = zRoot - tailLen;
  // Positive tailFork -> center notch shorter than outer streamers (swallow); negative -> rounded/wedge fan (hawk/jay)
  const zCenterTip = zOuterTip + tailLen * morph.tailFork * 0.55;

  const positions = [
    -rootHalfW, 0, zRoot,
    rootHalfW, 0, zRoot,
    -tipHalfW, 0.004 * L, zOuterTip,
    0, 0.006 * L, zCenterTip,
    tipHalfW, 0.004 * L, zOuterTip,
  ];
  const uvs = [
    0.16, 0.6,
    0.34, 0.6,
    0.1, 0.51,
    0.25, 0.51,
    0.4, 0.51,
  ];
  const indices = [
    0, 2, 3,
    0, 3, 1,
    1, 3, 4,
  ];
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

export function createAvianRig(
  scene: Scene,
  species: AnimalSpeciesDefinition,
  instanceKey: string | number,
): ArticulatedAnimalRig {
  if (species.morph.family === 'avian' && species.morph.params.galliform) {
    return createTurkeyRig(scene, species, instanceKey);
  }
  const morph: AvianMorphParams =
    species.morph.family === 'avian'
      ? species.morph.params
      : {
          bodyLengthM: 0.25,
          bodyPlumpness: 0.4,
          wingspanM: 0.42,
          wingChordRatio: 0.34,
          wingSweep: 0.14,
          wingTipRoundness: 0.5,
          tailLengthRatio: 0.55,
          tailFanRatio: 0.9,
          tailFork: 0,
          headScale: 0.2,
          neckLengthRatio: 0.12,
          beakLengthRatio: 0.75,
          beakHook: 0,
          crestHeightRatio: 0,
        };

  const { coatMaterial, beakMaterial } = getOrCreateSpeciesMaterials(scene, species);
  const prefix = `raw-replay-bird-${species.id}-${instanceKey}`;

  const root = new TransformNode(`${prefix}-root`, scene);
  const bodyTiltNode = new TransformNode(`${prefix}-tilt`, scene);
  bodyTiltNode.parent = root;

  const L = morph.bodyLengthM;
  const bodyW = L * morph.bodyPlumpness;
  const bodyH = bodyW * 0.92;

  // 1. Torso + Head + Tail merged into a single coated fuselage draw call
  const torso = MeshBuilder.CreateSphere(
    `${prefix}-torso-part`,
    { diameterX: bodyW, diameterY: bodyH, diameterZ: L, segments: 6 },
    scene,
  );

  const headR = L * morph.headScale;
  const headZ = L * (0.44 + morph.neckLengthRatio * 0.45);
  const headY = bodyH * 0.32 + L * morph.neckLengthRatio * 0.35;
  const head = MeshBuilder.CreateSphere(
    `${prefix}-head-part`,
    { diameter: headR * 2, segments: 5 },
    scene,
  );
  head.bakeTransformIntoVertices(Matrix.Translation(0, headY, headZ));

  const coatParts: Mesh[] = [torso, head];

  if (morph.crestHeightRatio > 0.05) {
    const crestH = headR * (1.1 + morph.crestHeightRatio * 1.4);
    const crest = MeshBuilder.CreateCylinder(
      `${prefix}-crest-part`,
      {
        height: crestH,
        diameterTop: 0.002,
        diameterBottom: headR * 0.95,
        tessellation: 4,
      },
      scene,
    );
    const crestMatrix = Matrix.RotationX(-0.72).multiply(
      Matrix.Translation(0, headY + headR * 0.75, headZ - headR * 0.25),
    );
    crest.bakeTransformIntoVertices(crestMatrix);
    coatParts.push(crest);
  }

  const tail = buildTailMesh(scene, `${prefix}-tail-part`, morph);
  coatParts.forEach(part => {
    if (part !== tail) {
      remapBodyAtlasUvs(part, -L * 0.55, headZ + headR);
    }
  });
  coatParts.push(tail);

  const fuselage =
    Mesh.MergeMeshes(coatParts, true, true, undefined, false, false) ?? torso;
  fuselage.name = `${prefix}-fuselage`;
  fuselage.parent = bodyTiltNode;
  fuselage.material = coatMaterial;
  fuselage.isPickable = false;

  // 2. Beak (cone pointing +Z, slightly pitched downward when hooked)
  const beakLen = headR * 2 * morph.beakLengthRatio;
  const beak = MeshBuilder.CreateCylinder(
    `${prefix}-beak`,
    {
      height: beakLen,
      diameterTop: 0.001,
      diameterBottom: headR * (0.58 + morph.beakHook * 0.25),
      tessellation: 5,
    },
    scene,
  );
  const beakPitch = Math.PI * 0.5 + morph.beakHook * 0.42;
  beak.bakeTransformIntoVertices(
    Matrix.RotationX(beakPitch).multiply(
      Matrix.Translation(0, headY - headR * morph.beakHook * 0.2, headZ + headR * 0.85 + beakLen * 0.36),
    ),
  );
  beak.parent = bodyTiltNode;
  beak.material = beakMaterial;
  beak.isPickable = false;

  // 3. Hinged Left & Right Wings
  const shoulderX = bodyW * 0.34;
  const shoulderY = bodyH * 0.18;
  const shoulderZ = L * 0.08;

  const rightWingPivot = new TransformNode(`${prefix}-wing-r-pivot`, scene);
  rightWingPivot.parent = bodyTiltNode;
  rightWingPivot.position.set(shoulderX, shoulderY, shoulderZ);
  const rightWingMesh = buildWingMesh(scene, `${prefix}-wing-r`, morph, 1);
  rightWingMesh.parent = rightWingPivot;
  rightWingMesh.material = coatMaterial;

  const leftWingPivot = new TransformNode(`${prefix}-wing-l-pivot`, scene);
  leftWingPivot.parent = bodyTiltNode;
  leftWingPivot.position.set(-shoulderX, shoulderY, shoulderZ);
  const leftWingMesh = buildWingMesh(scene, `${prefix}-wing-l`, morph, -1);
  leftWingMesh.parent = leftWingPivot;
  leftWingMesh.material = coatMaterial;

  const shadowMeshes = [fuselage, rightWingMesh, leftWingMesh];
  const dihedral = species.brain.glideDihedralRad;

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

      // Yaw (+Z forward), pitch, and coordinated turn bank
      root.rotation.set(0, agent.yaw, 0);
      const perchedPitch = -0.34 * agent.perchFold; // upright posture when perched
      bodyTiltNode.rotation.set(
        -(agent.pitch * (1 - agent.perchFold) + perchedPitch),
        0,
        agent.bank * (1 - agent.perchFold),
      );

      // Asymmetric bird wing stroke: deeper, brisker downstroke + slightly lifted recovery
      const rawSin = Math.sin(agent.wingPhase);
      const stroke = rawSin >= 0 ? Math.pow(rawSin, 0.78) * 0.82 : -Math.pow(-rawSin, 0.85) * 0.68;
      const flightFlap = dihedral * (1 - agent.flapEffort * 0.6) + stroke * agent.flapEffort;

      const openT = 1 - agent.perchFold;
      // Folded wings sweep back along the flanks and droop slightly
      const foldSweepY = 1.24 * agent.perchFold;
      const foldDroopZ = -0.42 * agent.perchFold;

      rightWingPivot.rotation.set(
        rawSin * 0.12 * agent.flapEffort * openT,
        foldSweepY,
        flightFlap * openT + foldDroopZ,
      );
      leftWingPivot.rotation.set(
        rawSin * 0.12 * agent.flapEffort * openT,
        -foldSweepY,
        -flightFlap * openT - foldDroopZ,
      );
    },
    dispose() {
      root.dispose(false, false);
    },
  };
}
