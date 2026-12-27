import {readHoe, createActorView} from './index.mjs';
import {checkHoe} from './hoe-check.mjs';
import {checkSurface} from './surface-check.mjs';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {join} from 'node:path';
import {openRepair, openActorModel, openGuardianFace, createGuardianPlayer, guardianHand} from './index.mjs';
import {createVoicePose} from './actor-voice.mjs';

function deviation(expected, actual, limit, label) {
  assert.equal(actual.length, expected.length);
  let worst = 0;
  for (let i = 0; i < actual.length; i++) worst = Math.max(worst, Math.abs(actual[i] - expected[i]));
  assert(worst <= limit, label + ' deviation ' + worst);
  return worst;
}

async function repair(id, {dir, root, ref, MeshoptDecoder, config}) {
  const bytes = readFileSync(join(root, 'public/content/character-preview', id, 'preview.glb'));
  const model = openActorModel(readFileSync(join(dir, id + '.wga')));
  const bones = model.clips.get('Walk_Skip').bones;
  const dig = await openRepair(bytes, MeshoptDecoder, bones);
  const parts = await readHoe(bytes, MeshoptDecoder);
  assert.equal(parts.length, 4);
  const materials = JSON.parse(
    readFileSync(join(root, 'public/content/character-preview', id, 'webp/materials.gltf'), 'utf8'),
  ).materials;
  for (const part of parts) {
    const original = materials[part.material],
      material = model.materials[part.material];
    assert.equal(material.name, original.name);
    assert.deepEqual(
      material.baseColorFactor,
      original.pbrMetallicRoughness?.baseColorFactor ?? [1, 1, 1, 1],
    );
  }
  const view = createActorView(config);
  const state = {
    elapsed: 1,
    workers: [{id: 'one', profile: id, status: 'acting', x: 1, z: 2, taskId: 'a', actionRemaining: 1}],
    tasks: [{id: 'a', kind: 'repair'}],
  };
  if (model.clips.has('Dig')) {
    view.install(model);
    const packed = view.frame(state).draws[0];
    assert.equal(packed.clip, model.clips.get('Dig'));
    assert.equal(packed.palette.length, 32 * 16);
    assert(!packed.tool && !packed.parts);
    view.install({...model, meshes: model.meshes.filter(m => m.attachment !== 'Repair_Hoe_2')});
    assert.equal(view.frame(state).pending[0].reason, 'repair');
  }
  const clips = new Map(model.clips);
  clips.delete('Dig');
  view.install({...model, clips});
  assert.equal(view.frame(state).pending[0].reason, 'repair');
  view.install(model, {repair: dig, hoe: parts});
  const draw = view.frame(state).draws[0];
  assert(draw.tool && draw.parts === parts);
  const reference = ref.workerPose(state.workers[0], state.tasks[0], 1, config.workers[id]);
  const checkPalette = new Float32Array(draw.palette.length),
    checkTool = new Float32Array(16);
  dig.sample(reference.time, reference.loop, checkPalette, checkTool);
  assert.deepEqual(draw.palette, checkPalette);
  assert.deepEqual(draw.tool, checkTool);
  const loader = new ref.GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  const {scene, animations} = await loader.parseAsync(
    bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length),
    '',
  );
  const original = animations.find((a) => a.name === 'Dig');
  const mixer = new ref.AnimationMixer(scene);
  const action = mixer.clipAction(original);
  action.setLoop(ref.LoopOnce, 1);
  action.clampWhenFinished = true;
  action.play();
  let skeleton;
  scene.traverse((n) => {
    if (n.isSkinnedMesh) skeleton ??= n.skeleton;
  });
  assert.deepEqual(
    skeleton.bones.map((b) => b.name),
    bones,
  );
  const hoe = scene.getObjectByName('Prop_Hoe');
  assert.equal(dig.hasHoe, !!hoe);
  const tool = hoe ? new Float32Array(16) : null;
  const out = new Float32Array(bones.length * 16);
  let worst = 0;
  assert(Math.abs(dig.duration - original.duration) < 1e-5);
  for (const phase of [0, 0.16, 0.51, 0.925, 1]) {
    mixer.setTime(phase * original.duration);
    scene.updateMatrixWorld(true);
    skeleton.update();
    dig.sample(phase * dig.duration, false, out, tool);
    worst = Math.max(worst, deviation(skeleton.boneMatrices, out, 3e-5, id + ' Dig ' + phase));
    checkHoe(parts, hoe, tool);
    if (tool) worst = Math.max(worst, deviation(hoe.matrixWorld.elements, tool, 3e-5, id + ' hoe ' + phase));
  }
  dig.sample(0, true, out, tool);
  const start = out.slice();
  dig.sample(dig.duration, true, out, tool);
  assert.deepEqual(start, out);
  return {worst, hoe: !!hoe};
}

