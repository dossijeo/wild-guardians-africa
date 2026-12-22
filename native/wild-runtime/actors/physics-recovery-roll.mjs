export function recoveryRollTarget(fallenPose, targetPose) {
  if (
    !(fallenPose instanceof Float32Array) ||
    fallenPose.length !== 98 ||
    !(targetPose instanceof Float32Array) ||
    targetPose.length !== 98
  )
    throw TypeError('Invalid recovery poses');
  for (let i = 3; i < 7; i++)
    if (!Number.isFinite(fallenPose[i]) || !Number.isFinite(targetPose[i]))
      throw TypeError('Invalid recovery orientation');
  const fx = fallenPose[3],
    fy = fallenPose[4],
    fz = fallenPose[5],
    fw = fallenPose[6];
  let x = targetPose[3],
    y = targetPose[4],
    z = targetPose[5],
    w = targetPose[6],
    n = Math.hypot(x, y, z, w);
  if (n === 0) {
    x = 0;
    y = 0;
    z = 0;
    w = 1;
  } else {
    x /= n;
    y /= n;
    z /= n;
    w /= n;
  }
  const ax = 2 * (fx * fy - fw * fz),
    az = 2 * (fy * fz + fw * fx),
    bx = 2 * (x * y - w * z),
    bz = 2 * (y * z + w * x);
  let yaw = 0;
  if (Math.hypot(ax, az) > 0.25 && Math.hypot(bx, bz) > 0.25) {
    yaw = Math.atan2(ax, az) - Math.atan2(bx, bz);
    const s = Math.sin(yaw / 2),
      c = Math.cos(yaw / 2),
      nx = c * x + s * z,
      ny = c * y + s * w,
      nz = c * z - s * x,
      nw = c * w - s * y;
    x = nx;
    y = ny;
    z = nz;
    w = nw;
  }
  return {yaw, orientation: {x, y, z, w}};
}
