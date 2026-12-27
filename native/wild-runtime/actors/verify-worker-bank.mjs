import {openActorModel} from './actor-model.mjs';

// Validate the same tool layout and face streams consumed by the SDL renderer.
export function verifyWorkerBank(id, bytes) {
  const model = openActorModel(bytes);
  const dig = model.clips.get('Dig');
  if (model.id !== id || !dig || dig.frames !== 70 || dig.layers !== 1 ||
      dig.playback !== 'loop' || Math.abs(dig.duration - 2.3) > .001 ||
      dig.bones.length !== 28 || dig.bones[9] !== 'mixamorigLeftArm' ||
      dig.bones[16] !== 'mixamorigRightHand' || dig.attachments.length !== 4 ||
      dig.attachments.some((a, i) => a.name !== 'Repair_Hoe_' + i ||
        !model.meshes.some((mesh) => mesh.attachment === a.name)))
    throw Error('Wrong repair pack: ' + id);
  for (const [field, stride] of [['mouthOffset', 24], ['blinkOffset', 96]]) {
    const meshes = model.meshes.filter(m => Object.hasOwn(m, field));
    if (!meshes.length || meshes.some(m => !Number.isSafeInteger(m[field]) ||
        m[field] < 0 || m[field] + m.vertexCount * stride > model.view.byteLength))
      throw Error('Missing or invalid ' + field + ': ' + id);
  }
}
