// Parent transform matching worker-beast-physics.sampleBaseRig.
export function createAnimalRoot() {
  const root = new Float64Array(16),
    inverse = new Float64Array(16);
  function update(animal, surface) {
    if (!animal || typeof surface !== 'function' || !Number.isFinite(animal.x) || !Number.isFinite(animal.z))
      throw TypeError('Invalid animal root');
    let angle = animal.heading ?? 0;
    if (animal.downHeading !== undefined && (animal.fallRemaining > 0 || animal.recovery))
      angle = animal.downHeading;
    else if (animal.path?.length) {
      const next = animal.path[0];
      if (!next || !Number.isFinite(next.x) || !Number.isFinite(next.z))
        throw TypeError('Invalid animal path');
      angle = Math.atan2(next.x - animal.x, next.z - animal.z);
    }
    if (!Number.isFinite(angle)) throw TypeError('Invalid animal heading');
    const y = surface(animal.x, animal.z);
    if (!Number.isFinite(y)) throw TypeError('Invalid surface height');
    const c = Math.cos(angle),
      s = Math.sin(angle),
      x = animal.x,
      z = animal.z;
    root.fill(0);
    root[0] = c;
    root[2] = -s;
    root[5] = 1;
    root[8] = s;
    root[10] = c;
    root[12] = x;
    root[13] = y;
    root[14] = z;
    root[15] = 1;
    inverse.fill(0);
    inverse[0] = c;
    inverse[2] = s;
    inverse[5] = 1;
    inverse[8] = -s;
    inverse[10] = c;
    inverse[12] = -c * x + s * z;
    inverse[13] = -y;
    inverse[14] = -s * x - c * z;
    inverse[15] = 1;
    return root;
  }
  return {root, inverse, update};
}
