/**
 * Raw Replay — Family-Agnostic Animal 3D Renderer & Node Pool.
 *
 * Bridges the pure headless `AnimalSimulationEngine` to Babylon.js:
 * - Maps `AnimalFamilyId` -> procedural rig factory (`avian`, `chiroptera`, and future families)
 * - Pools idle rigs by `speciesId` so day/night transitions and cohort respawns
 *   reuse existing GPU vertex buffers with zero per-frame allocations
 * - Registers subtle shadow casters when a `ShadowGenerator` is present
 */

import { Scene, ShadowGenerator, TransformNode } from '@babylonjs/core';
import type {
  AnimalFamilyId,
  AnimalSpeciesDefinition,
  HabitatPerchNode,
  SimulatedAnimalAgent,
} from '../../../services/rawReplay/animals/types';
import type { FastTinSampler, WorldMapping3D } from '../scene3dHelpers';
import type { VegetationPlacement } from '../../../utils/vegetationSegmentation';
import { createAvianRig, type ArticulatedAnimalRig } from './avianRig';
import { createChiropteraRig } from './chiropteraRig';

export type AnimalRigFactory = (
  scene: Scene,
  species: AnimalSpeciesDefinition,
  instanceKey: string | number,
) => ArticulatedAnimalRig;

const familyRigFactories = new Map<AnimalFamilyId, AnimalRigFactory>([
  ['avian', createAvianRig],
  ['chiroptera', createChiropteraRig],
]);

/**
 * Register a 3D rig factory for a new animal family (e.g. `quadruped`, `critter`).
 */
export function registerAnimalFamilyRigFactory(
  family: AnimalFamilyId,
  factory: AnimalRigFactory,
): void {
  familyRigFactories.set(family, factory);
}

export function getRegisteredAnimalFamilies(): Set<AnimalFamilyId> {
  return new Set(familyRigFactories.keys());
}

export interface AnimalSceneRenderer {
  readonly root: TransformNode;
  setEnabled: (enabled: boolean) => void;
  syncAgents: (agents: ReadonlyArray<SimulatedAnimalAgent>, unitsPerMeter: number) => void;
  dispose: () => void;
}

export function createAnimalSceneRenderer(
  scene: Scene,
  shadowGenerator?: ShadowGenerator | null,
): AnimalSceneRenderer {
  const root = new TransformNode('raw-replay-wildlife-root', scene);
  const activeRigs = new Map<number, ArticulatedAnimalRig>(); // agentId -> rig
  const idlePool = new Map<string, ArticulatedAnimalRig[]>(); // speciesId -> idle rigs
  let rigCounter = 1;
  let enabled = true;

  const acquireRig = (species: AnimalSpeciesDefinition): ArticulatedAnimalRig | null => {
    const bucket = idlePool.get(species.id);
    if (bucket && bucket.length > 0) {
      const reused = bucket.pop()!;
      reused.setEnabled(true);
      return reused;
    }
    const factory = familyRigFactories.get(species.family);
    if (!factory) return null;
    const created = factory(scene, species, rigCounter++);
    created.root.parent = root;
    if (shadowGenerator) {
      created.shadowMeshes.forEach(mesh => {
        shadowGenerator.addShadowCaster(mesh, false);
      });
    }
    return created;
  };

  const recycleRig = (rig: ArticulatedAnimalRig): void => {
    rig.setEnabled(false);
    const bucket = idlePool.get(rig.speciesId) ?? [];
    // Cap idle pool per species so memory stays tiny
    if (bucket.length < 10) {
      bucket.push(rig);
      idlePool.set(rig.speciesId, bucket);
    } else {
      if (shadowGenerator) {
        rig.shadowMeshes.forEach(mesh => shadowGenerator.removeShadowCaster(mesh, false));
      }
      rig.dispose();
    }
  };

  const seenAgentIds = new Set<number>();

  return {
    root,
    setEnabled(nextEnabled: boolean) {
      enabled = nextEnabled;
      root.setEnabled(nextEnabled);
    },
    syncAgents(agents: ReadonlyArray<SimulatedAnimalAgent>, unitsPerMeter: number) {
      if (!enabled) return;
      seenAgentIds.clear();

      for (let i = 0; i < agents.length; i += 1) {
        const agent = agents[i];
        seenAgentIds.add(agent.id);
        let rig = activeRigs.get(agent.id);
        if (rig && rig.speciesId !== agent.species.id) {
          recycleRig(rig);
          activeRigs.delete(agent.id);
          rig = undefined;
        }
        if (!rig) {
          rig = acquireRig(agent.species) ?? undefined;
          if (rig) activeRigs.set(agent.id, rig);
        }
        rig?.applyPose(agent, unitsPerMeter);
      }

      activeRigs.forEach((rig, agentId) => {
        if (!seenAgentIds.has(agentId)) {
          recycleRig(rig);
          activeRigs.delete(agentId);
        }
      });
    },
    dispose() {
      activeRigs.forEach(rig => {
        if (shadowGenerator) {
          rig.shadowMeshes.forEach(mesh => shadowGenerator.removeShadowCaster(mesh, false));
        }
        rig.dispose();
      });
      activeRigs.clear();
      idlePool.forEach(bucket => {
        bucket.forEach(rig => {
          if (shadowGenerator) {
            rig.shadowMeshes.forEach(mesh => shadowGenerator.removeShadowCaster(mesh, false));
          }
          rig.dispose();
        });
      });
      idlePool.clear();
      root.dispose(false, false);
    },
  };
}

/**
 * Extracts world-space habitat perches from sampled vegetation trees and optional GNSS base tower.
 */
export function buildHabitatPerchesFromScene(
  mapping: WorldMapping3D,
  sampler: FastTinSampler | null,
  trees: ReadonlyArray<VegetationPlacement>,
  towerTopWorld?: { x: number; y: number; z: number } | null,
): HabitatPerchNode[] {
  const perches: HabitatPerchNode[] = [];
  // Cap sampled tree perches so lookup stays compact
  const stride = Math.max(1, Math.ceil(trees.length / 90));
  for (let i = 0; i < trees.length; i += stride) {
    const tree = trees[i];
    const groundZ = sampler
      ? sampler.resolveElevation(undefined, tree.easting, tree.northing, 0)
      : mapping.originZ;
    const baseWorld = mapping.toWorld(tree.easting, tree.northing, groundZ);
    // Canopy crown sits ~78% up the unit-scaled procedural tree
    const crownHeight = tree.scale * 0.78;
    perches.push({
      id: `tree-${i}`,
      kind: 'tree-canopy',
      x: baseWorld.x,
      y: baseWorld.y + crownHeight,
      z: baseWorld.z,
      spreadRadius: Math.max(0.4, tree.scale * 0.24),
    });
  }

  if (towerTopWorld) {
    perches.push({
      id: 'tower-apex',
      kind: 'tower',
      x: towerTopWorld.x,
      y: towerTopWorld.y,
      z: towerTopWorld.z,
      spreadRadius: 0.35,
    });
  }

  return perches;
}
