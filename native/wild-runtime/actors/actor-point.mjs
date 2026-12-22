// GuardianRig::point over an already sampled/gesture-adjusted WGA1 palette.
// Call after speech/gesture posing: the pointing chain has priority.
function validate(clip, palette) {
  if (
    !clip ||
    !Array.isArray(clip.bones) ||
    !Array.isArray(clip.pointing) ||
    clip.pointing.length !== 6 ||
    !(palette instanceof Float32Array) ||
    palette.length < clip.bones.length * 16
  )
    throw new TypeError('Guardian pointing requires WGA1 Tutorial_Idle pointing metadata and a palette');
  const used = new Set();
  for (let k = 0; k < 6; k++) {
    const j = clip.pointing[k],
      part = ['Arm', 'Forearm', 'Hand'][k % 3],
      side = k < 3 ? 'L' : 'R';
    if (
      !j ||
      !Number.isSafeInteger(j.index) ||
      j.index < 0 ||
      j.index >= clip.bones.length ||
      used.has(j.index) ||
      (clip.bones[j.index] !== part + side && clip.bones[j.index] !== part + '.' + side) ||
      !Array.isArray(j.origin) ||
      j.origin.length !== 3 ||
      !j.origin.every(Number.isFinite) ||
      !Array.isArray(j.axis) ||
      j.axis.length !== 3 ||
      !j.axis.every(Number.isFinite)
    )
      throw new RangeError('Invalid guardian joint');
    const length = j.axis[0] ** 2 + j.axis[1] ** 2 + j.axis[2] ** 2;
    if (!Number.isFinite(length) || Math.abs(length - 1) >= 0.01 || !Number.isFinite(dot(j.origin, j.origin)))
      throw new RangeError('Invalid guardian axis or origin');
    used.add(j.index);
    for (let i = 0; i < 16; i++)
      if (!Number.isFinite(palette[j.index * 16 + i])) throw new RangeError('Invalid guardian palette');
  }
}
function dot(a, b) {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}
function sub(a, b) {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}
function cross(a, b) {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}
function unit(v) {
  const l = Math.sqrt(dot(v, v));
  return l < 1e-7 ? [0, 0, 0] : [v[0] / l, v[1] / l, v[2] / l];
}
function transform(palette, index, p, w) {
  const o = index * 16;
  return [
    palette[o] * p[0] + palette[o + 4] * p[1] + palette[o + 8] * p[2] + palette[o + 12] * w,
    palette[o + 1] * p[0] + palette[o + 5] * p[1] + palette[o + 9] * p[2] + palette[o + 13] * w,
    palette[o + 2] * p[0] + palette[o + 6] * p[1] + palette[o + 10] * p[2] + palette[o + 14] * w,
  ];
}
export function pointGuardian(clip, flight, palette) {
  validate(clip, palette);
  if (
    !flight ||
    !flight.aim ||
    ![flight.aim.x, flight.aim.y, flight.aim.z, flight.weight].every(Number.isFinite)
  )
    throw new TypeError('Invalid guardian flight aim');
  const target = [flight.aim.x, flight.aim.y, flight.aim.z],
    j = clip.pointing;
  const left = sub(target, transform(palette, j[0].index, j[0].origin, 1));
  const right = sub(target, transform(palette, j[3].index, j[3].origin, 1));
  const first = dot(left, left) < dot(right, right) ? 0 : 3,
    limits = [0.95, 1.05, 1.25];
  const weight = Math.max(0, Math.min(1, flight.weight));
  for (let k = first; k < first + 3; k++) {
    const pivot = transform(palette, j[k].index, j[k].origin, 1);
    const up = unit(transform(palette, j[k].index, j[k].axis, 0)),
      aim = unit(sub(target, pivot));
    if (dot(up, up) < 0.5 || dot(aim, aim) < 0.5) continue;
    const cosine = Math.max(-1, Math.min(1, dot(up, aim)));
    let axis = unit(cross(up, aim));
    if (dot(axis, axis) < 0.5) {
      if (cosine > 0) continue;
      axis = unit(cross(up, Math.abs(up[0]) < 0.9 ? [1, 0, 0] : [0, 0, 1]));
    }
    const angle = Math.min(limits[k - first], Math.acos(cosine)) * weight,
      c = Math.cos(angle),
      s = Math.sin(angle);
    for (let descendant = k; descendant < first + 3; descendant++)
      for (let col = 0; col < 4; col++) {
        const p = j[descendant].index * 16 + col * 4;
        const v = [palette[p], palette[p + 1], palette[p + 2]];
        if (col === 3) for (let q = 0; q < 3; q++) v[q] -= pivot[q];
        const n = cross(axis, v),
          along = dot(axis, v) * (1 - c);
        for (let q = 0; q < 3; q++)
          palette[p + q] = v[q] * c + n[q] * s + axis[q] * along + (col === 3 ? pivot[q] : 0);
      }
  }
  return palette;
}
// Returns model-space pivot of the specified hand; flight transform is applied by the caller.
export function guardianHand(clip, palette, side, out) {
  validate(clip, palette);
  if ((side !== 'left' && side !== 'right') || !(out instanceof Float32Array) || out.length < 3)
    throw new TypeError('Invalid guardian hand request');
  const joint = clip.pointing[side === 'left' ? 2 : 5],
    p = transform(palette, joint.index, joint.origin, 1);
  out[0] = p[0];
  out[1] = p[1];
  out[2] = p[2];
  return out;
}
