import assert from 'node:assert/strict';
import {sampleFaceVertex} from './actor-surface.mjs';

// Reference constructs the weighted 4x4 skin matrix, then explicitly multiplies
// skin * bind. It reads WGF deltas directly rather than invoking the sampler.
function reference(model, mesh, vertex, clip, palette, face, weights) {
  const view = model.view,
    p = mesh.vertexOffset + vertex * 60;
  const pos = [view.getFloat32(p, true), view.getFloat32(p + 4, true), view.getFloat32(p + 8, true)];
  const normal = [
    view.getFloat32(p + 12, true),
    view.getFloat32(p + 16, true),
    view.getFloat32(p + 20, true),
  ];
  const part = face.meshes.get(mesh.name),
    selected = weights.get(mesh.name);
  if (part) {
    let used = 0;
    for (let i = 0; i < part.targets.length; i++) {
      const w = selected[i];
      if (w <= 0 || used >= 16) continue;
      const at = part.targets[i].offset + vertex * 24;
      for (let k = 0; k < 3; k++) {
        pos[k] = Math.fround(pos[k] + face.view.getFloat32(at + 4 * k, true) * w);
        normal[k] = Math.fround(normal[k] + face.view.getFloat32(at + 12 + 4 * k, true) * w);
      }
      used++;
    }
  }
  const skin = new Float64Array(16);
  if (mesh.attachment != null) {
    const i = clip.attachments.findIndex((a) => a.name === mesh.attachment);
    assert.ok(i >= 0);
    for (let k = 0; k < 16; k++) skin[k] = palette[(clip.bones.length + i) * 16 + k];
  } else
    for (let j = 0; j < 4; j++) {
      const bone = view.getUint16(p + 32 + 2 * j, true),
        w = view.getFloat32(p + 40 + 4 * j, true);
      assert.ok(bone < clip.bones.length);
      for (let k = 0; k < 16; k++) skin[k] += w * palette[bone * 16 + k];
    }
  const local = new Float64Array(16);
  if (mesh.attachment != null) local.set(skin);
  else
    for (let col = 0; col < 4; col++)
      for (let row = 0; row < 4; row++)
        for (let k = 0; k < 4; k++) local[col * 4 + row] += skin[k * 4 + row] * mesh.bindMatrix[col * 4 + k];
  const result = new Float32Array(6);
  for (let row = 0; row < 3; row++) {
    result[row] = local[row] * pos[0] + local[4 + row] * pos[1] + local[8 + row] * pos[2] + local[12 + row];
    result[3 + row] = local[row] * normal[0] + local[4 + row] * normal[1] + local[8 + row] * normal[2];
  }
  return result;
}
function near(a, b, label) {
  assert.ok(Number.isFinite(a) && Number.isFinite(b), `${label}: not finite`);
  assert.ok(Math.abs(a - b) <= 1e-4 * Math.max(1, Math.abs(a), Math.abs(b)), `${label}: ${a} != ${b}`);
}
// Caller supplies a sampled guardian player with audible nonzero facial weights.
export function checkSurface({model, face, clip, palette, weights}) {
  assert.equal(model.id, 'guardian');
  assert.ok(face.identityVerified, 'WGA/WGF identity must be verified');
  assert.ok(weights instanceof Map);
  assert.ok(palette instanceof Float32Array);
  const originalPalette = palette.slice(),
    originalWeights = new Map();
  const zeroWeights = new Map();
  for (const [name, w] of weights) {
    assert.ok(w instanceof Float32Array);
    originalWeights.set(name, w.slice());
    zeroWeights.set(name, new Float32Array(w.length));
  }
  let samples = 0,
    changed = false,
    active = 0;
  for (const mesh of model.meshes) {
    const part = face.meshes.get(mesh.name),
      w = weights.get(mesh.name);
    if (!part) continue;
    assert.ok(w instanceof Float32Array && w.length >= part.targets.length, `missing weights ${mesh.name}`);
    if (!w.some((x) => x > 0)) continue;
    active++;
    for (let vertex = 0; vertex < mesh.vertexCount; vertex++) {
      const output = new Float32Array(6),
        rest = new Float32Array(6);
      assert.equal(sampleFaceVertex(model, mesh, vertex, clip, palette, face, weights, output), output);
      const expected = reference(model, mesh, vertex, clip, palette, face, weights);
      for (let k = 0; k < 6; k++) near(output[k], expected[k], `${mesh.name} v${vertex} c${k}`);
      sampleFaceVertex(model, mesh, vertex, clip, palette, face, zeroWeights, rest);
      if (output.some((x, k) => Math.abs(x - rest[k]) > 1e-6)) changed = true;
      samples++;
      // Once a real change is located, still check edges and a middle vertex per mesh.
      if (changed && vertex < mesh.vertexCount - 1) {
        for (const v of new Set([Math.floor(mesh.vertexCount / 2), mesh.vertexCount - 1])) {
          const actual = new Float32Array(6);
          sampleFaceVertex(model, mesh, v, clip, palette, face, weights, actual);
          const ref = reference(model, mesh, v, clip, palette, face, weights);
          for (let k = 0; k < 6; k++) near(actual[k], ref[k], `${mesh.name} v${v} c${k}`);
          samples++;
        }
        break;
      }
    }
  }
  assert.ok(active > 0, 'voice sample has no active facial target');
  assert.ok(changed, 'no vertex changed under real facial weights');
  const mesh = model.meshes[0];
  assert.throws(
    () => sampleFaceVertex(model, mesh, mesh.vertexCount, clip, palette, face, weights, new Float32Array(6)),
    RangeError,
  );
  assert.deepEqual(palette, originalPalette);
  for (const [name, w] of weights) assert.deepEqual(w, originalWeights.get(name));
  return {activeMeshes: active, vertices: samples, changed};
}
