// Exact order statistic and conservative block search used by collider fitting.
function quantile(values, fraction) {
  if (!values.length) throw Error('Empty collider sample');
  const target = Math.floor((values.length - 1) * fraction);
  if (target < 0 || target >= values.length || !Number.isFinite(target)) throw Error('Invalid quantile');
  let lo = 0,
    hi = values.length - 1;
  while (lo < hi) {
    const a = values[lo],
      b = values[(lo + hi) >>> 1],
      c = values[hi],
      pivot = Math.max(Math.min(a, b), Math.min(Math.max(a, b), c));
    let lower = lo,
      index = lo,
      upper = hi;
    while (index <= upper) {
      if (values[index] < pivot) {
        const v = values[lower];
        values[lower++] = values[index];
        values[index++] = v;
      } else if (values[index] > pivot) {
        const v = values[upper];
        values[upper--] = values[index];
        values[index] = v;
      } else index++;
    }
    if (target < lower) hi = lower - 1;
    else if (target > upper) lo = upper + 1;
    else return values[target];
  }
  return values[target];
}
export function fitColliderGroup(group, selected) {
  if (
    !group ||
    !Number.isSafeInteger(group.count) ||
    group.count < 0 ||
    !(group.xyz instanceof Float64Array) ||
    !(group.mesh instanceof Uint32Array) ||
    !(group.index instanceof Uint32Array) ||
    group.xyz.length < group.count * 3 ||
    group.mesh.length < group.count ||
    group.index.length < group.count ||
    (selected !== null && !Array.isArray(selected))
  )
    throw TypeError('Invalid collider group');
  const n = group.count;
  if (n < 8) return null;
  // Reuse a single work buffer for the four order statistics.
  const values = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    if (selected !== null && !(selected[group.mesh[i]] instanceof Set))
      throw RangeError('Missing selected mesh set');
  }
  function coordinate(axis) {
    for (let i = 0; i < n; i++) {
      const value = group.xyz[3 * i + axis];
      if (!Number.isFinite(value)) throw RangeError('Nonfinite collider point');
      values[i] = value;
    }
    return values;
  }
  const x = quantile(coordinate(0), 0.5),
    z = quantile(coordinate(2), 0.5),
    lo = quantile(coordinate(1), 0.02),
    hi = quantile(values, 0.98);
  const radii = values;
  for (let i = 0; i < n; i++) radii[i] = Math.hypot(group.xyz[i * 3] - x, group.xyz[i * 3 + 2] - z);
  const radius = Math.max(0.05, quantile(radii, 0.96) + 0.025),
    hull = [];
  const blocks = [];
  if (n >= 128)
    for (let start = 0; start < n; start += 32) {
      const end = Math.min(n, start + 32);
      let minX = Infinity,
        minY = Infinity,
        minZ = Infinity,
        maxX = -Infinity,
        maxY = -Infinity,
        maxZ = -Infinity;
      for (let i = start; i < end; i++) {
        const o = i * 3;
        minX = Math.min(minX, group.xyz[o]);
        minY = Math.min(minY, group.xyz[o + 1]);
        minZ = Math.min(minZ, group.xyz[o + 2]);
        maxX = Math.max(maxX, group.xyz[o]);
        maxY = Math.max(maxY, group.xyz[o + 1]);
        maxZ = Math.max(maxZ, group.xyz[o + 2]);
      }
      blocks.push({start, end, minX, minY, minZ, maxX, maxY, maxZ});
    }
  for (let k = 0; k < 96; k++) {
    const dy = 1 - (2 * (k + 0.5)) / 96,
      r = Math.sqrt(1 - dy * dy),
      theta = k * 2.399963229728653,
      dx = Math.cos(theta) * r,
      dz = Math.sin(theta) * r;
    let best = -Infinity,
      winner = 0;
    if (n < 128) {
      for (let i = 0; i < n; i++) {
        const o = i * 3,
          dot = group.xyz[o] * dx + group.xyz[o + 1] * dy + group.xyz[o + 2] * dz;
        if (dot > best) {
          best = dot;
          winner = i;
        }
      }
    } else
      for (const b of blocks) {
        const bound =
          (dx >= 0 ? b.maxX : b.minX) * dx +
          (dy >= 0 ? b.maxY : b.minY) * dy +
          (dz >= 0 ? b.maxZ : b.minZ) * dz;
        if (bound <= best) continue;
        for (let i = b.start; i < b.end; i++) {
          const o = i * 3,
            dot = group.xyz[o] * dx + group.xyz[o + 1] * dy + group.xyz[o + 2] * dz;
          if (dot > best) {
            best = dot;
            winner = i;
          }
        }
      }
    const o = winner * 3;
    hull.push(group.xyz[o], group.xyz[o + 1], group.xyz[o + 2]);
    if (selected !== null) selected[group.mesh[winner]].add(group.index[winner]);
  }
  return {
    hull,
    radius,
    halfHeight: Math.max(0.005, (hi - lo) / 2 - radius),
    offset: {x, y: (lo + hi) / 2, z},
    samples: n,
  };
}
