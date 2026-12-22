// Add a world-space Y rotation while keeping the root position fixed.
export function yawRecoveryRoot(modelRoot, yaw) {
  if (!(modelRoot instanceof Float64Array) || modelRoot.length !== 16 || !Number.isFinite(yaw))
    throw new TypeError('Invalid recovery root or yaw');
  for (let i = 0; i < 16; i++)
    if (!Number.isFinite(modelRoot[i])) throw new RangeError('Nonfinite recovery root');
  if (
    Math.abs(modelRoot[3]) > 1e-10 ||
    Math.abs(modelRoot[7]) > 1e-10 ||
    Math.abs(modelRoot[11]) > 1e-10 ||
    Math.abs(modelRoot[15] - 1) > 1e-10
  )
    throw new RangeError('Recovery root must be affine');
  const out = modelRoot.slice(),
    c = Math.cos(yaw),
    s = Math.sin(yaw);
  for (let col = 0; col < 12; col += 4) {
    const x = modelRoot[col],
      z = modelRoot[col + 2];
    out[col] = c * x + s * z;
    out[col + 2] = -s * x + c * z;
  }
  return out;
}
