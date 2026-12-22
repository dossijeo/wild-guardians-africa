import {createSolidEnvelope} from './physics-solid-envelope.mjs';

// Test-only measurement. peerBox already includes its own 0.08 expansion.
export function createPeerClearance(prepared) {
  const envelope = createSolidEnvelope(prepared);
  return function measure(frame, peerBox) {
    const b = peerBox;
    if (!b?.min || !b?.max) throw TypeError('Invalid peer box');
    for (const axis of ['x', 'y', 'z'])
      if (!Number.isFinite(b.min[axis]) || !Number.isFinite(b.max[axis]) || b.min[axis] > b.max[axis])
        throw RangeError('Invalid peer bounds');
    const correction = frame?.horizontalCorrection ?? {x: 0, y: 0, z: 0};
    if (!Number.isFinite(correction.x) || !Number.isFinite(correction.y) || !Number.isFinite(correction.z))
      throw TypeError('Invalid horizontal correction');
    const box = envelope.sample(frame, false),
      margin = 0.015;
    const x0 = box.min.x - margin,
      x1 = box.max.x + margin,
      y0 = box.min.y - margin,
      y1 = box.max.y + margin,
      z0 = box.min.z - margin,
      z1 = box.max.z + margin;
    const overlap = (a0, a1, b0, b1, c0, c1) =>
      a0 <= b.max.x && a1 >= b.min.x && b0 <= b.max.y && b1 >= b.min.y && c0 <= b.max.z && c1 >= b.min.z;
    const overlapAfter = overlap(x0, x1, y0, y1, z0, z1),
      overlapBefore = overlap(
        x0 - correction.x,
        x1 - correction.x,
        y0,
        y1,
        z0 - correction.z,
        z1 - correction.z,
      );
    const gap = Math.max(b.min.x - x1, x0 - b.max.x, b.min.y - y1, y0 - b.max.y, b.min.z - z1, z0 - b.max.z);
    return {overlapBefore, overlapAfter, gap, shift: Math.hypot(correction.x, correction.z)};
  };
}
