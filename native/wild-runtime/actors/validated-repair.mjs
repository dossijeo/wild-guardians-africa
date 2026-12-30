import {verifyWorkerBank} from './verify-worker-bank.mjs';
import assert from 'node:assert/strict';
import {openActorModel, openRepair, readHoe, samplePalette} from './index.mjs';
import {compactHoe} from './compact-hoe.mjs';
import {packRepair} from './pack-repair.mjs';
import {checkRepairPack} from './check-repair-pack.mjs';
import {multiply} from './actor-rig.mjs';

export async function validatedRepair(id, bytes, preview, decoder, actions, options) {
  const extended = await packRepair(bytes, preview, decoder, {...options, compactHoe});
  const check = checkRepairPack(bytes, extended, options);
  assert.equal(check.id, id);
  const model = openActorModel(extended, options),
    clip = model.clips.get('Dig');
  const action = actions[id].actions.Dig;
  assert.equal(clip.playback, action.loop ? 'loop' : 'once');
  assert(Math.abs(clip.duration - action.duration) < 1e-5);
  const raw = await openRepair(preview, decoder, clip.bones);
  const parts = await readHoe(preview, decoder, compactHoe);
  const bones = new Float32Array(clip.bones.length * 16),
    tool = new Float32Array(16);
  const packed = new Float32Array(bones.length + 64),
    combined = new Float32Array(16);
  const meshes = model.meshes.slice(-4);
  for (const [i, p] of parts.entries()) {
    const mesh = meshes[i];
    assert.equal(mesh.material, p.material);
    assert.equal(mesh.vertexCount * 3, p.positions.length);
    assert.equal(mesh.indexCount, p.indices.length);
    for (let j = 0; j < mesh.indexCount; j++)
      assert.equal(model.view.getUint32(mesh.indexOffset + 4 * j, true), p.indices[j]);
    for (let j = 0; j < mesh.vertexCount; j++) {
      const offset = mesh.vertexOffset + 60 * j;
      for (let k = 0; k < 3; k++) {
        assert.equal(model.view.getFloat32(offset + 4 * k, true), p.positions[j * 3 + k]);
        assert.equal(model.view.getFloat32(offset + 12 + 4 * k, true), p.normals[j * 3 + k]);
      }
      for (let k = 0; k < 2; k++)
        assert.equal(model.view.getFloat32(offset + 24 + 4 * k, true), p.uv?.[j * 2 + k] ?? 0);
    }
  }
  let error = 0;
  for (const time of clip.sampleTimes) {
    raw.sample(time, true, bones, tool);
    samplePalette(model, {name: 'Dig', time, loop: true, recoveryExit: 0}, packed);
    for (let i = 0; i < bones.length; i++) error = Math.max(error, Math.abs(bones[i] - packed[i]));
    for (let j = 0; j < 4; j++) {
      const index = clip.attachments.findIndex((a) => a.name === meshes[j].attachment);
      assert(index >= 0);
      multiply(combined, tool, parts[j].local);
      for (let i = 0; i < 16; i++)
        error = Math.max(error, Math.abs(combined[i] - packed[bones.length + 16 * index + i]));
    }
  }
  assert(error <= 1e-6, id + ' palette mismatch ' + error);
  verifyWorkerBank(id, extended, options);
  return extended;
}
