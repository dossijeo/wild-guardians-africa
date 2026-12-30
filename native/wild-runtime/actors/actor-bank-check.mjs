import {readFileSync} from 'node:fs';
import {join, isAbsolute} from 'node:path';
import assert from 'node:assert/strict';
import {openActorModel} from './actor-model.mjs';
import {verifyGuardianBank} from './verify-release-banks.mjs';
import {samplePalette} from './actor-sampler.mjs';
import {hoofTriangles} from './physics-walk-hooves.mjs';
import {skinPoint} from './actor-skin.mjs';

// Deliberately separate scalar reference: linear search and four direct WGA reads.
function referencePalette(model, clip, pose) {
  const n = clip.bones.length + clip.attachments.length,
    output = new Float32Array(n * 16);
  let t = pose.loop ? pose.time % clip.duration : Math.min(pose.time, clip.sampleTimes.at(-1));
  if (clip.name === 'Idle' && pose.recoveryExit > 0) {
    const r = pose.recoveryExit;
    t *= 1 - r * r * (3 - 2 * r);
  }
  let frame = 0;
  while (frame + 1 < clip.frames - 1 && clip.sampleTimes[frame + 1] <= t) ++frame;
  const f = Math.fround(
    Math.max(
      0,
      Math.min(1, (t - clip.sampleTimes[frame]) / (clip.sampleTimes[frame + 1] - clip.sampleTimes[frame])),
    ),
  );
  const layer = Math.fround(pose.recoveryExit * (clip.layers - 1)),
    low = Math.floor(layer),
    high = Math.min(low + 1, clip.layers - 1);
  const mix = Math.fround(layer - low),
    view = model.view;
  function value(l, fr, i) {
    return view.getFloat32(clip.matricesOffset + ((l * clip.frames + fr) * n * 16 + i) * 4, true);
  }
  for (let i = 0; i < output.length; i++) {
    const a = value(low, frame, i),
      b = value(low, frame + 1, i),
      c = value(high, frame, i),
      d = value(high, frame + 1, i);
    const x = a + (b - a) * f,
      y = c + (d - c) * f;
    output[i] = x + (y - x) * mix;
  }
  return output;
}
function referenceVertex(model, mesh, vertex, clip, palette) {
  const v = model.view,
    p = mesh.vertexOffset + vertex * 60;
  const src = [v.getFloat32(p, true), v.getFloat32(p + 4, true), v.getFloat32(p + 8, true), 1];
  const multiply = (m, o, x) =>
    [0, 1, 2, 3].map(
      (row) => m[o + row] * x[0] + m[o + 4 + row] * x[1] + m[o + 8 + row] * x[2] + m[o + 12 + row] * x[3],
    );
  if (mesh.attachment != null) {
    const i = clip.attachments.findIndex((a) => a.name === mesh.attachment);
    if (i < 0) return null;
    return multiply(palette, (clip.bones.length + i) * 16, src).slice(0, 3);
  }
  const bound = multiply(mesh.bindMatrix, 0, src),
    dest = [0, 0, 0];
  for (let j = 0; j < 4; j++) {
    const bone = v.getUint16(p + 32 + j * 2, true),
      weight = v.getFloat32(p + 40 + j * 4, true);
    assert.ok(bone < clip.bones.length, `joint ${bone} outside ${clip.name}`);
    const t = multiply(palette, bone * 16, bound);
    for (let k = 0; k < 3; k++) dest[k] += weight * t[k];
  }
  return dest;
}
function close(a, b, what) {
  assert.ok(Number.isFinite(a) && Number.isFinite(b), `${what}: nonfinite`);
  assert.ok(Math.abs(a - b) <= 1e-4 * Math.max(1, Math.abs(a), Math.abs(b)), `${what}: ${a} != ${b}`);
}
// Follow the real sole triangles through every stored key. Walking may
// rotate the airborne foot, but the lower foot must remain planted.
function checkHooves(model) {
  const mesh = model.meshes.find(m => m.name === 'Mesh_0_1');
  assert.equal(mesh?.vertexCount, 16800);
  for (const clip of model.clips.values()) {
    const palette = new Float32Array(16 * (clip.bones.length + clip.attachments.length));
    for (const time of clip.sampleTimes) {
      samplePalette(model, {name: clip.name, time, loop: false, recoveryExit: 0}, palette);
      const feet = hoofTriangles.map(([, ids]) => {
        const y = ids.map(i => skinPoint(model, mesh, i, clip, palette, new Float32Array(3))[1]);
        const low = Math.min(...y);
        return {low, span: Math.max(...y) - low};
      });
      const [support] = feet.sort((a, b) => a.low - b.low);
      const key = 'warthog ' + clip.name + ' ' + time;
      if (clip.name === 'Walking') {
        assert.ok(support.low > .02 && support.low < .04, key + ' walking contact');
        assert.ok(support.span < .001, key + ' walking tilt');
      } else {
        assert.ok(feet.every(f => f.span < .001), key + ' sole tilt');
      }
    }
  }
}

