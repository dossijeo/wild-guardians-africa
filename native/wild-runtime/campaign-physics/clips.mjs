// Resolve clip labels and times only. Bone sampling belongs to C++.
import workers from 'game/public/content/worker-actions.json';
import {ANIMAL_ACTIONS} from 'game/src/simulation/animal-actions-data.js';
import {WORKER_RECOVERY, RECOVERY_EXIT_SECONDS} from 'game/src/simulation/worker-recovery.js';
import {PROFILES} from 'game/src/simulation/workforce.js';
import {createPoseResolver} from '../actors/actor-poses.mjs';

const resolver = createPoseResolver({
  workers,
  animals: ANIMAL_ACTIONS.animals,
  recoveries: WORKER_RECOVERY,
  speeds: Object.fromEntries(PROFILES.map(p => [p.id, p.speed])),
  exitSeconds: RECOVERY_EXIT_SECONDS,
});
export const workerPose = resolver.worker;
export const animalPose = resolver.animal;
