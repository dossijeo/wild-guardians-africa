function active(s) {
  return s.active?.() !== false;
}
function overlap(a, b) {
  return (
    a.max.x >= b.min.x &&
    a.min.x <= b.max.x &&
    a.max.y >= b.min.y &&
    a.min.y <= b.max.y &&
    a.max.z >= b.min.z &&
    a.min.z <= b.max.z
  );
}
function crosses(b, s, x, z) {
  if (s.max.y < b.min.y || s.min.y > b.max.y) return false;
  const lx = s.min.x - b.max.x,
    hx = s.max.x - b.min.x,
    lz = s.min.z - b.max.z,
    hz = s.max.z - b.min.z;
  if (lx <= 0 && hx >= 0 && lz <= 0 && hz >= 0) return false;
  let enter = 0,
    exit = 1;
  for (const [lo, hi, d] of [
    [lx, hx, x],
    [lz, hz, z],
  ]) {
    if (Math.abs(d) < 1e-10) {
      if (lo > 0 || hi < 0) return false;
      continue;
    }
    enter = Math.max(enter, Math.min(lo / d, hi / d));
    exit = Math.min(exit, Math.max(lo / d, hi / d));
    if (enter > exit) return false;
  }
  return enter <= exit && exit >= 0 && enter <= 1;
}
export function clearContactOffset(bounds, solids, out, padding = 0.015, barriers = []) {
  const candidates = solids.filter((s) => active(s) && s.max.y >= bounds.min.y && s.min.y <= bounds.max.y),
    xs = [0],
    zs = [0];
  for (const s of candidates) {
    xs.push(s.min.x - bounds.max.x - padding, s.max.x - bounds.min.x + padding);
    zs.push(s.min.z - bounds.max.z - padding, s.max.z - bounds.min.z + padding);
  }
  let best = Infinity,
    bx = 0,
    bz = 0;
  for (const x of xs)
    for (const z of zs) {
      const score = x * x + z * z;
      if (score >= best) continue;
      if (
        candidates.some(
          (s) =>
            bounds.max.x + x >= s.min.x &&
            bounds.min.x + x <= s.max.x &&
            bounds.max.z + z >= s.min.z &&
            bounds.min.z + z <= s.max.z,
        )
      )
        continue;
      if (barriers.some((s) => active(s) && crosses(bounds, s, x, z))) continue;
      best = score;
      bx = x;
      bz = z;
    }
  if (!Number.isFinite(best)) return null;
  out.x = bx;
  out.y = 0;
  out.z = bz;
  return out;
}
export function createContactResolver(reference) {
  if (!reference || ![reference.x, reference.y, reference.z].every(Number.isFinite))
    throw TypeError('Invalid reference');
  const r = {...reference},
    peerOffset = {x: 0, z: 0};
  return {
    resolve(bounds, solids, peers = null) {
      if (!Array.isArray(solids) || (peers !== null && !Array.isArray(peers)))
        throw TypeError('Invalid contact boxes');
      const b = {
        min: {x: bounds.min.x - 0.015, y: bounds.min.y - 0.015, z: bounds.min.z - 0.015},
        max: {x: bounds.max.x + 0.015, y: bounds.max.y + 0.015, z: bounds.max.z + 0.015},
      };
      const move = (x, z) => {
        b.min.x += x;
        b.max.x += x;
        b.min.z += z;
        b.max.z += z;
      };
      let x = 0,
        z = 0;
      if (peers !== null) {
        x = peerOffset.x;
        z = peerOffset.z;
        move(x, z);
      }
      const all = [...(peers ?? []), ...solids];
      for (let pass = 0; pass < 4; pass++)
        for (const s of all) {
          if (!active(s) || !overlap(b, s)) continue;
          const dx = r.x < (s.min.x + s.max.x) / 2 ? s.min.x - b.max.x - 1e-5 : s.max.x - b.min.x + 1e-5;
          const dz = r.z < (s.min.z + s.max.z) / 2 ? s.min.z - b.max.z - 1e-5 : s.max.z - b.min.z + 1e-5;
          const ox = r.x <= s.min.x || r.x >= s.max.x,
            oz = r.z <= s.min.z || r.z >= s.max.z;
          const sx = (ox && !oz) || (ox === oz && Math.abs(dx) <= Math.abs(dz)) ? dx : 0,
            sz = (oz && !ox) || (ox === oz && Math.abs(dz) < Math.abs(dx)) ? dz : 0;
          move(sx, sz);
          x += sx;
          z += sz;
        }
      let unresolved = all.filter((s) => active(s) && overlap(b, s)).length;
      if (unresolved && peers?.length) {
        move(-x, -z);
        const result = clearContactOffset(b, all, {x: 0, y: 0, z: 0}, 0.015, solids);
        if (result) {
          x = result.x;
          z = result.z;
          unresolved = 0;
        }
      }
      if (peers !== null) {
        peerOffset.x = x;
        peerOffset.z = z;
      }
      return {shift: {x, y: 0, z}, unresolved};
    },
  };
}
