import {readRotation, multiplyRotation, blendRotation, setRotation} from './physics-body-math.mjs';

// Two-bone world-space IK, matching BeastRecovery's procedural fallback.
export function createRescueIK(ctx, asset) {
  const nodes = asset?.skeleton?.nodes;
  if (!ctx || typeof ctx.refresh !== 'function' || typeof ctx.rotate !== 'function' || !Array.isArray(nodes))
    throw new TypeError('Invalid rescue IK context');
  const upperStart = new Float64Array(4),
    kneeStart = new Float64Array(4),
    a = new Float64Array(4),
    b = new Float64Array(4),
    q = new Float64Array(4);
  const start = new Float64Array(3),
    direction = new Float64Array(3),
    pole = new Float64Array(3),
    desired = new Float64Array(3),
    current = new Float64Array(3),
    wanted = new Float64Array(3);
  function normalize(v) {
    const n = Math.hypot(v[0], v[1], v[2]);
    if (n) {
      v[0] /= n;
      v[1] /= n;
      v[2] /= n;
    }
  }
  function position(id, out) {
    const m = ctx.frame.world[id];
    out[0] = m[12];
    out[1] = m[13];
    out[2] = m[14];
  }
  function aim(id, endpoint, target) {
    position(id, start);
    for (let i = 0; i < 3; i++) {
      current[i] = endpoint[i] - start[i];
      wanted[i] = target[i] - start[i];
    }
    normalize(current);
    normalize(wanted);
    ctx.rotate(id, current, wanted, 1, Math.PI, false);
  }
  return function solve(leg, weight) {
    if (!ctx.frame || !leg || !Number.isFinite(weight)) throw new TypeError('Invalid rescue IK input');
    if (weight <= 0) return;
    for (const id of [leg.upper, leg.knee, leg.foot])
      if (!Number.isInteger(id) || id < 0 || id >= nodes.length || nodes[id].parent < 0)
        throw new RangeError('Invalid limb bone');
    if (
      !Number.isFinite(leg.length1) ||
      !Number.isFinite(leg.length2) ||
      leg.length1 <= 0 ||
      leg.length2 <= 0 ||
      !leg.target ||
      !leg.poleWorld ||
      !leg.contactOrientation
    )
      throw new TypeError('Invalid limb geometry');
    const f = ctx.frame;
    readRotation(f.local[leg.upper], upperStart);
    readRotation(f.local[leg.knee], kneeStart);
    position(leg.upper, start);
    for (let i = 0; i < 3; i++) direction[i] = leg.target[i] - start[i];
    const distance = Math.max(
      Math.abs(leg.length1 - leg.length2) + 0.001,
      Math.min(leg.length1 + leg.length2 - 0.001, Math.hypot(...direction)),
    );
    normalize(direction);
    const dot =
      leg.poleWorld[0] * direction[0] + leg.poleWorld[1] * direction[1] + leg.poleWorld[2] * direction[2];
    for (let i = 0; i < 3; i++) pole[i] = leg.poleWorld[i] - direction[i] * dot;
    normalize(pole);
    const along =
      (leg.length1 * leg.length1 + distance * distance - leg.length2 * leg.length2) / (2 * distance);
    const height = Math.sqrt(Math.max(0, leg.length1 * leg.length1 - along * along));
    for (let i = 0; i < 3; i++) desired[i] = start[i] + direction[i] * along + pole[i] * height;
    position(leg.knee, current);
    aim(leg.upper, current, desired);
    position(leg.foot, current);
    aim(leg.knee, current, leg.target);
    readRotation(f.local[leg.upper], a);
    blendRotation(upperStart, a, weight, b);
    setRotation(f.local[leg.upper], b);
    readRotation(f.local[leg.knee], a);
    blendRotation(kneeStart, a, weight, b);
    setRotation(f.local[leg.knee], b);
    ctx.refreshWorld(leg.upper);
    readRotation(f.world[nodes[leg.foot].parent], a);
    a[0] = -a[0];
    a[1] = -a[1];
    a[2] = -a[2];
    multiplyRotation(a, leg.contactOrientation, q);
    readRotation(f.local[leg.foot], a);
    blendRotation(a, q, weight, b);
    setRotation(f.local[leg.foot], b);
    ctx.refreshWorld(leg.foot);
  };
}
