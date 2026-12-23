// Offline Rapier reference: initialize each body, apply launch impulse without stepping.
export function impulseSamples(launch, ref) {
  const R = ref?.R;
  if (
    !R?.World ||
    !R?.RigidBodyDesc ||
    !R?.ColliderDesc ||
    !Array.isArray(launch?.parts) ||
    launch.parts.length !== 14
  )
    throw new TypeError('Expected initialized Rapier and 14 launch parts');
  const vec = (v) => ({x: v[0], y: v[1], z: v[2]});
  const array = (v) => [v.x, v.y, v.z];
  const world = new R.World({x: 0, y: 0, z: 0});
  try {
    return launch.parts.map((part, index) => {
      const [x, y, z] = part.center;
      const [qx, qy, qz, qw] = part.orientation;
      const descriptor = R.RigidBodyDesc.dynamic()
        .setTranslation(x, y, z)
        .setRotation({x: qx, y: qy, z: qz, w: qw});
      const body = world.createRigidBody(descriptor);
      const shape =
        part.hull != null
          ? R.ColliderDesc.convexHull(new Float32Array(part.hull))
          : R.ColliderDesc.capsule(part.halfHeight, part.radius);
      if (!shape) throw new Error('Rapier rejected convex hull');
      world.createCollider(shape.setMass(part.mass), body);
      body.recomputeMassPropertiesFromColliders();
      body.setLinvel(vec(launch.velocity), true);
      if (index === 0) body.applyTorqueImpulse(vec(launch.torque), true);
      return {
        worldCenter: array(body.worldCom()),
        linear: array(body.linvel()),
        angular: array(body.angvel()),
      };
    });
  } finally {
    world.free();
  }
}

// Solve the world-space angular impulse using the independently integrated solid.
// Partial pivoting avoids using the engine's inverse inertia implementation.
export function geometricImpulses(launch) {
  return launch.parts.map((part, i) => {
    const {center, inertia} = launch.masses[i].geometry ?? launch.masses[i];
    const [x, y, z, w] = part.orientation;
    const rotation = [
      [1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
      [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
      [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)],
    ];
    const dot = (a, b) => a.reduce((s, v, k) => s + v * b[k], 0);
    const worldCenter = rotation.map((row, j) => part.center[j] + dot(row, center));
    const a = rotation.map((row, j) => {
      const left = [0, 1, 2].map((k) => dot(row, [inertia[k], inertia[3 + k], inertia[6 + k]]));
      return [...rotation.map((col) => dot(left, col)), i === 0 ? launch.torque[j] : 0];
    });
    for (let k = 0; k < 3; k++) {
      let pivot = k;
      for (let j = k + 1; j < 3; j++) if (Math.abs(a[j][k]) > Math.abs(a[pivot][k])) pivot = j;
      [a[k], a[pivot]] = [a[pivot], a[k]];
      const p = a[k][k];
      if (!Number.isFinite(p) || p === 0) throw Error('Singular reference inertia');
      for (let c = k; c < 4; c++) a[k][c] /= p;
      for (let j = 0; j < 3; j++)
        if (j !== k) {
          const m = a[j][k];
          for (let c = k; c < 4; c++) a[j][c] -= m * a[k][c];
        }
    }
    return {worldCenter, angular: a.map((row) => row[3])};
  });
}
