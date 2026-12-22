// Presentation-only projection. The caller owns resource loading and retries.
export function createPhysicsProjection() {
  const rigs = new Map();
  return {
    register(species, rig) {
      if (
        typeof species !== 'string' ||
        !species ||
        !rig ||
        !Array.isArray(rig.names) ||
        !rig.names.length ||
        typeof rig.write !== 'function'
      )
        throw TypeError('Invalid physical rig');
      rigs.set(species, rig);
    },
    release(species) {
      return rigs.delete(species);
    },
    project(reply, state, acquire) {
      const animals = new Map();
      for (const animal of state.raid?.animals ?? []) {
        if (animals.has(animal.id)) throw Error('Duplicate animal identity');
        animals.set(animal.id, animal);
      }
      const poses = reply.physicsPoses ?? (reply.physicsPose ? [reply.physicsPose] : []);
      if (!Array.isArray(poses)) throw TypeError('Invalid physics poses');
      const rows = [],
        pending = [],
        seen = new Set();
      for (const pose of poses) {
        if (!pose?.active) continue;
        if (typeof pose.actorId !== 'string' || !pose.actorId || seen.has(pose.actorId))
          throw Error('Invalid or duplicate physics identity');
        seen.add(pose.actorId);
        const animal = animals.get(pose.actorId);
        if (!animal || animal.status === 'gone') continue;
        const rig = rigs.get(animal.species);
        if (!rig) {
          pending.push({actorId: pose.actorId, species: animal.species});
          continue;
        }
        // rig.write validates root and the complete skeleton before returning.
        // Protocol rows own their arrays. An in-process viewer may instead lend a
        // different palette per actor, valid through the current frame.
        const length = rig.names.length * 16;
        const matrix = acquire ? acquire(pose.actorId, length) : new Float32Array(length);
        rig.write(pose, matrix);
        rows.push([pose.actorId, ...pose.root.slice(0, 3), acquire ? matrix : Array.from(matrix)]);
      }
      return {rows, pending};
    },
  };
}
