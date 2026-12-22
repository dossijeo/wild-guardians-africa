export function decodeAnimalRecoveries(manifest, bytes) {
  if (
    !manifest ||
    manifest.schema !== 'wg-recovery/1' ||
    !(bytes instanceof ArrayBuffer) ||
    manifest.byteLength !== bytes.byteLength ||
    !Array.isArray(manifest.clips)
  )
    throw Error('Invalid recovery bank');
  const result = new Map();
  const values = (span) => {
    if (
      !span ||
      !Number.isSafeInteger(span.offset) ||
      !Number.isSafeInteger(span.length) ||
      span.offset < 0 ||
      span.length <= 0 ||
      span.offset % 4 ||
      span.offset + span.length * 4 > bytes.byteLength
    )
      throw Error('Invalid recovery span');
    return new Float32Array(bytes, span.offset, span.length);
  };
  for (const entry of manifest.clips) {
    if (
      typeof entry.species !== 'string' ||
      !entry.species ||
      result.has(entry.species) ||
      typeof entry.name !== 'string' ||
      !entry.name ||
      !Number.isFinite(entry.duration) ||
      entry.duration <= 0 ||
      !Array.isArray(entry.tracks)
    )
      throw Error('Invalid recovery clip');
    const times = values(entry.times);
    if (times[0] !== 0 || Math.abs(times[times.length - 1] - entry.duration) > 0.001)
      throw Error('Invalid recovery duration');
    for (let i = 0; i < times.length; i++)
      if (!Number.isFinite(times[i]) || (i && times[i] <= times[i - 1])) throw Error('Invalid recovery time');
    const seen = new Set(),
      tracks = entry.tracks.map((track) => {
        if (typeof track.name !== 'string' || !track.name || seen.has(track.name))
          throw Error('Invalid recovery track name');
        seen.add(track.name);
        const path =
          track.type === 'quaternion' ? 'rotation' : track.type === 'vector' ? 'translation' : null;
        if (!path || !track.name.endsWith(path === 'rotation' ? '.quaternion' : '.position'))
          throw Error('Invalid recovery track type');
        const data = values(track.values),
          size = path === 'rotation' ? 4 : 3;
        if (data.length !== times.length * size || !data.every(Number.isFinite))
          throw Error('Invalid recovery channel');
        return {name: track.name, path, times, values: data, step: false};
      });
    if (!seen.has('Hips.position')) throw Error('Missing Hips.position');
    result.set(entry.species, {name: entry.name, duration: entry.duration, tracks});
  }
  return result;
}
