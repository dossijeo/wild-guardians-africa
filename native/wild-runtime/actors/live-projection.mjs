import workers from 'game/public/content/worker-actions.json';
import {ANIMAL_ACTIONS} from 'game/src/simulation/animal-actions-data.js';
import {WORKER_RECOVERY, RECOVERY_EXIT_SECONDS} from 'game/src/simulation/worker-recovery.js';
import {PROFILES} from 'game/src/simulation/workforce.js';
import {createActorProjection, createPhysicsProjection, openPhysicalRig} from './index.mjs';

export function createLiveProjection({readPreview, decoder}) {
  if (typeof readPreview !== 'function' || !decoder) throw TypeError('Missing physical rig loader');
  const actors = createActorProjection({
    workers,
    animals: ANIMAL_ACTIONS.animals,
    recoveries: WORKER_RECOVERY,
    speeds: Object.fromEntries(PROFILES.map((p) => [p.id, p.speed])),
    exitSeconds: RECOVERY_EXIT_SECONDS,
  });
  const physics = createPhysicsProjection(),
    cache = new Map(),
    known = new Set(Object.keys(ANIMAL_ACTIONS.animals));
  function ensure(species) {
    if (!known.has(species)) throw Error('Unknown animal species: ' + species);
    if (!cache.has(species)) {
      const request = Promise.resolve()
        .then(() => readPreview(species))
        .then((bytes) => openPhysicalRig(bytes, decoder))
        .then((rig) => {
          physics.register(species, rig);
          return rig;
        });
      cache.set(species, request);
      request.catch(() => {
        if (cache.get(species) === request) cache.delete(species);
      });
    }
    return cache.get(species);
  }
  return {
    actors,
    async confirmedPalettes(reply, state) {
      const poses = reply.physicsPoses ?? (reply.physicsPose ? [reply.physicsPose] : []);
      if (!Array.isArray(poses)) throw TypeError('Invalid physics poses');
      if (!poses.some((pose) => pose?.active)) return [];
      // Only a missing species needs a loader. Leave the hot path to project().
      const result = physics.project(reply, state);
      if (!result.pending.length) return result.rows;
      const needed = new Set(result.pending.map(({species}) => species));
      await Promise.all([...needed].map(ensure));
      const ready = physics.project(reply, state);
      if (ready.pending.length) throw Error('Physical rig unavailable after load');
      return ready.rows;
    },
  };
}