// dir contains the ten WGA files directly, not the parent world directory.
export function checkBanks(dir) {
  assert.ok(isAbsolute(dir), 'world/actors path must be absolute');
  const ids = [
    'olderMale',
    'olderFemale',
    'youngMale',
    'youngFemale',
    'warthog',
    'lion',
    'rhino',
    'hyena',
    'buffalo',
  ];
  ids.push('guardian');
  let clips = 0,
    poses = 0,
    vertices = 0,
    attachments = 0;
  for (let index = 0; index < ids.length; index++) {
    const id = ids[index];
    let bytes = readFileSync(join(dir, `${id}.wga`));
    // Exercise DataView offsets with a real, deliberately unaligned file once.
    if (index === 0) {
      const shifted = Buffer.allocUnsafe(bytes.length + 1);
      bytes.copy(shifted, 1);
      bytes = shifted.subarray(1);
    }
    const model = id === 'guardian' ? verifyGuardianBank(bytes) : openActorModel(bytes);
    assert.equal(model.id, id);
    if (id === 'warthog') checkHooves(model);
    assert.ok(model.clips.size > 0);
    assert.ok(model.meshes.length > 0);
    // Compare the two display-only bridges directly with the stored keys.
    // The full archive tests below retain their original sampling policy.
    const guide = id === 'guardian';
    const idle = model.clips.get(guide ? 'Tutorial_Idle' : 'Idle');
    const landing =
      model.kind === 'worker' &&
      idle?.frames === 115 &&
      idle.bones.length === 28 &&
      idle.layers === 1 &&
      idle.playback !== 'once' &&
      idle.sampleTimes[0] === 0;
    if (landing || (guide && idle && idle.playback !== 'once' && idle.sampleTimes.at(-1) < idle.duration)) {
      const row = guide ? idle.frames - 1 : 70;
      const t = idle.sampleTimes[row];
      const time = guide ? Math.fround((t + idle.duration) / 2) : t;
      const pose = {name: idle.name, loop: true, time, recoveryExit: guide ? 0 : 0.55};
      const out = new Float32Array((idle.bones.length + idle.attachments.length) * 16);
      samplePalette(model, pose, out, true);
      const mix = guide ? (time - t) / (idle.duration - t) : 0.5;
      for (let i = 0; i < out.length; i++) {
        const p = idle.matricesOffset + i * 4;
        const zero = model.view.getFloat32(p, true);
        const key = model.view.getFloat32(p + row * out.byteLength, true);
        close(out[i], key + (zero - key) * mix, id + ' idle bridge');
      }
    }
    assert.throws(
      () =>
        samplePalette(
          model,
          {name: 'unavailable', time: 0, loop: false, recoveryExit: 0},
          new Float32Array(16),
        ),
      /unavailable/,
    );
    for (const clip of model.clips.values()) {
      clips++;
      const times = [0, clip.sampleTimes[1] / 2, clip.sampleTimes.at(-1), clip.duration + 0.125];
      const exits = clip.layers > 1 ? [0, 0.37, 1] : [0];
      for (const recoveryExit of exits)
        for (const time of times)
          for (const loop of [true, false]) {
            const pose = {name: clip.name, time, loop, recoveryExit};
            const result = new Float32Array((clip.bones.length + clip.attachments.length) * 16);
            assert.equal(samplePalette(model, pose, result), clip);
            const expected = referencePalette(model, clip, pose);
            for (let i = 0; i < result.length; i++)
              close(result[i], expected[i], `${id}/${clip.name} matrix ${i}`);
            poses++;
            for (const mesh of model.meshes) {
              if (mesh.attachment != null && !clip.attachments.some((a) => a.name === mesh.attachment))
                continue;
              for (const vertex of new Set([0, Math.floor(mesh.vertexCount / 2), mesh.vertexCount - 1])) {
                const out = new Float32Array(3),
                  ref = referenceVertex(model, mesh, vertex, clip, expected);
                assert.equal(skinPoint(model, mesh, vertex, clip, result, out), out);
                for (let c = 0; c < 3; c++)
                  close(out[c], ref[c], `${id}/${clip.name}/${mesh.name} v${vertex} c${c}`);
                vertices++;
                if (mesh.attachment != null) attachments++;
              }
            }
          }
    }
  }
  assert.ok(clips >= 75 && poses > 0 && vertices > 0, 'incomplete bank checks');
  assert.ok(attachments > 0, 'no real attachment evaluated');
  return {models: ids.length, guardian: ids.includes('guardian'), clips, poses, vertices, attachments};
}
