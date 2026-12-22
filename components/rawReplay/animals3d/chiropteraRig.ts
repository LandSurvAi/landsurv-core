/**
 * Raw Replay — Parametric Base Chiroptera (Bat) 3D Rig Builder.
 *
 * Generates nocturnal bat species from `ChiropteraMorphParams` + `CoatRecipe`:
 * - Furry mammalian head & torso with prominent erect ears
 * - Diamond tail membrane (uropatagium)
 * - Scalloped, digit-sparred patagium wing membranes with deep rapid kinematics
 */

import {
  Matrix,
  Mesh,
  MeshBuilder,
  Scene,
  TransformNode,
  VertexBuffer,
  VertexData,
} from '@babylonjs/core';
import type {
  AnimalSpeciesDefinition,
  ChiropteraMorphParams,
  SimulatedAnimalAgent,
} from '../../../services/rawReplay/animals/types';
import type { ArticulatedAnimalRig } from './avianRig';
import { getOrCreateSpeciesMaterials } from './coatTextures';

function remapBatBodyUvs(mesh: Mesh, zMin: number, zMax: number): void {
  const positions = mesh.getVerticesData(VertexBuffer.PositionKind);
  const normals = mesh.getVerticesData(VertexBuffer.NormalKind);
  if (!positions || !normals) return;

  const spanZ = Math.max(1e-4, zMax - zMin);
  const uvs = new Float32Array((positions.length / 3) * 2);
  for (let i = 0, uvIdx = 0; i < positions.length; i += 3, uvIdx += 2) {
    const z = positions[i + 2];
    const ny = normals[i + 1];
    const forwardT = Math.min(1, Math.max(0, (z - zMin) / spanZ));
    uvs[uvIdx] = ny >= 0 ? 0.22 : 0.72;
    uvs[uvIdx + 1] = 0.58 + forwardT * 0.38;
  }
  mesh.setVerticesData(VertexBuffer.UVKind, uvs, false);
}

/**
 * Builds one scalloped bat patagium wing membrane along `side` (+1 right, -1 left)
 * with 5 spanwise finger-arch stations.
 */
