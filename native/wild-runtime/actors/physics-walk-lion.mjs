export function createLionWalk(asset) {
  const nodes = asset?.skeleton?.nodes,
    order = asset?.skeleton?.order;
  if (!Array.isArray(nodes) || !Array.isArray(order)) throw TypeError('Invalid lion skeleton');
  const spine = order.find((i) => nodes[i].name === 'Spine1');
  if (spine === undefined) return function apply() {};
  const ancestors = [];
  for (let i = nodes[spine].parent; i !== -1; i = nodes[i].parent) ancestors.push(i);
  return function apply(local, world) {
    if (!Array.isArray(local) || !Array.isArray(world) || !local[spine])
      throw TypeError('Invalid lion sample');
    let x = 1,
      y = 0,
      z = 0;
    for (let i = ancestors.length - 1; i >= 0; i--) {
      const m = local[ancestors[i]],
        sx = Math.hypot(m[0], m[1], m[2]),
        sy = Math.hypot(m[4], m[5], m[6]),
        sz = Math.hypot(m[8], m[9], m[10]);
      if (!sx || !sy || !sz) throw Error('Degenerate lion ancestor scale');
      const nx = (m[0] * x + m[1] * y + m[2] * z) / sx,
        ny = (m[4] * x + m[5] * y + m[6] * z) / sy,
        nz = (m[8] * x + m[9] * y + m[10] * z) / sz;
      x = nx;
      y = ny;
      z = nz;
    }
    const len = Math.hypot(x, y, z);
    if (!len || !Number.isFinite(len)) throw Error('Invalid lion axis');
    x /= len;
    y /= len;
    z /= len;
    const m = local[spine],
      c = Math.cos(Math.PI / 36),
      s = Math.sin(Math.PI / 36),
      k = 1 - c;
    for (let col = 0; col < 12; col += 4) {
      const a = m[col],
        b = m[col + 1],
        d = m[col + 2],
        dot = x * a + y * b + z * d;
      m[col] = a * c + (y * d - z * b) * s + x * dot * k;
      m[col + 1] = b * c + (z * a - x * d) * s + y * dot * k;
      m[col + 2] = d * c + (x * b - y * a) * s + z * dot * k;
    }
  };
}
