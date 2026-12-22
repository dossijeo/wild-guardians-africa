// Ragdoll frame from +Y segment orientation and bone world orientation.
export function writeRagdollFrame(matrix, a, b, lengths, offsets, i) {
  if (
    !(matrix instanceof Float64Array) ||
    matrix.length !== 16 ||
    !(lengths instanceof Float64Array) ||
    !(offsets instanceof Float64Array) ||
    !Number.isSafeInteger(i) ||
    i < 0 ||
    i >= lengths.length ||
    i * 4 + 4 > offsets.length ||
    !a ||
    !b
  )
    throw TypeError('Invalid ragdoll frame');
  let x = b.x - a.x,
    y = b.y - a.y,
    z = b.z - a.z;
  const len = Math.hypot(x, y, z);
  if (!Number.isFinite(len) || len < 1e-12) throw RangeError('Degenerate ragdoll link');
  x /= len;
  y /= len;
  z /= len;
  let qx = z,
    qy = 0,
    qz = -x,
    qw = 1 + y;
  if (qw < 1e-8) {
    qx = 0;
    qy = 0;
    qz = 1;
    qw = 0;
  }
  let qn = Math.hypot(qx, qy, qz, qw);
  qx /= -qn;
  qy /= -qn;
  qz /= -qn;
  qw /= qn;
  const sx = Math.hypot(matrix[0], matrix[1], matrix[2]),
    sy = Math.hypot(matrix[4], matrix[5], matrix[6]),
    sz = Math.hypot(matrix[8], matrix[9], matrix[10]);
  if (!Number.isFinite(sx) || !Number.isFinite(sy) || !Number.isFinite(sz) || !sx || !sy || !sz)
    throw Error('Invalid bone rotation');
  const A = matrix[0] / sx,
    B = matrix[4] / sy,
    C = matrix[8] / sz,
    D = matrix[1] / sx,
    E = matrix[5] / sy,
    F = matrix[9] / sz,
    G = matrix[2] / sx,
    H = matrix[6] / sy,
    I = matrix[10] / sz,
    tr = A + E + I;
  let X, Y, Z, W, t;
  if (tr > 0) {
    t = 0.5 / Math.sqrt(tr + 1);
    W = 0.25 / t;
    X = (H - F) * t;
    Y = (C - G) * t;
    Z = (D - B) * t;
  } else if (A > E && A > I) {
    t = 2 * Math.sqrt(1 + A - E - I);
    W = (H - F) / t;
    X = 0.25 * t;
    Y = (B + D) / t;
    Z = (C + G) / t;
  } else if (E > I) {
    t = 2 * Math.sqrt(1 + E - A - I);
    W = (C - G) / t;
    X = (B + D) / t;
    Y = 0.25 * t;
    Z = (F + H) / t;
  } else {
    t = 2 * Math.sqrt(1 + I - A - E);
    W = (D - B) / t;
    X = (C + G) / t;
    Y = (F + H) / t;
    Z = 0.25 * t;
  }
  const n = Math.hypot(X, Y, Z, W);
  X /= n;
  Y /= n;
  Z /= n;
  W /= n;
  const o = i * 4;
  offsets[o] = qx * W + qw * X + qy * Z - qz * Y;
  offsets[o + 1] = qy * W + qw * Y + qz * X - qx * Z;
  offsets[o + 2] = qz * W + qw * Z + qx * Y - qy * X;
  offsets[o + 3] = qw * W - qx * X - qy * Y - qz * Z;
  lengths[i] = len;
}