function buildBatWingMesh(
  scene: Scene,
  name: string,
  morph: ChiropteraMorphParams,
  side: 1 | -1,
): Mesh {
  const halfSpan = Math.max(0.05, morph.wingspanM * 0.5 - morph.bodyLengthM * morph.bodyPlumpness * 0.25);
  const rootChord = halfSpan * morph.wingChordRatio;
  const scallop = rootChord * morph.scallopDepth;
  const camber = halfSpan * 0.055;

  // Alternating finger tips (peaks) and inter-digital membrane arches (scallops)
  const stations = [
    { s: 0.0, leadZ: rootChord * 0.36, trailZ: -rootChord * 0.64, y: 0 },
    { s: 0.26, leadZ: rootChord * 0.48, trailZ: -rootChord * 0.52 + scallop * 0.75, y: camber },
    { s: 0.48, leadZ: rootChord * 0.44, trailZ: -rootChord * 0.62, y: camber * 0.9 }, // digit V tip
    { s: 0.68, leadZ: rootChord * 0.34, trailZ: -rootChord * 0.44 + scallop, y: camber * 0.55 }, // arch
    { s: 0.85, leadZ: rootChord * 0.22, trailZ: -rootChord * 0.48, y: camber * 0.2 }, // digit IV tip
    { s: 1.0, leadZ: rootChord * 0.04, trailZ: -rootChord * 0.2, y: -camber * 0.25 }, // digit III wingtip
  ];

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i < stations.length; i += 1) {
    const st = stations[i];
    const x = side * st.s * halfSpan;
    positions.push(x, st.y, st.leadZ);
    uvs.push(st.s, 0.48);
    positions.push(x, st.y * 0.5, st.trailZ);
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

function buildTailMembraneMesh(scene: Scene, name: string, morph: ChiropteraMorphParams): Mesh {
  const L = morph.bodyLengthM;
  const tailLen = L * morph.tailMembraneRatio;
  const halfW = L * morph.bodyPlumpness * 0.48;
  const zRoot = -L * 0.38;
  const zTip = zRoot - tailLen;

  const positions = [
    -halfW, 0, zRoot,
    halfW, 0, zRoot,
    0, -0.02 * L, zTip,
  ];
  const uvs = [0.15, 0.45, 0.35, 0.45, 0.25, 0.1];
  const indices = [0, 2, 1];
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

export function createChiropteraRig(
  scene: Scene,
  species: AnimalSpeciesDefinition,
  instanceKey: string | number,
): ArticulatedAnimalRig {
  const morph: ChiropteraMorphParams =
    species.morph.family === 'chiroptera'
      ? species.morph.params
      : {
          bodyLengthM: 0.1,
          bodyPlumpness: 0.42,
          wingspanM: 0.28,
          wingChordRatio: 0.38,
          scallopDepth: 0.28,
          earHeightRatio: 1.1,
          tailMembraneRatio: 0.42,
        };

  const { coatMaterial, beakMaterial } = getOrCreateSpeciesMaterials(scene, species);
  const prefix = `raw-replay-bat-${species.id}-${instanceKey}`;

  const root = new TransformNode(`${prefix}-root`, scene);
  const bodyTiltNode = new TransformNode(`${prefix}-tilt`, scene);
  bodyTiltNode.parent = root;

  const L = morph.bodyLengthM;
  const bodyW = L * morph.bodyPlumpness;
  const bodyH = bodyW * 0.85;

  const torso = MeshBuilder.CreateSphere(
    `${prefix}-torso`,
    { diameterX: bodyW, diameterY: bodyH, diameterZ: L, segments: 5 },
    scene,
  );
  const headR = L * 0.22;
  const headZ = L * 0.46;
  const headY = bodyH * 0.18;
  const head = MeshBuilder.CreateSphere(
    `${prefix}-head`,
    { diameter: headR * 2, segments: 5 },
    scene,
  );
  head.bakeTransformIntoVertices(Matrix.Translation(0, headY, headZ));

  // Erect pointed bat ears
  const earH = headR * 1.45 * morph.earHeightRatio;
  const earParts: Mesh[] = [];
  ([-1, 1] as const).forEach(side => {
    const ear = MeshBuilder.CreateCylinder(
      `${prefix}-ear-${side}`,
      {
        height: earH,
        diameterTop: 0.001,
        diameterBottom: headR * 0.72,
        tessellation: 4,
      },
      scene,
    );
    ear.bakeTransformIntoVertices(
      Matrix.RotationZ(-side * 0.26)
        .multiply(Matrix.RotationX(0.22))
        .multiply(
          Matrix.Translation(side * headR * 0.56, headY + headR * 0.75 + earH * 0.25, headZ + headR * 0.05),
        ),
    );
    earParts.push(ear);
  });

  const bodyParts = [torso, head, ...earParts];
  bodyParts.forEach(part => remapBatBodyUvs(part, -L * 0.5, headZ + headR));
  const uropatagium = buildTailMembraneMesh(scene, `${prefix}-uropatagium`, morph);
  bodyParts.push(uropatagium);

  const fuselage =
    Mesh.MergeMeshes(bodyParts, true, true, undefined, false, false) ?? torso;
  fuselage.name = `${prefix}-fuselage`;
  fuselage.parent = bodyTiltNode;
  fuselage.material = coatMaterial;
  fuselage.isPickable = false;

  // Tiny snub snout
  const snout = MeshBuilder.CreateSphere(
    `${prefix}-snout`,
    { diameter: headR * 0.65, segments: 4 },
    scene,
  );
  snout.position.set(0, headY - headR * 0.08, headZ + headR * 0.85);
  snout.parent = bodyTiltNode;
  snout.material = beakMaterial;
  snout.isPickable = false;

  const shoulderX = bodyW * 0.32;
  const shoulderY = bodyH * 0.12;
  const shoulderZ = L * 0.06;

  const rightWingPivot = new TransformNode(`${prefix}-wing-r-pivot`, scene);
  rightWingPivot.parent = bodyTiltNode;
  rightWingPivot.position.set(shoulderX, shoulderY, shoulderZ);
  const rightWingMesh = buildBatWingMesh(scene, `${prefix}-wing-r`, morph, 1);
  rightWingMesh.parent = rightWingPivot;
  rightWingMesh.material = coatMaterial;

  const leftWingPivot = new TransformNode(`${prefix}-wing-l-pivot`, scene);
  leftWingPivot.parent = bodyTiltNode;
  leftWingPivot.position.set(-shoulderX, shoulderY, shoulderZ);
  const leftWingMesh = buildBatWingMesh(scene, `${prefix}-wing-l`, morph, -1);
  leftWingMesh.parent = leftWingPivot;
  leftWingMesh.material = coatMaterial;

  const shadowMeshes = [fuselage, rightWingMesh, leftWingMesh];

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
      // Bats hang inverted when roosting/perched (`perchFold -> 1`)
      const roostFlipX = Math.PI * 0.88 * agent.perchFold;
      bodyTiltNode.rotation.set(
        -(agent.pitch * (1 - agent.perchFold)) + roostFlipX,
        0,
        agent.bank * (1 - agent.perchFold),
      );

      // Bats sweep forward-and-down on the power stroke with high amplitude
      const s = Math.sin(agent.wingPhase);
      const c = Math.cos(agent.wingPhase);
      const flapZ = s * 0.96 * agent.flapEffort;
      const sweepY = -c * 0.24 * agent.flapEffort;
      const openT = 1 - agent.perchFold;

      // Wrapped cloak fold when roosting
      const wrapY = -1.15 * agent.perchFold;
      const wrapZ = -0.65 * agent.perchFold;

      rightWingPivot.rotation.set(0, sweepY * openT + wrapY, flapZ * openT + wrapZ);
      leftWingPivot.rotation.set(0, -sweepY * openT - wrapY, -flapZ * openT - wrapZ);
    },
    dispose() {
      root.dispose(false, false);
    },
  };
}
