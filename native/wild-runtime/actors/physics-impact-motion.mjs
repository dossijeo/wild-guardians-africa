import {compose} from './actor-rig.mjs';
// Bone quaternions are instance-owned. Positive scales, affine transforms, no shear.
export function createImpactMotion(asset) {
  const skeleton = asset?.skeleton,
    nodes = skeleton?.nodes,
    skins = skeleton?.skins,
    order = skeleton?.order;
  if (!Array.isArray(nodes) || !Array.isArray(skins) || !Array.isArray(order))
    throw TypeError('Invalid impact skeleton');
  const jointSet = new Set();
  for (const skin of skins) for (const id of skin.joints) jointSet.add(id);
  const ids = order.filter((id) => jointSet.has(id)),
    reactive = new Uint8Array(ids.length),
    hit = new Float64Array(ids.length * 4);
  let r = 0,
    captured = false;
  for (let i = 0; i < ids.length; i++)
    if (/spine|chest|head/i.test(nodes[ids[i]].name) && r++ < 3) reactive[i] = 1;
  const q = new Float64Array(4),
    base = new Float64Array(4),
    tmp = new Float64Array(4),
    axis = new Float64Array(4),
    trs = new Float64Array(10);
  function extract(m, out, offset = 0) {
    if (!(m instanceof Float64Array) || m.length !== 16) throw TypeError('Invalid impact matrix');
    const sx = Math.hypot(m[0], m[1], m[2]),
      sy = Math.hypot(m[4], m[5], m[6]),
      sz = Math.hypot(m[8], m[9], m[10]);
    if (!sx || !sy || !sz || !Number.isFinite(sx) || !Number.isFinite(sy) || !Number.isFinite(sz))
      throw Error('Invalid scale');
    const a = m[0] / sx,
      b = m[4] / sy,
      c = m[8] / sz,
      d = m[1] / sx,
      e = m[5] / sy,
      f = m[9] / sz,
      g = m[2] / sx,
      h = m[6] / sy,
      i = m[10] / sz,
      tr = a + e + i;
    let x, y, z, w, t;
    if (tr > 0) {
      t = 0.5 / Math.sqrt(tr + 1);
      w = 0.25 / t;
      x = (h - f) * t;
      y = (c - g) * t;
      z = (d - b) * t;
    } else if (a > e && a > i) {
      t = 2 * Math.sqrt(1 + a - e - i);
      w = (h - f) / t;
      x = 0.25 * t;
      y = (b + d) / t;
      z = (c + g) / t;
    } else if (e > i) {
      t = 2 * Math.sqrt(1 + e - a - i);
      w = (c - g) / t;
      x = (b + d) / t;
      y = 0.25 * t;
      z = (f + h) / t;
    } else {
      t = 2 * Math.sqrt(1 + i - a - e);
      w = (d - b) / t;
      x = (c + g) / t;
      y = (f + h) / t;
      z = 0.25 * t;
    }
    out[offset] = x;
    out[offset + 1] = y;
    out[offset + 2] = z;
    out[offset + 3] = w;
  }
  function product(out, a, b) {
    const x = a[0],
      y = a[1],
      z = a[2],
      w = a[3],
      X = b[0],
      Y = b[1],
      Z = b[2],
      W = b[3];
    out[0] = x * W + w * X + y * Z - z * Y;
    out[1] = y * W + w * Y + z * X - x * Z;
    out[2] = z * W + w * Z + x * Y - y * X;
    out[3] = w * W - x * X - y * Y - z * Z;
  }
  function rotate(m, x, y, z, w) {
    trs[0] = m[12];
    trs[1] = m[13];
    trs[2] = m[14];
    trs[3] = x;
    trs[4] = y;
    trs[5] = z;
    trs[6] = w;
    trs[7] = Math.hypot(m[0], m[1], m[2]);
    trs[8] = Math.hypot(m[4], m[5], m[6]);
    trs[9] = Math.hypot(m[8], m[9], m[10]);
    compose(m, trs);
  }
  function slerp(a, offset, b, t, out) {
    let x = a[offset],
      y = a[offset + 1],
      z = a[offset + 2],
      w = a[offset + 3],
      dot = x * b[0] + y * b[1] + z * b[2] + w * b[3],
      sign = 1;
    if (dot < 0) {
      sign = -1;
      dot = -dot;
    }
    dot = Math.min(1, dot);
    let A, B;
    if (1 - dot * dot <= Number.EPSILON) {
      A = 1 - t;
      B = t * sign;
    } else {
      const angle = Math.acos(dot),
        sin = Math.sin(angle);
      A = Math.sin((1 - t) * angle) / sin;
      B = (Math.sin(t * angle) / sin) * sign;
    }
    out[0] = x * A + b[0] * B;
    out[1] = y * A + b[1] * B;
    out[2] = z * A + b[2] * B;
    out[3] = w * A + b[3] * B;
    const norm = Math.hypot(out[0], out[1], out[2], out[3]);
    for (let k = 0; k < 4; k++) out[k] /= norm;
  }
  function capture(local) {
    if (!Array.isArray(local) || local.length !== nodes.length) throw TypeError('Invalid local matrices');
    for (let i = 0; i < ids.length; i++) extract(local[ids[i]], hit, i * 4);
    captured = true;
  }
  function apply(local, response, model) {
    if (
      !captured ||
      !Array.isArray(local) ||
      local.length !== nodes.length ||
      !(model instanceof Float64Array) ||
      model.length !== 16 ||
      !response ||
      !Number.isFinite(response.blend) ||
      !Number.isFinite(response.pitch) ||
      !Number.isFinite(response.roll) ||
      !Number.isFinite(response.yaw)
    )
      throw TypeError('Invalid impact response');
    const blend = Math.max(0, Math.min(1, response.blend));
    for (let i = 0; i < ids.length; i++) {
      if (blend === 1 && !reactive[i]) continue;
      const m = local[ids[i]];
      extract(m, base);
      if (blend < 1) slerp(hit, i * 4, base, blend, q);
      else q.set(base);
      if (reactive[i]) {
        axis.fill(0);
        axis[0] = Math.sin(response.pitch * 0.325);
        axis[3] = Math.cos(response.pitch * 0.325);
        product(tmp, q, axis);
        axis.fill(0);
        axis[2] = Math.sin(-response.roll * 0.325);
        axis[3] = Math.cos(response.roll * 0.325);
        product(q, tmp, axis);
        axis.fill(0);
        axis[1] = Math.sin(response.yaw * 0.5);
        axis[3] = Math.cos(response.yaw * 0.5);
        product(tmp, q, axis);
        q.set(tmp);
      }
      rotate(m, q[0], q[1], q[2], q[3]);
    }
    extract(model, q);
    axis.fill(0);
    axis[0] = Math.sin(response.pitch * 0.125);
    axis[3] = Math.cos(response.pitch * 0.125);
    product(tmp, axis, q);
    axis.fill(0);
    axis[2] = Math.sin(response.roll * 0.125);
    axis[3] = Math.cos(response.roll * 0.125);
    product(q, axis, tmp);
    rotate(model, q[0], q[1], q[2], q[3]);
  }
  return {capture, apply};
}
