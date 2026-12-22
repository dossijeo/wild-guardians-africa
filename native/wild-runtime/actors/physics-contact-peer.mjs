// Cached shape data is keyed weakly: it must not keep retired colliders alive.
export function createPeerBounds() {
  const shapes = new WeakMap();
  return function peerBounds(solver, actor, out) {
    if (!solver?.R?.ShapeType || !Array.isArray(actor?.parts) || !out?.min || !out?.max)
      throw new TypeError('Invalid physical peer');
    const min = out.min,
      max = out.max;
    min.x = min.y = min.z = Infinity;
    max.x = max.y = max.z = -Infinity;
    for (let p = 0; p < actor.parts.length; p++) {
      const collider = actor.parts[p].body.collider(0),
        pos = collider.translation(),
        rot = collider.rotation();
      let shape = shapes.get(collider);
      if (!shape) {
        shape =
          collider.shapeType() === solver.R.ShapeType.ConvexPolyhedron
            ? {vertices: collider.vertices()}
            : {half: collider.halfHeight() ?? 0, radius: collider.radius() ?? 0};
        shapes.set(collider, shape);
      }
      let lx = Infinity,
        ly = Infinity,
        lz = Infinity,
        hx = -Infinity,
        hy = -Infinity,
        hz = -Infinity;
      const verts = shape.vertices,
        n = verts ? verts.length / 3 : 2;
      for (let i = 0; i < n; i++) {
        const x = verts ? verts[i * 3] : 0,
          y = verts ? verts[i * 3 + 1] : i === 0 ? -shape.half : shape.half,
          z = verts ? verts[i * 3 + 2] : 0;
        const tx = 2 * (rot.y * z - rot.z * y),
          ty = 2 * (rot.z * x - rot.x * z),
          tz = 2 * (rot.x * y - rot.y * x);
        const X = x + rot.w * tx + rot.y * tz - rot.z * ty + pos.x;
        const Y = y + rot.w * ty + rot.z * tx - rot.x * tz + pos.y;
        const Z = z + rot.w * tz + rot.x * ty - rot.y * tx + pos.z;
        lx = Math.min(lx, X);
        ly = Math.min(ly, Y);
        lz = Math.min(lz, Z);
        hx = Math.max(hx, X);
        hy = Math.max(hy, Y);
        hz = Math.max(hz, Z);
      }
      const r = verts ? 0 : shape.radius;
      min.x = Math.min(min.x, lx - r);
      min.y = Math.min(min.y, ly - r);
      min.z = Math.min(min.z, lz - r);
      max.x = Math.max(max.x, hx + r);
      max.y = Math.max(max.y, hy + r);
      max.z = Math.max(max.z, hz + r);
    }
    min.x -= 0.08;
    min.y -= 0.08;
    min.z -= 0.08;
    max.x += 0.08;
    max.y += 0.08;
    max.z += 0.08;
    return out;
  };
}

// Physical entries have priority over baked entries; absent self means no peers.
export function priorityPeers(entries, bakedEntries, id) {
  const result = [];
  for (const group of [entries, bakedEntries]) {
    if (group == null) continue;
    for (const entry of group.values()) {
      if (entry.animal.id === id) return result;
      result.push(entry);
    }
  }
  return [];
}
