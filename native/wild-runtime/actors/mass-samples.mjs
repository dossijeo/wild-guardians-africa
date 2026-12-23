// Offline reference: Rapier computes collider mass properties in an identity body frame.
export function massSamples(launch, ref) {
  const R = ref?.R;
  if (
    !R?.World ||
    !R?.RigidBodyDesc ||
    !R?.ColliderDesc ||
    !Array.isArray(launch?.parts) ||
    launch.parts.length !== 14
  )
    throw new TypeError('Expected initialized Rapier and 14 launch parts');
  const world = new R.World({x: 0, y: 0, z: 0});
  try {
    return launch.parts.map((part) => {
      const body = world.createRigidBody(R.RigidBodyDesc.dynamic());
      const shape =
        part.hull != null
          ? R.ColliderDesc.convexHull(new Float32Array(part.hull))
          : R.ColliderDesc.capsule(part.halfHeight, part.radius);
      if (!shape) throw new Error('Rapier rejected convex hull');
      const collider = world.createCollider(shape.setMass(part.mass), body);
      body.recomputeMassPropertiesFromColliders();
      const center = body.localCom();
      const m = body.effectiveAngularInertia();
      return {
        mass: body.mass(),
        geometry: part.hull ? integrate(collider.vertices(), collider.indices(), part.mass) : null,
        center: [center.x, center.y, center.z],
        inertia: [m.m11, m.m12, m.m13, m.m21, m.m22, m.m23, m.m31, m.m32, m.m33],
      };
    });
  } finally {
    world.free();
  }
}

// A symmetric four-node tetrahedron rule integrates every quadratic exactly.
// Each surface triangle and the mean of the vertices form one tetrahedron.
function integrate(vertices, indices, mass) {
  const count = vertices.length / 3,
    anchor = [0, 0, 0],
    center = [0, 0, 0],
    samples = [];
  const point = (i) => Array.from(vertices.slice(3 * i, 3 * i + 3));
  for (let i = 0; i < vertices.length; i++) anchor[i % 3] += vertices[i] / count;
  const small = (5 - Math.sqrt(5)) / 20,
    large = 1 - 3 * small;
  let total = 0;
  for (let f = 0; f < indices.length; f += 3) {
    const pts = [anchor, point(indices[f]), point(indices[f + 1]), point(indices[f + 2])];
    const [a, b, c] = pts.slice(1).map((p) => p.map((x, k) => x - anchor[k]));
    const weight =
      Math.abs(
        a[0] * (b[1] * c[2] - b[2] * c[1]) +
          a[1] * (b[2] * c[0] - b[0] * c[2]) +
          a[2] * (b[0] * c[1] - b[1] * c[0]),
      ) / 24;
    for (let i = 0; i < 4; i++) {
      const xyz = anchor.map((_, k) => pts.reduce((s, p, j) => s + p[k] * (i === j ? large : small), 0));
      for (let k = 0; k < 3; k++) center[k] += weight * xyz[k];
      total += weight;
      samples.push({weight, xyz});
    }
  }
  if (!(total > 0)) throw Error('Empty collider volume');
  for (let i = 0; i < 3; i++) center[i] /= total;
  const inertia = Array(9).fill(0);
  for (const {weight, xyz} of samples) {
    const d = xyz.map((v, k) => v - center[k]),
      r2 = d.reduce((s, v) => s + v * v, 0);
    for (let i = 0; i < 3; i++)
      for (let j = 0; j < 3; j++)
        inertia[3 * i + j] += ((mass * weight) / total) * ((i === j ? r2 : 0) - d[i] * d[j]);
  }
  return {center, inertia};
}
