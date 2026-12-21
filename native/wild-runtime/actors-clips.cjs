'use strict';

// Shared by convert-actors.cjs, which writes the WGA1 geometry and materials
// alongside the validated animation banks produced here.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const workerDirectories = {
  Walk_Skip: 'gpu-worker-walk', Run: 'gpu-worker-run',
  Harvest: 'gpu-worker-harvest', Idle: 'gpu-worker-idle',
  Water: 'gpu-worker-water', Plant: 'gpu-worker-plant',
  Carry_Crate: 'gpu-worker-carry', Alert: 'gpu-worker-alert',
  Fall: 'gpu-worker-fall', Worker_GetUp: 'gpu-worker-getup',
};
const attacks = ['Charged_Upward_Slash', 'Right_Hand_Sword_Slash', 'Weapon_Combo', 'Weapon_Combo_2'];
const workers = ['olderFemale', 'olderMale', 'youngFemale', 'youngMale'];
const animals = ['buffalo', 'hyena', 'lion', 'rhino', 'warthog'];

function clipPaths(root, actor) {
  const content = path.join(root, 'public', 'content');
  let entries;
  if (workers.includes(actor)) {
    entries = Object.entries(workerDirectories).map(([name, dir]) => [name, path.join(content, dir, actor, 'walking')]);
  } else if (animals.includes(actor)) {
    entries = [
      ['Walking', path.join(content, 'gpu-walk', actor, 'walking')],
      ['Running', path.join(content, 'gpu-animal-run', actor, 'walking')],
      ...attacks.map(name => [name, path.join(content, 'gpu-animal-attack', actor, name, 'walking')]),
    ];
  } else throw Error('Unknown actor: ' + actor);
  return entries.map(([name, base]) => ({name, json: base + '.json', binary: base + '.bin'}));
}

function readClip(actor, entry) {
  const meta = JSON.parse(fs.readFileSync(entry.json, 'utf8'));
  const raw = fs.readFileSync(entry.binary);
  const layers = meta.exitLayers ?? 1;
  const channels = meta.channels;
  const attachments = meta.attachments ?? [];
  const channel = channels?.[0];
  const bones = channel?.bones;
  const stride = meta.strideFloats;
  const offset = channel?.matrixOffset;
  if (meta.species !== actor || meta.clip !== entry.name || meta.sharedMatrixChannels !== 1 ||
      !Array.isArray(bones) || !bones.length || !Array.isArray(channels) || !channels.length ||
      !Array.isArray(attachments) || !Number.isInteger(meta.frames) || meta.frames < 2 ||
      !Number.isInteger(layers) || ![1, 5].includes(layers) ||
      !Number.isInteger(stride) || !Number.isInteger(offset) || offset < 0 ||
      !Number.isFinite(meta.duration) || meta.duration <= 0 || !Number.isFinite(meta.sampleRate) || meta.sampleRate <= 0 ||
      !Array.isArray(meta.sampleTimes) || meta.sampleTimes.length !== meta.frames ||
      meta.byteLength !== raw.length || raw.length !== layers * meta.frames * stride * 4 ||
      crypto.createHash('sha256').update(raw).digest('hex') !== meta.sha256) {
    throw Error('Invalid baked clip: ' + entry.json);
  }
  const floatCount = (bones.length + attachments.length) * 16;
  if (offset + floatCount > stride || bones.some(name => typeof name !== 'string' || !name) ||
      channels.some(c => !c.name || c.matrixOffset !== offset || JSON.stringify(c.bones) !== JSON.stringify(bones) ||
        !Array.isArray(c.bindMatrix) || c.bindMatrix.length !== 16 ||
        !Array.isArray(c.bindMatrixInverse) || c.bindMatrixInverse.length !== 16 ||
        !c.bindMatrix.every(Number.isFinite) || !c.bindMatrixInverse.every(Number.isFinite)) ||
      attachments.some((a, i) => !a.name || !a.parent || a.matrixOffset !== offset + (bones.length + i) * 16) ||
      meta.sampleTimes.some((t, i, ts) => !Number.isFinite(t) || t < 0 || t >= meta.duration || (i > 0 && t <= ts[i - 1]))) {
    throw Error('Unsupported baked channels: ' + entry.json);
  }
  const matrices = Buffer.alloc(layers * meta.frames * floatCount * 4);
  for (let frame = 0; frame < layers * meta.frames; frame++) {
    const begin = (frame * stride + offset) * 4;
    raw.copy(matrices, frame * floatCount * 4, begin, begin + floatCount * 4);
  }
  for (let i = 0; i < matrices.length; i += 4) {
    if (!Number.isFinite(matrices.readFloatLE(i))) throw Error('Non-finite baked matrix: ' + entry.json);
  }
  return {
    descriptor: {
      name: meta.clip, duration: meta.duration, sampleRate: meta.sampleRate,
      frames: meta.frames, layers, playback: meta.playback ?? 'loop',
      loopPolicy: meta.loopPolicy, sampleTimes: meta.sampleTimes,
      bones, attachments: attachments.map(({name, parent}) => ({name, parent})),
      matrixCount: layers * meta.frames * (bones.length + attachments.length),
    },
    channels: channels.map(({name, bindMatrix, bindMatrixInverse}) => ({name, bindMatrix, bindMatrixInverse})),
    source: meta.source,
    sourceSha256: meta.sourceSha256,
    matrices,
  };
}

module.exports = {workers, animals, workerDirectories, attacks, clipPaths, readClip};\n
