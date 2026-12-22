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
    project(reply, state) {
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
        // Never reuse this buffer: each row remains valid after later actors.
        const matrix = new Float32Array(rig.names.length * 16);
        rig.write(pose, matrix);
        rows.push([pose.actorId, ...pose.root.slice(0, 3), Array.from(matrix)]);
      }
      return {rows, pending};
    },
  };
}
