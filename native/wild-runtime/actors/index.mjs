// Pure projection of confirmed state. Resource requests never reach the clock.
import {createPoseResolver} from './actor-poses.mjs';
import {createAnimalRig} from './actor-rig.mjs';
import {readAnimalRigData} from './actor-glb.mjs';
export {openActorModel} from './actor-model.mjs';
export {samplePalette} from './actor-sampler.mjs';
export {skinPoint} from './actor-skin.mjs';
export {createPoseResolver};

const workerNames = new Map(
  Object.entries({
    Idle: 'idle',
    Walk_Skip: 'walk',
    Run: 'run',
    Plant: 'plant',
    Water: 'water',
    Harvest: 'harvest',
    Carry_Crate: 'carry',
    Alert: 'alert',
    Fall: 'fall',
    Worker_GetUp: 'getup',
  }),
);

// Same rows as the live protocol. No model or skeleton needs to be resident.
export function createActorProjection(config) {
  const resolve = createPoseResolver(config);
  return function project({tasks, workers, raid, elapsed}) {
    const byId = new Map(tasks.map((t) => [t.id, t]));
    const rows = [];
    for (const w of workers) {
      if (w.status === 'home' || w.status === 'gone') continue;
      const pose = resolve.worker(w, byId.get(w.taskId), elapsed);
      const yaw =
        w.downHeading != null && (w.fallRemaining > 0 || w.recovery) ? w.downHeading : w.heading || 0;
      rows.push([
        w.id,
        w.profile,
        workerNames.get(pose.name) ?? pose.name,
        w.x,
        w.z,
        yaw,
        pose.time,
        pose.recoveryExit,
      ]);
    }
    for (const a of raid?.animals ?? []) {
      if (a.status === 'gone') continue;
      const pose = resolve.animal(a, elapsed);
      const clip = pose.name === 'Walking' ? 'walk' : pose.name === 'Running' ? 'run' : pose.name;
      rows.push([a.id, a.species, clip, a.x, a.z, a.heading || 0, pose.time]);
    }
    return rows;
  };
}

// A visual owner may retain one compact rig per resident species. Each call
// writes to the caller's own pose buffer, even for two animals of one species.
export async function openPhysicalRig(previewBytes, decoder) {
  const data = await readAnimalRigData(previewBytes, decoder);
  return createAnimalRig(data);
}

export {createPhysicsProjection} from './actor-physics.mjs';
export {openRepair} from './actor-repair.mjs';
export {openGuardianFace} from './actor-face.mjs';
export {createGuardianPlayer} from './guardian-player.mjs';
export {guardianHand} from './actor-point.mjs';

export {createActorView} from './actor-view.mjs';
export {readHoe} from './actor-hoe.mjs';
export {sampleFaceVertex} from './actor-surface.mjs';
export {createActorResidency} from './actor-residency.mjs';
