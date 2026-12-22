import {sampleTrack} from './actor-track.mjs';
import {readAnimalRigData} from './actor-glb.mjs';
import {readDigTracks} from './actor-dig.mjs';
import {multiply, compose, localMatrix} from './actor-rig.mjs';

// Bone palette only; rigid tools/attachments need a separate renderer path.
export async function openRepair(bytes, decoder, bones) {
  if (
    !Array.isArray(bones) ||
    !bones.length ||
    bones.some((n) => typeof n !== 'string' || !n) ||
    new Set(bones).size !== bones.length
  )
    throw TypeError('Invalid Walk_Skip bones');
  const [{document: g, view, binOffset}, clip] = await Promise.all([
    readAnimalRigData(bytes, decoder),
    readDigTracks(bytes, decoder),
  ]);
  // Preview nodes use mixamorig:Hips, the corresponding WGA track uses mixamorigHips.
  const matches = (id, i) => {
    const name = g.nodes[id]?.name;
    return typeof name === 'string' && (name === bones[i] || name.replace(/^mixamorig:/, 'mixamorig') === bones[i]);
  };
  const candidates = g.skins.filter(
    (s) => s.joints.length === bones.length && s.joints.every(matches),
  );
  if (!candidates.length) throw Error('Dig skin does not match Walk_Skip bones');
  const skin = candidates[0],
    accessor = g.accessors[skin.inverseBindMatrices],
    buffer = g.bufferViews[accessor.bufferView];
  const inverses = skin.joints.map((_, i) => {
    const a = new Float64Array(16),
      off = binOffset + (buffer.byteOffset ?? 0) + (accessor.byteOffset ?? 0) + i * (buffer.byteStride ?? 64);
    for (let k = 0; k < 16; k++) {
      a[k] = view.getFloat32(off + k * 4, true);
      if (!Number.isFinite(a[k])) throw Error('Nonfinite inverse bind');
    }
    return a;
  });
  const order = [],
    nodes = new Map(),
    scene = g.scenes[g.scene ?? 0];
  if (!scene || !Array.isArray(scene.nodes)) throw Error('Missing scene');
  const stack = scene.nodes.map((id) => ({id, parent: null})).reverse();
  while (stack.length) {
    const {id, parent} = stack.pop(),
      n = g.nodes[id];
    if (!Number.isSafeInteger(id) || !n || nodes.has(id)) throw Error('Invalid hierarchy');
    const item = {id, parent, node: n, world: new Float64Array(16), base: localMatrix(n)};
    nodes.set(id, item);
    order.push(item);
    for (const child of [...(n.children ?? [])].reverse()) stack.push({id: child, parent: item});
  }
  const palette = skin.joints.map((id, i) => {
    const item = nodes.get(id);
    if (!item) throw Error('Joint outside scene');
    return {item, inverse: inverses[i]};
  });
  const channels = new Set();
  for (const t of clip.tracks) {
    const item = nodes.get(t.node);
    if (!item || item.node.matrix) throw Error('Unsupported animated node');
    const key = t.node + '/' + t.path;
    if (channels.has(key)) throw Error('Duplicate Dig track');
    channels.add(key);
    const n = item.node;
    item.trs ??= new Float64Array([
      ...(n.translation ?? [0, 0, 0]),
      ...(n.rotation ?? [0, 0, 0, 1]),
      ...(n.scale ?? [1, 1, 1]),
    ]);
    t.trs = item.trs;
    t.offset = t.path === 'translation' ? 0 : t.path === 'rotation' ? 3 : 7;
  }
  // The tool can be a rigid node outside the weighted skeleton.
  const hoe = order.find((item) => item.node.name === 'Prop_Hoe');
  return {
    duration: clip.duration,
    hasHoe: !!hoe,
    sample(time, loop, out, tool) {
      if (
        !(out instanceof Float32Array) ||
        out.length < palette.length * 16 ||
        !Number.isFinite(time) ||
        time < 0 ||
        typeof loop !== 'boolean'
      )
        throw TypeError('Invalid Dig sample');
      if (tool && (!hoe || !(tool instanceof Float32Array) || tool.length < 16))
        throw TypeError('Missing hoe or invalid tool matrix');
      const phase = loop ? time % clip.duration : Math.min(time, clip.duration);
      for (const t of clip.tracks)
        sampleTrack(t.times, t.values, phase, t.width, t.interpolation === 'STEP', t.trs, t.offset);
      for (const item of order) {
        if (item.trs) compose(item.base, item.trs);
        if (item.parent) multiply(item.world, item.parent.world, item.base);
        else item.world.set(item.base);
      }
      for (let i = 0; i < palette.length; i++)
        multiply(out, palette[i].item.world, palette[i].inverse, i * 16);
      if (tool) tool.set(hoe.world);
      return out;
    },
  };
}
