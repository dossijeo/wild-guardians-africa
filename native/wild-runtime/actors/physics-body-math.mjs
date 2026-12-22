// Column-major affine transforms, positive scales and no shear.
export function readRotation(m, out) {
  if (!(m instanceof Float64Array) || m.length !== 16 || !(out instanceof Float64Array) || out.length < 4)
    throw TypeError('Invalid rotation buffers');
  const sx = Math.hypot(m[0], m[1], m[2]),
    sy = Math.hypot(m[4], m[5], m[6]),
    sz = Math.hypot(m[8], m[9], m[10]);
  if (!Number.isFinite(sx) || !Number.isFinite(sy) || !Number.isFinite(sz) || !sx || !sy || !sz)
    throw RangeError('Invalid scale');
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
  const n = Math.hypot(x, y, z, w);
  if (!Number.isFinite(n) || !n) throw RangeError('Invalid rotation');
  out[0] = x / n;
  out[1] = y / n;
  out[2] = z / n;
  out[3] = w / n;
  return out;
}
export function multiplyRotation(a, b, out) {
  const an = Math.hypot(a[0], a[1], a[2], a[3]),
    bn = Math.hypot(b[0], b[1], b[2], b[3]);
  if (!Number.isFinite(an) || !Number.isFinite(bn) || !an || !bn) throw RangeError('Invalid quaternion');
  const x = a[0] / an,
    y = a[1] / an,
    z = a[2] / an,
    w = a[3] / an,
    X = b[0] / bn,
    Y = b[1] / bn,
    Z = b[2] / bn,
    W = b[3] / bn;
  out[0] = x * W + w * X + y * Z - z * Y;
  out[1] = y * W + w * Y + z * X - x * Z;
  out[2] = z * W + w * Z + x * Y - y * X;
  out[3] = w * W - x * X - y * Y - z * Z;
  return out;
}
export function blendRotation(a, b, t, out) {
  const an = Math.hypot(a[0], a[1], a[2], a[3]),
    bn = Math.hypot(b[0], b[1], b[2], b[3]);
  if (!Number.isFinite(an) || !Number.isFinite(bn) || !an || !bn || !Number.isFinite(t))
    throw RangeError('Invalid slerp');
  const x = a[0] / an,
    y = a[1] / an,
    z = a[2] / an,
    w = a[3] / an;
  let X = b[0] / bn,
    Y = b[1] / bn,
    Z = b[2] / bn,
    W = b[3] / bn,
    dot = x * X + y * Y + z * Z + w * W;
  if (dot < 0) {
    dot = -dot;
    X = -X;
    Y = -Y;
    Z = -Z;
    W = -W;
  }
  dot = Math.min(1, dot);
  let A, B;
  if (1 - dot * dot <= Number.EPSILON) {
    A = 1 - t;
    B = t;
  } else {
    const angle = Math.acos(dot),
      sin = Math.sin(angle);
    A = Math.sin((1 - t) * angle) / sin;
    B = Math.sin(t * angle) / sin;
  }
  const rx = x * A + X * B,
    ry = y * A + Y * B,
    rz = z * A + Z * B,
    rw = w * A + W * B,
    n = Math.hypot(rx, ry, rz, rw);
  if (!n || !Number.isFinite(n)) throw RangeError('Invalid interpolation');
  out[0] = rx / n;
  out[1] = ry / n;
  out[2] = rz / n;
  out[3] = rw / n;
  return out;
}
export function setRotation(m, q) {
  const sx = Math.hypot(m[0], m[1], m[2]),
    sy = Math.hypot(m[4], m[5], m[6]),
    sz = Math.hypot(m[8], m[9], m[10]),
    n = Math.hypot(q[0], q[1], q[2], q[3]);
  if (
    !Number.isFinite(sx) ||
    !Number.isFinite(sy) ||
    !Number.isFinite(sz) ||
    !sx ||
    !sy ||
    !sz ||
    !Number.isFinite(n) ||
    !n
  )
    throw RangeError('Invalid transform');
  const x = q[0] / n,
    y = q[1] / n,
    z = q[2] / n,
    w = q[3] / n;
  m[0] = (1 - 2 * (y * y + z * z)) * sx;
  m[1] = 2 * (x * y + w * z) * sx;
  m[2] = 2 * (x * z - w * y) * sx;
  m[4] = 2 * (x * y - w * z) * sy;
  m[5] = (1 - 2 * (x * x + z * z)) * sy;
  m[6] = 2 * (y * z + w * x) * sy;
  m[8] = 2 * (x * z + w * y) * sz;
  m[9] = 2 * (y * z - w * x) * sz;
  m[10] = (1 - 2 * (x * x + y * y)) * sz;
  return m;
}
export function rotatePoint(q, x, y, z, out) {
  const n = Math.hypot(q[0], q[1], q[2], q[3]);
  if (!Number.isFinite(n) || !n) throw RangeError('Invalid quaternion');
  const a = q[0] / n,
    b = q[1] / n,
    c = q[2] / n,
    w = q[3] / n,
    tx = 2 * (b * z - c * y),
    ty = 2 * (c * x - a * z),
    tz = 2 * (a * y - b * x);
  out[0] = x + w * tx + b * tz - c * ty;
  out[1] = y + w * ty + c * tx - a * tz;
  out[2] = z + w * tz + a * ty - b * tx;
  return out;
}
export function inversePoint(m, x, y, z, out) {
  const X = x - m[12],
    Y = y - m[13],
    Z = z - m[14],
    sx = m[0] * m[0] + m[1] * m[1] + m[2] * m[2],
    sy = m[4] * m[4] + m[5] * m[5] + m[6] * m[6],
    sz = m[8] * m[8] + m[9] * m[9] + m[10] * m[10];
  if (!Number.isFinite(sx) || !Number.isFinite(sy) || !Number.isFinite(sz) || !sx || !sy || !sz)
    throw RangeError('Invalid transform');
  out[0] = (m[0] * X + m[1] * Y + m[2] * Z) / sx;
  out[1] = (m[4] * X + m[5] * Y + m[6] * Z) / sy;
  out[2] = (m[8] * X + m[9] * Y + m[10] * Z) / sz;
  return out;
}
