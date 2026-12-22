import {buildRecoveryFollower} from './physics-cycle-pose.mjs';

// Compare with a separately constructed follower, without operating the solver.
export function checkContinuity({options, frame, pose, root, mode, age}) {
  if (
    !options?.actor?.pose ||
    !(options.actor.pose instanceof Float32Array) ||
    options.actor.pose.length !== 98 ||
    !frame ||
    !(pose instanceof Float32Array) ||
    pose.length !== 98 ||
    !(root instanceof Float64Array) ||
    root.length !== 16 ||
    !['authored', 'rescue'].includes(mode) ||
    !Number.isFinite(age) ||
    age < 0
  )
    throw TypeError('Invalid continuity input');
  const actor = {...options.actor, pose: options.actor.pose.slice()};
  const follower = buildRecoveryFollower({...options, actor}, root.slice(), mode);
  if (!follower || typeof follower.sample !== 'function') throw TypeError('Invalid recovery follower');
  const expected = follower.sample(age);
  if (!expected?.frame || !(expected.pose instanceof Float32Array) || expected.pose.length !== 98)
    throw TypeError('Invalid expected recovery sample');
  let maxDelta = 0;
  const limit = 1e-5;
  function scalar(a, b, label) {
    if (!Number.isFinite(a) || !Number.isFinite(b)) throw RangeError('Nonfinite ' + label);
    const d = Math.abs(a - b);
    if (d > maxDelta) maxDelta = d;
    if (d > limit) throw Error(`${label}: delta ${d}`);
  }
  for (let i = 0; i < 14; i++) {
    const o = i * 7;
    for (let k = 0; k < 3; k++) scalar(pose[o + k], expected.pose[o + k], `pose ${i} position`);
    let same = 0,
      opposite = 0;
    for (let k = 3; k < 7; k++) {
      const a = pose[o + k],
        b = expected.pose[o + k];
      if (!Number.isFinite(a) || !Number.isFinite(b)) throw RangeError('Nonfinite pose quaternion');
      same = Math.max(same, Math.abs(a - b));
      opposite = Math.max(opposite, Math.abs(a + b));
    }
    const d = Math.min(same, opposite);
    if (d > maxDelta) maxDelta = d;
    if (d > limit) throw Error(`pose ${i} quaternion: delta ${d}`);
  }
  for (const field of ['local', 'world', 'palettes']) {
    const actual = frame[field],
      reference = expected.frame[field];
    if (!Array.isArray(actual) || !Array.isArray(reference) || actual.length !== reference.length)
      throw TypeError('Invalid frame ' + field);
    for (let i = 0; i < actual.length; i++) {
      const a = actual[i],
        b = reference[i];
      if (!(a instanceof Float64Array) || !(b instanceof Float64Array) || a.length !== b.length)
        throw TypeError(`Invalid ${field}[${i}]`);
      for (let k = 0; k < a.length; k++) scalar(a[k], b[k], `${field}[${i}][${k}]`);
    }
  }
  return maxDelta;
}
