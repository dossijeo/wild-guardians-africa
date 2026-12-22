import {createBodySnapshot} from './physics-body-snapshot.mjs';

// The returned frame and pose are owned by this follower and reused on sample.
export function createRecoveryFollow({asset, links, restWorld, captured, recovery, modelRoot}) {
  if (
    !recovery ||
    typeof recovery.sample !== 'function' ||
    !Number.isFinite(recovery.duration) ||
    recovery.duration <= 0 ||
    !(modelRoot instanceof Float64Array) ||
    modelRoot.length !== 16 ||
    !(captured?.lengths instanceof Float64Array) ||
    captured.lengths.length !== 14 ||
    !(captured.offsets instanceof Float64Array) ||
    captured.offsets.length !== 56
  )
    throw new TypeError('Invalid recovery follower');
  for (let i = 0; i < 16; i++) if (!Number.isFinite(modelRoot[i])) throw new RangeError('Invalid model root');
  const root = modelRoot.slice();
  const binding = {lengths: captured.lengths.slice(), offsets: captured.offsets.slice()};
  const snapshot = createBodySnapshot(asset, links, restWorld);
  const scratch = new Float64Array(98),
    pose = new Float32Array(98);
  const result = {frame: null, pose};
  function sample(age) {
    if (!Number.isFinite(age) || age < 0) throw new RangeError('Invalid recovery age');
    const frame = recovery.sample(age, root);
    if (!frame || !Array.isArray(frame.world)) throw new TypeError('Invalid recovery frame');
    snapshot(frame.world, binding, scratch);
    pose.set(scratch);
    result.frame = frame;
    return result;
  }
  function follow(solver, id, age, from = null, weight = 1) {
    if (!solver || typeof solver.follow !== 'function' || !solver.actors?.get(id)?.kinematic)
      throw new Error('Actor is not kinematic');
    if (!Number.isFinite(weight)) throw new TypeError('Invalid follow weight');
    if (
      from != null &&
      (!ArrayBuffer.isView(from) ||
        from.length !== 98 ||
        from.buffer === pose.buffer ||
        from.buffer === scratch.buffer)
    )
      throw new TypeError('Invalid or aliased starting pose');
    // Check aliases before sampling: sampling overwrites the returned pose.
    const current = sample(age);
    solver.follow(id, current.pose, from, weight);
    return current;
  }
  return {duration: recovery.duration, sample, follow};
}
