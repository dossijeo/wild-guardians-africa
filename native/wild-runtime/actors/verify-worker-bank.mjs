import {openActorModel} from './actor-model.mjs';

export function hasPackedRepair(model) {
  const dig = model.clips.get('Dig');
  return !!dig && dig.frames === 70 && dig.layers === 1 &&
    dig.playback === 'loop' && Math.abs(dig.duration - 2.3) <= .001 &&
    dig.bones?.length === 28 && dig.bones[9] === 'mixamorigLeftArm' &&
    dig.bones[16] === 'mixamorigRightHand' && Array.isArray(model.meshes) &&
    Array.isArray(dig.attachments) && dig.attachments.length === 4 &&
    dig.attachments.every((a, i) => a?.name === 'Repair_Hoe_' + i &&
      model.meshes.some(mesh => mesh.attachment === a.name));
}

// The native pose corrections index the palette directly. Agreement
// between clips alone cannot detect a reordered skeleton in every clip.
const workerBones = [
  'Hips', 'Spine', 'Spine1', 'Spine2', 'Neck', 'Head', 'HeadTop_End', 'headfront',
  'LeftShoulder', 'LeftArm', 'LeftForeArm', 'LeftHand', 'LeftHandMiddle4',
  'RightShoulder', 'RightArm', 'RightForeArm', 'RightHand', 'RightHandMiddle4',
  'LeftUpLeg', 'LeftLeg', 'LeftFoot', 'LeftToeBase', 'LeftToe_End',
  'RightUpLeg', 'RightLeg', 'RightFoot', 'RightToeBase', 'RightToe_End',
].map(name => name === 'headfront' ? name : 'mixamorig' + name);
// Dig is checked separately by hasPackedRepair. Extra actions remain valid.
const workerClips = [
  'Walk_Skip', 'Run', 'Harvest', 'Idle', 'Water', 'Plant', 'Carry_Crate', 'Alert', 'Fall', 'Worker_GetUp',
];

// Validate the same tool layout and face streams consumed by the SDL renderer.
export function verifyWorkerBank(id, bytes, options) {
  const model = openActorModel(bytes, options);
  if (model.id !== id || !hasPackedRepair(model))
    throw Error('Wrong repair pack: ' + id);
  // A range can be inside the file and still read someone else's data.
  // Validate animation ownership here, without changing the viewer fallback.
  const ranges = [];
  const reserve = (start, length, label, animated = false) => {
    ranges.push({start, end: start + length, label, animated});
  };
  const bones = model.clips.get('Dig').bones;
  for (const name of workerClips)
    if (!model.clips.has(name)) throw Error('Missing worker clip ' + name + ': ' + id);
  for (const [index, name] of workerBones.entries())
    if (bones[index] !== name)
      throw Error('Unexpected worker bone ' + index + ': expected ' + name + ', got ' + bones[index] + ' in ' + id);
  // Match the native water and crate grip gates before shipping a pack
  // whose tool matrices would bypass pose preparation.
  for (const [action, frames, count, slot, anchor] of [
    ['Water', 104, 6, 2, 'Can_Nozzle_geometry_3'],
    ['Carry_Crate', 88, 9, 0, 'Prop_FruitCrate_geometry_10'],
  ]) {
    const clip = model.clips.get(action);
    if (clip.frames !== frames || clip.layers !== 1 || clip.attachments?.length !== count ||
        clip.attachments[slot].name !== anchor ||
        clip.attachments.some(a => !model.meshes.some(mesh => mesh.attachment === a.name)))
      throw Error('Unexpected worker tool layout ' + action + ': ' + id);
  }
  for (const clip of model.clips.values()) {
    if (clip.bones.length !== bones.length || clip.bones.some((bone, i) => bone !== bones[i]))
      throw Error('Inconsistent skeleton in ' + clip.name + ': ' + id);
    reserve(clip.matricesOffset, clip.matrixCount * 64, clip.name, true);
  }
  for (const texture of model.textures) reserve(texture.offset, texture.length, 'texture');
  for (const m of model.meshes) {
    reserve(m.vertexOffset, m.vertexCount * 60, m.name);
    reserve(m.indexOffset, m.indexCount * 4, m.name);
    for (const cut of m.detail ?? []) reserve(cut.indexOffset, cut.indexCount * 4, m.name + '.detail', true);
  }
  for (const [field, stride] of [['mouthOffset', 24], ['blinkOffset', 96]]) {
    const meshes = model.meshes.filter(m => Object.hasOwn(m, field));
    if (!meshes.length) throw Error('Missing ' + field + ': ' + id);
    for (const m of meshes) {
      const length = m.vertexCount * stride;
      if (!m.channel || !Number.isSafeInteger(m[field]) || m[field] < 0 ||
          m[field] + length > model.view.byteLength ||
          (Object.hasOwn(m, 'mouthOffset') && Object.hasOwn(m, 'blinkOffset')))
        throw Error('Invalid ' + field + ': ' + id);
      reserve(m[field], length, m.name + '.' + field, true);
    }
  }
  ranges.sort((a, b) => a.start - b.start);
  let last;
  for (const range of ranges) {
    if (last && last.end > range.start && (range.animated || last.animated))
      throw Error('Overlapping worker tracks: ' + id + ' ' + last.label + ' / ' + range.label);
    if (!last || range.end > last.end) last = range;
  }
  for (const range of ranges) {
    if (!range.animated) continue;
    for (let i = range.start; i < range.end; i += 4)
      if (!Number.isFinite(model.view.getFloat32(i, true)))
        throw Error('Nonfinite worker track: ' + id + ' ' + range.label);
  }
}
