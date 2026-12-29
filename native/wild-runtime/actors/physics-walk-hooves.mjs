import {createPhysicsPlayer} from './physics-player.mjs';
import {createPhysicsPalette} from './physics-palette.mjs';
import {samplePhysicsPoint} from './physics-points.mjs';

export const hoofTriangles = [
  ['LeftFoot', [15863, 9505, 1863]],
  ['RightFoot', [10770, 12498, 9770]],
];

// Visual-only corrector. Caller supplies a fresh pose and recomputes world after apply.
export function prepareHoofData(asset) {
  const nodes = asset?.skeleton?.nodes,
    meshes = asset?.meshes;
  if (!Array.isArray(nodes) || !Array.isArray(meshes)) throw TypeError('Invalid hoof asset');
  const matches = meshes.filter((m) => nodes[m.node]?.name === 'Mesh_0' && m.positions?.length === 16800 * 3);
  if (matches.length !== 1) throw Error('Missing unique 16800-vertex Mesh_0');
  const mesh = matches[0],
    player = createPhysicsPlayer(asset),
    palette = createPhysicsPalette(asset),
    world = player.sample(null, 0),
    palettes = palette.update(world),
    points = new Float64Array(9);
  const feet = [];
  for (const [name, ids] of hoofTriangles) {
    const found = [];
    for (let i = 0; i < nodes.length; i++) if (nodes[i].name === name) found.push(i);
    if (found.length !== 1) throw Error('Missing unique ' + name);
    const id = found[0],
      m = world[id];
    for (let i = 0; i < 3; i++) samplePhysicsPoint(mesh, palettes[mesh.skin], ids[i], points, i * 3);
    const bx = points[3] - points[0],
      by = points[4] - points[1],
      bz = points[5] - points[2],
      cx = points[6] - points[0],
      cy = points[7] - points[1],
      cz = points[8] - points[2];
    let nx = by * cz - bz * cy,
      ny = bz * cx - bx * cz,
      nz = bx * cy - by * cx;
    const nl = Math.hypot(nx, ny, nz);
    if (!nl) throw Error('Degenerate hoof triangle');
    nx /= nl;
    ny /= nl;
    nz /= nl;
    const a = m[0],
      b = m[4],
      c = m[8],
      d = m[1],
      e = m[5],
      f = m[9],
      g = m[2],
      h = m[6],
      i = m[10],
      det = a * (e * i - f * h) - b * (d * i - f * g) + c * (d * h - e * g);
    if (!Number.isFinite(det) || Math.abs(det) < 1e-12) throw Error('Singular hoof matrix');
    const x = points[0] - m[12],
      y = points[1] - m[13],
      z = points[2] - m[14];
    const anchor = new Float64Array([
      ((e * i - f * h) * x + (c * h - b * i) * y + (b * f - c * e) * z) / det,
      ((f * g - d * i) * x + (a * i - c * g) * y + (c * d - a * f) * z) / det,
      ((d * h - e * g) * x + (b * g - a * h) * y + (a * e - b * d) * z) / det,
    ]);
    const s0 = Math.hypot(a, d, g),
      s1 = Math.hypot(b, e, h),
      s2 = Math.hypot(c, f, i);
    if (!s0 || !s1 || !s2) throw Error('Invalid hoof scale');
    const normal = new Float64Array([
      (a * nx + d * ny + g * nz) / s0,
      (b * nx + e * ny + h * nz) / s1,
      (c * nx + f * ny + i * nz) / s2,
    ]);
    feet.push({id, parent: nodes[id].parent, anchor, normal, height: 0});
  }
  return feet;
}

export function createHoofWalk(asset) {
  const feet = prepareHoofData(asset);
  function apply(local, currentWorld) {
    let lowest = Infinity;
    for (const foot of feet) {
      const m = currentWorld[foot.id],
        a = foot.anchor;
      foot.height = m[1] * a[0] + m[5] * a[1] + m[9] * a[2] + m[13];
      lowest = Math.min(lowest, foot.height);
    }
    for (const foot of feet) {
      const m = currentWorld[foot.id],
        parent = currentWorld[foot.parent],
        n = foot.normal;
      const s0 = Math.hypot(m[0], m[1], m[2]),
        s1 = Math.hypot(m[4], m[5], m[6]),
        s2 = Math.hypot(m[8], m[9], m[10]);
      if (!s0 || !s1 || !s2) throw RangeError('Degenerate hoof pose');
      let nx = (m[0] / s0) * n[0] + (m[4] / s1) * n[1] + (m[8] / s2) * n[2],
        ny = (m[1] / s0) * n[0] + (m[5] / s1) * n[1] + (m[9] / s2) * n[2],
        nz = (m[2] / s0) * n[0] + (m[6] / s1) * n[1] + (m[10] / s2) * n[2];
      const nl = Math.hypot(nx, ny, nz);
      nx /= nl;
      ny /= nl;
      nz /= nl;
      const t = Math.max(0, Math.min(1, (foot.height - lowest - 0.035) / (0.14 - 0.035))),
        weight = 1 - t * t * (3 - 2 * t);
      let ax = nz,
        ay = 0,
        az = -nx,
        al = Math.hypot(ax, az),
        dot = -ny;
      const arc = Math.atan2(al, dot);
      if (al < 1e-12) {
        if (dot >= 0 || weight === 0) continue;
        ax = 0;
        ay = nz;
        az = -ny;
        al = Math.hypot(ay, az);
      }
      ax /= al;
      ay /= al;
      az /= al;
      const angle = arc * weight,
        co = Math.cos(angle),
        si = Math.sin(angle);
      const p0 = Math.hypot(parent[0], parent[1], parent[2]),
        p1 = Math.hypot(parent[4], parent[5], parent[6]),
        p2 = Math.hypot(parent[8], parent[9], parent[10]);
      if (!p0 || !p1 || !p2) throw RangeError('Degenerate hoof parent');
      const ux = (parent[0] * ax + parent[1] * ay + parent[2] * az) / p0,
        uy = (parent[4] * ax + parent[5] * ay + parent[6] * az) / p1,
        uz = (parent[8] * ax + parent[9] * ay + parent[10] * az) / p2;
      const dst = local[foot.id];
      for (let col = 0; col < 3; col++) {
        const o = col * 4,
          x = dst[o],
          y = dst[o + 1],
          z = dst[o + 2],
          q = (ux * x + uy * y + uz * z) * (1 - co);
        dst[o] = x * co + (uy * z - uz * y) * si + ux * q;
        dst[o + 1] = y * co + (uz * x - ux * z) * si + uy * q;
        dst[o + 2] = z * co + (ux * y - uy * x) * si + uz * q;
      }
    }
  }
  return apply;
}
