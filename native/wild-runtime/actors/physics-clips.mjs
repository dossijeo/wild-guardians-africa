import {sampleTrack} from './actor-track.mjs';

// Read glTF animation channels; source retains ownership of its raw accessors.
export function readPhysicsClips(source) {
  const g = source?.document;
  if (!g || !Array.isArray(g.nodes) || !Array.isArray(g.animations) || typeof source.accessor !== 'function')
    throw new TypeError('Invalid physics animation source');
  return g.animations.map((animation) => {
    if (
      !animation ||
      typeof animation.name !== 'string' ||
      !animation.name ||
      !Array.isArray(animation.channels) ||
      !animation.channels.length ||
      !Array.isArray(animation.samplers)
    )
      throw new RangeError('Invalid animal animation');
    let first = Infinity;
    const tracks = animation.channels.map((channel) => {
      const node = channel?.target?.node,
        path = channel?.target?.path;
      if (
        !Number.isSafeInteger(node) ||
        node < 0 ||
        node >= g.nodes.length ||
        typeof g.nodes[node]?.name !== 'string' ||
        !g.nodes[node].name ||
        !['translation', 'rotation', 'scale'].includes(path)
      )
        throw new RangeError('Unsupported animation target');
      const s = animation.samplers[channel.sampler],
        interpolation = s?.interpolation ?? 'LINEAR';
      if (!s || !['LINEAR', 'STEP'].includes(interpolation))
        throw new RangeError('Unsupported animation interpolation');
      const input = source.accessor(s.input),
        output = source.accessor(s.output),
        size = path === 'rotation' ? 4 : 3;
      if (
        !(input?.array instanceof Float32Array) ||
        input.itemSize !== 1 ||
        input.normalized ||
        !(output?.array instanceof Float32Array) ||
        output.itemSize !== size ||
        output.normalized ||
        !Number.isSafeInteger(input.count) ||
        input.count < 1 ||
        input.count !== output.count ||
        input.array.length !== input.count ||
        output.array.length !== output.count * size
      )
        throw new RangeError('Invalid animation accessor');
      for (let i = 0; i < input.count; i++) {
        const t = input.array[i];
        if (!Number.isFinite(t) || t < 0 || (i && t <= input.array[i - 1]))
          throw new RangeError('Invalid key times');
      }
      for (let i = 0; i < output.array.length; i++)
        if (!Number.isFinite(output.array[i])) throw new RangeError('Nonfinite key');
      first = Math.min(first, input.array[0]);
      // Equivalent to PropertyBinding.sanitizeNodeName(name)+'.position'.
      const normalizedName = g.nodes[node].name.replace(/\s/g, '_').replace(/[\[\].:/]/g, '');
      let values = output.array;
      if (path === 'translation' && /hips$/i.test(normalizedName)) {
        const x = values[0],
          z = values[2];
        let drift = 0;
        for (let i = 0; i < values.length; i += 3)
          drift = Math.max(drift, Math.hypot(values[i] - x, values[i + 2] - z));
        if (drift > 0.04) {
          values = values.slice();
          for (let i = 0; i < values.length; i += 3) {
            values[i] = x;
            values[i + 2] = z;
          }
        }
      }
      return {node, path, times: input.array, values, step: interpolation === 'STEP'};
    });
    let duration = 0;
    for (const track of tracks) {
      if (first !== 0) track.times = Float32Array.from(track.times, (t) => t - first);
      duration = Math.max(duration, track.times[track.times.length - 1]);
    }
    return {name: animation.name, duration, tracks};
  });
}

// Samples a single clip track into caller-owned storage without allocation.
export function samplePhysicsTrack(track, time, out, offset = 0) {
  const size = track?.path === 'rotation' ? 4 : 3;
  if (
    !track ||
    (track.path !== 'translation' && track.path !== 'rotation' && track.path !== 'scale') ||
    !(track.times instanceof Float32Array) ||
    !track.times.length ||
    !(track.values instanceof Float32Array) ||
    track.values.length !== track.times.length * size ||
    typeof track.step !== 'boolean' ||
    !Number.isFinite(time) ||
    !(out instanceof Float32Array) ||
    !Number.isSafeInteger(offset) ||
    offset < 0 ||
    out.length - offset < size
  )
    throw new TypeError('Invalid physics track sample');
  sampleTrack(track.times, track.values, time, size, track.step, out, offset);
  return out;
}
