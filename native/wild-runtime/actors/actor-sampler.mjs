// WGA1 payload sampler. Matrices and attachments stay in column-major order.
// A missing clip, including Dig, is an error: no substitute is chosen here.
export function samplePalette(model, pose, out, display = false) {
  if (
    !model ||
    !(model.clips instanceof Map) ||
    !(model.view instanceof DataView) ||
    !pose ||
    typeof pose.name !== 'string' ||
    !pose.name ||
    !Number.isFinite(pose.time) ||
    pose.time < 0 ||
    typeof pose.loop !== 'boolean' ||
    !Number.isFinite(pose.recoveryExit) ||
    pose.recoveryExit < 0 ||
    pose.recoveryExit > 1 ||
    !(out instanceof Float32Array)
  )
    throw new TypeError('Invalid palette sampling input');
  const clip = model.clips.get(pose.name);
  if (!clip) throw new RangeError(`Missing WGA1 clip: ${pose.name}`);
  const {frames, layers, duration, sampleTimes, bones, attachments, matricesOffset, matrixCount} = clip;
  if (
    !Number.isSafeInteger(frames) ||
    frames < 2 ||
    frames > 10000 ||
    !Number.isSafeInteger(layers) ||
    layers < 1 ||
    layers > 5 ||
    !Number.isFinite(duration) ||
    duration <= 0 ||
    !Array.isArray(sampleTimes) ||
    sampleTimes.length !== frames ||
    !Array.isArray(bones) ||
    !bones.length ||
    !Array.isArray(attachments) ||
    bones.length + attachments.length > 1024 ||
    !Number.isSafeInteger(matricesOffset) ||
    matricesOffset < 0
  )
    throw new TypeError('Invalid WGA1 clip descriptor');
  // openActorModel checks the complete timeline once per clip.
  const count = bones.length + attachments.length;
  const matrices = frames * layers * count;
  const bytes = matrices * 64;
  if (
    !Number.isSafeInteger(bytes) ||
    matrixCount !== matrices ||
    matricesOffset > model.view.byteLength ||
    bytes > model.view.byteLength - matricesOffset ||
    out.length < count * 16
  )
    throw new RangeError('WGA1 palette outside payload or output');

  // Keep the archive checks independent. Only the two display clients
  // follow the native recovery and guide-loop row choices.
  const loop = display && pose.loop && clip.playback !== 'once' && sampleTimes[0] === 0;
  const landing =
    loop &&
    model.kind === 'worker' &&
    clip.name === 'Idle' &&
    layers === 1 &&
    frames === 115 &&
    bones.length === 28 &&
    pose.recoveryExit > 0;
  const guide = loop && model.id === 'guardian' && clip.name === 'Tutorial_Idle';
  const clock = landing || guide ? Math.fround(pose.time) : pose.time;
  if (!Number.isFinite(clock)) throw new RangeError('Display time outside float range');
  let time = pose.loop ? clock % duration : Math.min(clock, sampleTimes[frames - 1]);
  if (!landing && clip.name === 'Idle' && pose.recoveryExit > 0) {
    const x = pose.recoveryExit;
    time *= 1 - x * x * (3 - 2 * x);
  }
  // upper_bound, with the same final-frame clamp as the native renderer.
  let lo = 0,
    hi = frames;
  while (lo < hi) {
    const m = (lo + hi) >>> 1;
    if (sampleTimes[m] <= time) lo = m + 1;
    else hi = m;
  }
  const wrap = guide && lo === frames && duration > sampleTimes[frames - 1];
  let a = wrap ? frames - 1 : lo === 0 ? 0 : Math.min(lo - 1, frames - 2),
    b = wrap ? 0 : a + 1;
  const end = wrap ? duration : sampleTimes[b];
  let fraction = Math.fround(Math.max(0, Math.min(1, (time - sampleTimes[a]) / (end - sampleTimes[a]))));
  if (landing) {
    // Match actor-sample.h. Return from the GetUp endpoint directly to
    // the closest key, then restore the last fraction of the live phase.
    const exit = Math.fround(pose.recoveryExit);
    const u = Math.fround(Math.fround(1 - exit) / Math.fround(0.9));
    const right = fraction >= 0.5;
    if (u < 1) {
      b = right ? b : a;
      a = 0;
      fraction = Math.fround(Math.fround(u * u) * Math.fround(3 - 2 * u));
    } else {
      const remaining = Math.min(1, Math.fround(exit * 10));
      fraction = Math.fround(fraction + Math.fround(Math.fround(Number(right) - fraction) * remaining));
    }
  }
  const layer = Math.fround(pose.recoveryExit * (layers - 1));
  const layerA = Math.floor(layer),
    layerB = Math.min(layerA + 1, layers - 1);
  const blend = Math.fround(layer - layerA);
  const frameBytes = count * 64;
  const a0 = matricesOffset + (layerA * frames + a) * frameBytes;
  const b0 = matricesOffset + (layerA * frames + b) * frameBytes;
  const a1 = matricesOffset + (layerB * frames + a) * frameBytes;
  const b1 = matricesOffset + (layerB * frames + b) * frameBytes;
  const view = model.view;
  for (let i = 0, size = count * 16; i < size; ++i) {
    const offset = i * 4;
    const x0 = view.getFloat32(a0 + offset, true),
      x1 = view.getFloat32(b0 + offset, true);
    let value = x0 + (x1 - x0) * fraction;
    if (blend > 0) {
      const y0 = view.getFloat32(a1 + offset, true),
        y1 = view.getFloat32(b1 + offset, true);
      value += (y0 + (y1 - y0) * fraction - value) * blend;
    }
    out[i] = value;
  }
  return clip;
}
