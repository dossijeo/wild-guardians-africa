// WGA1 payload sampler. Matrices and attachments stay in column-major order.
// A missing clip, including Dig, is an error: no substitute is chosen here.
export function samplePalette(model, pose, out) {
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

  // drawActors freezes the animal's idle alias; resolved clip names supplied by
  // the caller remain authoritative. Idle recovery also slows the phase.
  let time = pose.loop ? pose.time % duration : Math.min(pose.time, sampleTimes[frames - 1]);
  if (clip.name === 'Idle' && pose.recoveryExit > 0) {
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
  const a = lo === 0 ? 0 : Math.min(lo - 1, frames - 2),
    b = a + 1;
  const fraction = Math.fround(
    Math.max(0, Math.min(1, (time - sampleTimes[a]) / (sampleTimes[b] - sampleTimes[a]))),
  );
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