function guide(dir) {
  const json = (path) => JSON.parse(readFileSync(join(dir, path), 'utf8'));
  const bytes = readFileSync(join(dir, 'guardian.wga'));
  const model = openActorModel(bytes),
    clip = model.clips.get('Tutorial_Idle');
  const wgf = readFileSync(join(dir, 'guardian.wgf'));
  const moved = new Uint8Array(wgf.length + 7);
  moved.set(wgf, 7);
  const face = openGuardianFace(moved.subarray(7), {
    model,
    verifiedWgaSha256: createHash('sha256').update(bytes).digest('hex'),
  });
  const tracks = json('../../tutorial/guardian-tracks.json'),
    gestures = json('../../tutorial/gestures.json');
  const player = createGuardianPlayer({model, face, tracks, gestures});
  const rig = createVoicePose(tracks, clip.bones);
  const out = new Float32Array(clip.bones.length * 16);
  const expected = json('../../../../guardian-reference.json');
  assert.equal(expected.length, 6);
  let worst = 0;
  for (const row of expected) {
    rig.sample(
      {
        idleTime: row.visualTime,
        floatTime: row.visualTime,
        mantleTime: row.visualTime,
        clip: row.gesture,
        gestureTime: row.gestureTime,
        gestureWeight: row.weight,
      },
      out,
    );
    worst = Math.max(worst, deviation(row.matrix, out, 1e-5, row.voice));
  }
  const vocal = json('../../../../guardian-face-reference.json').rows;
  assert(vocal.length > 0);
  const frame = {visemes: new Float32Array(9)};
  for (const row of vocal) {
    assert(face.sample(row.id, row.language, row.time, 0, true, false, false, false, frame));
    deviation(row.visemes, frame.visemes, 1e-5, row.id);
  }
  const voice = {
    voiceId: 'ES_01',
    language: 'es',
    generation: 1,
    activeGeneration: 1,
    status: 'playing',
    audible: true,
    playedSeconds: 0.7,
  };
  const source = {voice, visualTime: 3.1, dt: 0.06};
  const base = player.sample(source);
  assert(base.gesture);
  assert([...base.weights.values()].some((v) => v.some((w) => w > 0)));
  const before = base.palette.slice();
  const target = {
    ...source,
    target: {sequence: 1, x: 4, y: 2, z: 5},
    camera: {x: 0, y: 0, z: 0, pitch: 0.7, yaw: 0.3, distance: 25},
    portrait: {x: 30, y: 20, w: 100, h: 160},
    width: 1280,
    height: 720,
    heightAt: () => 1,
  };
  let pointed;
  for (let i = 0; i < 18; i++) pointed = player.sample(target);
  assert.equal(pointed.flight.weight, 1);
  const changed = [];
  for (let i = 0; i < clip.bones.length; i++) {
    if (before.slice(i * 16, i * 16 + 16).some((v, j) => v !== pointed.palette[i * 16 + j])) changed.push(i);
  }
  assert(changed.length > 0 && changed.every((i) => clip.pointing.some((j) => j.index === i)));
  for (const side of ['left', 'right']) {
    const hand = guardianHand(clip, pointed.palette, side, new Float32Array(3));
    assert(hand.every(Number.isFinite));
  }
  const surface = checkSurface({model, face, clip, palette: pointed.palette, weights: pointed.weights});
  const speaking = player.sample({
    ...source,
    voice: {...voice, voiceId: 'EN_01', language: 'en', playedSeconds: 0.41},
  });
  const english = checkSurface({model, face, clip, palette: speaking.palette, weights: speaking.weights});
  player.interrupt();
  const stale = player.sample({...source, voice: {...voice, activeGeneration: 2}});
  assert(!stale.gesture && !stale.flight);
  assert([...stale.weights.values()].every((v) => v.every((w) => w === 0)));
  return {speech: expected.length, visemes: vocal.length, worst, pointing: changed.length, surface, english};
}

export async function checkAdditions(args) {
  for (const id of Object.keys(args.config.workers)) await args.check('Dig ' + id, () => repair(id, args));
  await args.check('speech and pointing', () => guide(args.dir));
}
