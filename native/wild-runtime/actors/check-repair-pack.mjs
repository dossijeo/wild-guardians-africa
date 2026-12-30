import {openActorModel, samplePalette} from './index.mjs';

export function checkRepairPack(original, extended, options) {
  const require = (v, message) => {
    if (!v) throw Error('Repair pack: ' + message);
  };
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const old = openActorModel(original, options),
    next = openActorModel(extended, options);
  require(old.id === next.id && old.kind === next.kind, 'identity changed');
  require(next.view.byteLength >= old.view.byteLength, 'payload truncated');
  for (let i = 0; i < old.view.byteLength; i++)
    require(old.view.getUint8(i) === next.view.getUint8(i), 'original payload changed');
  require(next.textures.length >= old.textures.length &&
    next.materials.length >= old.materials.length &&
    old.textures.every((x, i) => same(x, next.textures[i])) &&
    old.materials.every((x, i) => same(x, next.materials[i])), 'original textures or materials changed');
  require(next.meshes.length === old.meshes.length + 4, 'expected four new meshes');
  for (let i = 0; i < old.meshes.length; i++)
    require(same(old.meshes[i], next.meshes[i]), 'original mesh changed');
  require(!old.clips.has('Dig') &&
    next.clips.size === old.clips.size + 1 &&
    next.clips.has('Dig'), 'clip inventory');
  for (const [name, clip] of old.clips) {
    const updated = next.clips.get(name);
    require(updated && same(clip, updated), 'original clip changed: ' + name);
    const count = (clip.bones.length + clip.attachments.length) * 16;
    for (const time of [0, clip.duration * 0.37, clip.duration * 0.99]) {
      const a = new Float32Array(count),
        b = new Float32Array(count);
      samplePalette(old, {name, time, loop: true, recoveryExit: 0}, a);
      samplePalette(next, {name, time, loop: true, recoveryExit: 0}, b);
      for (let i = 0; i < count; i++) require(Object.is(a[i], b[i]), 'original sample changed: ' + name);
    }
  }
  const added = next.meshes.slice(old.meshes.length),
    dig = next.clips.get('Dig');
  const ids = added.map((m) => m.attachment);
  require(ids.every((x) => typeof x === 'string' && x.length) &&
    new Set(ids).size === 4, 'new mesh attachments');
  const digNames = new Set(dig.attachments.map((x) => x.name));
  require(ids.every((x) => digNames.has(x)), 'Dig missing mesh attachment');
  const digOut = new Float32Array((dig.bones.length + dig.attachments.length) * 16);
  for (const time of [0, dig.duration * 0.4, dig.duration * 0.99])
    samplePalette(next, {name: 'Dig', time, loop: true, recoveryExit: 0}, digOut);
  for (const name of ['Walk_Skip', 'Harvest']) {
    const clip = next.clips.get(name);
    require(clip, 'missing original clip: ' + name);
    const attachments = new Set(clip.attachments.map((x) => x.name));
    require(ids.every((x) => !attachments.has(x)), name + ' displays Dig accessories');
  }
  return {id: next.id, meshes: added.map((m) => m.name), attachments: ids, clips: old.clips.size};
}
