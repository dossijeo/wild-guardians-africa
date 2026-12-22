import assert from 'node:assert/strict';
import {recoveryRollTarget} from './index.mjs';

// Three remains a caller-provided oracle; this module has no renderer import.
export function checkRoll({snapshot, targetPose, ref}) {
  assert.ok(snapshot instanceof Float32Array && snapshot.length === 98, 'invalid fallen snapshot');
  assert.ok(targetPose instanceof Float32Array && targetPose.length === 98, 'invalid target snapshot');
  assert.equal(typeof ref?.Quaternion, 'function');
  assert.equal(typeof ref?.Vector3, 'function');
  let maxYaw = 0,
    maxQuaternion = 0,
    cases = 0,
    zero = 0,
    turned = 0;
  const tolerance = 1e-6;
  function run(fallen, target, label) {
    const beforeA = fallen.slice(),
      beforeB = target.slice();
    const orientation = new ref.Quaternion().fromArray(target, 3).normalize();
    const a = new ref.Vector3(0, 1, 0).applyQuaternion(new ref.Quaternion().fromArray(fallen, 3));
    const b = new ref.Vector3(0, 1, 0).applyQuaternion(orientation);
    let yaw = 0;
    if (Math.hypot(a.x, a.z) > 0.25 && Math.hypot(b.x, b.z) > 0.25) {
      yaw = Math.atan2(a.x, a.z) - Math.atan2(b.x, b.z);
      orientation.premultiply(new ref.Quaternion().setFromAxisAngle(new ref.Vector3(0, 1, 0), yaw));
      turned++;
    } else zero++;
    const actual = recoveryRollTarget(fallen, target);
    assert.ok(actual && Number.isFinite(actual.yaw) && actual.orientation, label + ' result');
    const err = Math.abs(actual.yaw - yaw);
    maxYaw = Math.max(maxYaw, err);
    assert.ok(err <= tolerance, `${label}: yaw ${err}`);
    const q = actual.orientation,
      expected = [orientation.x, orientation.y, orientation.z, orientation.w],
      actualQ = [q.x, q.y, q.z, q.w];
    let same = 0,
      opposite = 0;
    for (let i = 0; i < 4; i++) {
      assert.ok(Number.isFinite(actualQ[i]), `${label}: nonfinite quaternion`);
      same = Math.max(same, Math.abs(actualQ[i] - expected[i]));
      opposite = Math.max(opposite, Math.abs(actualQ[i] + expected[i]));
    }
    const delta = Math.min(same, opposite);
    maxQuaternion = Math.max(maxQuaternion, delta);
    assert.ok(delta <= tolerance, `${label}: quaternion ${delta}`);
    assert.deepEqual(fallen, beforeA, label + ' mutated fallen');
    assert.deepEqual(target, beforeB, label + ' mutated target');
    cases++;
  }
  function pose(axis, angle) {
    const p = new Float32Array(98),
      q = new ref.Quaternion().setFromAxisAngle(new ref.Vector3(...axis), angle);
    p.set([q.x, q.y, q.z, q.w], 3);
    return p;
  }
  run(snapshot, targetPose, 'real');
  const upright = pose([1, 0, 0], 0),
    x = pose([1, 0, 0], Math.PI / 2),
    z = pose([0, 0, 1], Math.PI / 2),
    low = pose([1, 0, 0], Math.asin(0.249)),
    high = pose([1, 0, 0], Math.asin(0.251));
  run(upright, x, 'fallen vertical');
  run(x, upright, 'target vertical');
  run(x, z, 'corrected heading');
  run(low, x, 'below threshold');
  run(high, z, 'above threshold');
  assert.ok(zero > 0 && turned > 0, 'both branches must be covered');
  return {cases, zeroYaw: zero, turned, maxYaw, maxQuaternion, tolerance};
}
