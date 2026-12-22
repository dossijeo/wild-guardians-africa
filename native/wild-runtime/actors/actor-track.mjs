// Interpolate into caller-owned storage. Input and output may overlap.
export function interpolate(values, left, other, right, t, size, out, offset) {
  let a = 1 - t,
    b = t;
  if (size === 4) {
    let dot = 0;
    for (let k = 0; k < 4; k++) dot += values[left + k] * other[right + k];
    const sign = dot < 0 ? -1 : 1;
    const square = 1 - dot * dot;
    if (square > Number.EPSILON) {
      const sine = Math.sqrt(square),
        angle = Math.atan2(sine, Math.abs(dot));
      a = Math.sin(a * angle) / sine;
      b = Math.sin(b * angle) / sine;
    }
    b *= sign;
  }
  for (let k = 0; k < size; k++) out[offset + k] = values[left + k] * a + other[right + k] * b;
  if (size === 4 && t > 0 && t < 1) {
    const norm = Math.hypot(out[offset], out[offset + 1], out[offset + 2], out[offset + 3]);
    if (!norm) throw RangeError('Zero rotation');
    for (let k = 0; k < 4; k++) out[offset + k] /= norm;
  }
}

export function sampleTrack(times, values, time, size, step, out, offset) {
  let lo = 0,
    hi = times.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (times[mid] <= time) lo = mid + 1;
    else hi = mid;
  }
  const i = Math.max(0, lo - 1),
    j = Math.min(times.length - 1, lo);
  const u = i === j || step ? 0 : (time - times[i]) / (times[j] - times[i]);
  interpolate(values, i * size, values, j * size, u, size, out, offset);
}
