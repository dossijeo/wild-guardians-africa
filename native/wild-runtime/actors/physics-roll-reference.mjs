// Independent Three reference for the dynamic roll test. No native math helpers.
export function referenceRoll({actor, preview, modelRoot, ref}) {
  if (
    !actor?.pose ||
    actor.pose.length !== 98 ||
    !preview ||
    typeof preview.sample !== 'function' ||
    !(modelRoot instanceof Float64Array) ||
    modelRoot.length !== 16 ||
    typeof ref?.Quaternion !== 'function' ||
    typeof ref?.Vector3 !== 'function' ||
    typeof ref?.Matrix4 !== 'function'
  )
    throw TypeError('Invalid roll reference');
  const target = preview.sample(0.65)?.pose;
  if (!target || target.length !== 98) throw Error('Missing recovery target');
  const orientation = new ref.Quaternion().fromArray(target, 3).normalize();
  const fallenAxis = new ref.Vector3(0, 1, 0).applyQuaternion(new ref.Quaternion().fromArray(actor.pose, 3));
  const targetAxis = new ref.Vector3(0, 1, 0).applyQuaternion(orientation);
  let yaw = 0;
  if (Math.hypot(fallenAxis.x, fallenAxis.z) > 0.25 && Math.hypot(targetAxis.x, targetAxis.z) > 0.25) {
    yaw = Math.atan2(fallenAxis.x, fallenAxis.z) - Math.atan2(targetAxis.x, targetAxis.z);
    orientation.premultiply(new ref.Quaternion().setFromAxisAngle(new ref.Vector3(0, 1, 0), yaw));
  }
  const original = new ref.Matrix4().fromArray(modelRoot),
    rotation = new ref.Matrix4().makeRotationY(yaw),
    transformed = new ref.Matrix4().multiplyMatrices(rotation, original);
  transformed.elements[12] = original.elements[12];
  transformed.elements[13] = original.elements[13];
  transformed.elements[14] = original.elements[14];
  return {
    yaw,
    orientation: {x: orientation.x, y: orientation.y, z: orientation.z, w: orientation.w},
    root: Float64Array.from(transformed.elements),
  };
}
