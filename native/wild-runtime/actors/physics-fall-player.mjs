import {createFallRig} from './physics-fall-rig.mjs';

export function createAnimalFall(prepared, links, restWorld) {
  const rig = createFallRig(prepared, links, restWorld);
  let solver = null,
    id = null,
    actor = null;
  return {
    begin(nextSolver, nextId, frame, options = {}) {
      if (actor) throw Error('Animal fall already active');
      if (
        !nextSolver ||
        !(nextSolver.actors instanceof Map) ||
        typeof nextSolver.add !== 'function' ||
        typeof nextSolver.remove !== 'function' ||
        typeof nextId !== 'string' ||
        !nextId ||
        !options ||
        typeof options !== 'object'
      )
        throw TypeError('Invalid fall request');
      if (nextSolver.actors.has(nextId)) throw Error('Ragdoll identity already in use');
      const {pose, colliders} = rig.capture(frame);
      const created = nextSolver.add(nextId, {...options, pose, colliders});
      if (created === null) return null;
      if (!created || nextSolver.actors.get(nextId) !== created)
        throw Error('Solver did not register fall actor');
      solver = nextSolver;
      id = nextId;
      actor = created;
      return created;
    },
    sample(local, modelRoot, weight = 1) {
      if (!actor || solver.actors.get(id) !== actor) throw Error('Animal fall is not active');
      return rig.apply(local, modelRoot, actor.pose, weight);
    },
    release() {
      if (!actor) return false;
      const owned = solver.actors.get(id) === actor;
      if (owned) solver.remove(id);
      solver = null;
      id = null;
      actor = null;
      return owned;
    },
  };
}
