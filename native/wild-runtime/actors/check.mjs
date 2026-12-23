import {recoverySamples} from './recovery-samples.mjs';
import {colliderSamples, movingColliders} from './collider-samples.mjs';
import {impulseSamples, geometricImpulses} from './impulse-samples.mjs';
import {massSamples} from './mass-samples.mjs';
import {launchSamples, fittedLaunchSamples} from './launch-samples.mjs';
import {bodySamples} from './body-samples.mjs';
import {ragdollSamples} from './ragdoll-samples.mjs';
import {impactSamples} from './impact-samples.mjs';
import {checkView} from './view-check.mjs';
import {checkResidency} from './residency-check.mjs';
import {createActorView} from './actor-view.mjs';
// Single integration run. The old application is only a development oracle.
// node check.mjs <web source root> <directory containing the WGA files> [native reference JSON]
import assert from 'node:assert/strict';
import {readFileSync, realpathSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {checkPhysics} from './physics-check.mjs';
import {checkGuardian} from './guardian-check.mjs';
import {checkAdditions} from './motion-check.mjs';
import {createPhysicsProjection, createActorProjection, openPhysicalRig, openActorModel} from './index.mjs';
import {prepareAnimalBase, createAnimalBase, createPhysicsPalette, createWalkPlayer} from './index.mjs';
import {createAnimalRoot} from './physics-base-root.mjs';
import {compose} from './actor-rig.mjs';
import {openPhysicsAsset, createPhysicsPlayer, samplePhysicsTrack} from './index.mjs';
import {checkBanks} from './actor-bank-check.mjs';
import {checkPoses} from './actor-poses-check.mjs';

const root = realpathSync(process.argv[2]),
  dir = realpathSync(process.argv[3]);
const tooling = createRequire(join(root, 'package.json'));
const {build, buildSync} = tooling('esbuild');
const MeshoptDecoder = tooling('meshoptimizer/decoder.cjs');
const entry = fileURLToPath(new URL('./index.mjs', import.meta.url));
for (const platform of ['browser', 'node']) {
  const bundle = buildSync({
    entryPoints: [entry],
    platform,
    bundle: true,
    format: 'esm',
    write: false,
    metafile: true,
  });
  for (const [file, info] of Object.entries(bundle.metafile.inputs)) {
    assert(!file.includes('node_modules'), file);
    assert(!info.imports.some((i) => i.external), file);
  }
  console.log(platform, 'standalone bytes', bundle.outputFiles[0].contents.length);
}
const oracle = await build({
  // Expose the private grounding routine only in the in-memory reference bundle.
  plugins: [{
    name: 'ground-reference',
    setup(builder) {
      builder.onLoad({filter: /animal-actions[.]js$/}, ({path}) => {
        if (realpathSync(path) !== realpathSync(join(root, 'src/rendering/animal-actions.js'))) return;
        return {contents: readFileSync(path, 'utf8') + '\nexport {groundAnimal};'};
      });
    },
  }],
  stdin: {
    resolveDir: root,
    contents: `
  export {prepareWarthogHooves, plantWarthogHooves} from './src/rendering/warthog-hooves.js';
  export {balanceLionWalk} from './src/rendering/lion-walk-posture.js';
  export {ATTACK} from './src/simulation/guardian-combat.js';
  export {captureAnimalImpact, restoreAnimalImpact, applyAnimalImpact, impactResponse} from './src/rendering/animal-impact.js';
  export {decodeRecoveryClips} from './src/rendering/recovery-clips.js';
  export {AuthoredBeastRecovery} from './src/rendering/authored-beast-recovery.js';
  export {BeastRagdollBinding} from './src/rendering/beast-ragdoll-binding.js';
  export {RAGDOLL_LINKS, BeastRagdollSolver} from './src/simulation/beast-ragdoll.js';
  export {clone} from 'three/addons/utils/SkeletonUtils.js';
  export {workerPose} from './src/rendering/worker-actions.js';
  export {animalPose, applyAnimalPose, animalGroundSamples, groundAnimal} from './src/rendering/animal-actions.js';
  export {applyConfirmedAnimalPose} from './src/rendering/confirmed-animal-pose.js';
  export {loadWorkerPhysicsRig} from './src/simulation/worker-physics-rig.js';
  export {decodeCharacterPreview} from './src/rendering/decode-character-preview.js';
  export {PROFILES} from './src/simulation/workforce.js';
  export {WORKER_RECOVERY, RECOVERY_EXIT_SECONDS} from './src/simulation/worker-recovery.js';
  export {ANIMAL_ACTIONS} from './src/simulation/animal-actions-data.js';
  export {loadWorkerPhysicsClips} from './src/simulation/worker-physics-clips.js';
  export {poseSkinSampler} from './src/rendering/pose-skin-sampler.js';
  export {Group,Bone,AnimationMixer,LoopOnce,PropertyBinding,InterpolateDiscrete,Vector3,Box3,Quaternion,Matrix4} from 'three';
  export {ACTOR_CONTACT_MASKS} from './src/rendering/actor-contact-masks.js';
  export {isTailContactVertex} from './src/rendering/beast-ground-contact.js';
  export {skinContactIndices,skinContactRepresentatives} from './src/rendering/skin-contact-indices.js';
  export {clearBoxOffset} from './src/rendering/clear-box-offset.js';
  export {BakedSolidContacts} from './src/rendering/baked-solid-contacts.js';
  export {BeastRecoveryExit} from './src/rendering/beast-recovery-exit.js';
  export {BeastRecovery} from './src/rendering/beast-recovery.js';
  export {animalFootSamples,supportAnimalOnTerrain} from './src/rendering/animal-terrain-support.js';
  export {SkinContactBounds} from './src/rendering/skin-contact-bounds.js';
  export {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
`,
  },
  platform: 'node',
  format: 'cjs',
  write: false,
  bundle: true,
  define: {'import.meta.env': '{}', 'import.meta.url': '"file:///oracle.cjs"'},
});
const lib = {};
new Function('module', 'exports', 'require', oracle.outputFiles[0].text)(lib, {}, tooling);
const R = tooling('@dimforge/rapier3d-compat');
await R.init();
const recoveryPath = join(root, 'public/content/guardian/recovery');
const ref = {
  ...lib.exports, R,
  manifest: JSON.parse(readFileSync(join(recoveryPath, 'recovery.json'), 'utf8')),
  bytes: Uint8Array.from(readFileSync(join(recoveryPath, 'recovery.bin'))).buffer,
};
const config = {
  workers: JSON.parse(readFileSync(join(root, 'public/content/worker-actions.json'), 'utf8')),
  animals: ref.ANIMAL_ACTIONS.animals,
  recoveries: ref.WORKER_RECOVERY,
  speeds: Object.fromEntries(ref.PROFILES.map((p) => [p.id, p.speed])),
  exitSeconds: ref.RECOVERY_EXIT_SECONDS,
};

function compareRows() {
  const project = createActorProjection(config);
  const state = {
    elapsed: 4,
    tasks: [{id: 'p', kind: 'initial'}],
    workers: [
      {id: 'w', profile: 'olderMale', status: 'acting', taskId: 'p', x: 1, z: 2, actionRemaining: 7},
      {id: 'h', status: 'home'},
      {id: 'left', status: 'gone'},
    ],
    raid: {
      animals: [
        {id: 'a', species: 'lion', status: 'waiting', x: 3, z: 4},
        {id: 'gone', status: 'gone'},
      ],
    },
  };
  const expected = [
    [
      'w',
      'olderMale',
      'plant',
      1,
      2,
      0,
      ref.workerPose(state.workers[0], state.tasks[0], state.elapsed, config.workers.olderMale).time,
      0,
    ],
    ['a', 'lion', 'walk', 3, 4, 0, 0],
  ];
  assert.deepEqual(project(state), expected);
  const w = state.workers[0];
  Object.assign(w, {fallRemaining: 1, heading: 1, downHeading: 0});
  assert.deepEqual(project(state)[0].slice(2, 6), ['fall', 1, 2, 0]);
  assert.deepEqual(project(structuredClone(state)), project(state));
}

// Exercise the original impact code with a reactive joint and a passive one.
// Keep the captured pose distinct from the pose at the next simulation sample.
function impactReferences(species) {
  const cases = [];
  for (const [heading, radius, intensity] of [[-1.42, 0.4, 2.4], [0.85, 1.2, 0.6], [2.4, 0.7, 1]]) {
    const at = 0.0, x = -7.25, z = 2.5;
    const point = [x - heading, 0.4 + heading, z + radius];
    const direction = [0.36, -0.8, 0.48];
    const xyz = ([x, y, z]) => ({x, y, z});
    const hit = {at, point: xyz(point), direction: xyz(direction), ground: 0.3, intensity};
    const animal = {species, x, z, heading, radius, magicImpact: hit};
    for (const elapsed of [0, 0.012, 0.063, 0.12, 0.159999, 0.16, 0.25, 0.43, 0.85, 1.1]) {
      const model = new ref.Group(), joint = new ref.Bone(), passive = new ref.Bone();
      joint.name = 'Chest';
      passive.name = 'Arm';
      model.add(joint, passive);
      model.rotation.set(0.13, heading, -0.8);
      joint.rotation.set(heading, 0.4, -0.75);
      passive.quaternion.copy(joint.quaternion);
      const data = {model}, captured = joint.quaternion.toArray();
      ref.captureAnimalImpact(data, animal, at);
      joint.rotation.set(-0.2, -heading, elapsed);
      passive.quaternion.copy(joint.quaternion);
      const base = joint.quaternion.toArray(), root = model.quaternion.toArray();
      const response = ref.impactResponse(animal, elapsed);
      ref.applyAnimalImpact(data, animal, elapsed);
      cases.push({
        at, x, z, elapsed, heading, radius, point, direction, ground: hit.ground, intensity, response,
        captured, base, root, joint: joint.quaternion.toArray(), passive: passive.quaternion.toArray(),
        model: model.quaternion.toArray(),
      });
    }
  }
  return cases;
}

function supportReferences(asset, species) {
  const prepared = prepareAnimalBase(asset, species, config.animals, ref.ACTOR_CONTACT_MASKS);
  const player = createAnimalBase(prepared);
  const cases = [];
  for (const status of ['walking', 'entering']) {
    const name = status === 'walking' ? 'Walking' : 'Running';
    for (const slope of [0, 0.41, -0.37]) {
      for (let i = 0; i < 10; ++i) {
        const animal = {species, x: 23.75, z: -6.5, heading: 0.13 + i * 0.51, status};
        const surface = (x, z) => 3.125 + slope * (x - animal.x + 0.5 * (z - animal.z));
        const elapsed = config.animals[species].clips[name].duration * i / 10;
        const {groundLift, terrainLift, palettes} = player.sample(animal, elapsed, surface);
        cases.push({
          status, elapsed, x: animal.x, z: animal.z, yaw: animal.heading, slope, groundLift, terrainLift,
          world: Array.from(palettes[0]),
        });
      }
    }
  }
  const count = (rows) => rows.reduce((sum, row) => sum + row.length, 0);
  return {ground: count(prepared.ground), feet: count(prepared.feet), cases};
}

function walkReferences(asset, species) {
  if (species !== 'lion' && species !== 'warthog') return [];
  const clip = asset.clips.find((c) => c.name === 'Walking');
  const player = createWalkPlayer(asset, species, {hooves: true});
  const skin = createPhysicsPalette(asset);
  return Array.from({length: 40}, (_, i) => {
    const time = clip.duration * i / 40;
    const yaw = i % 2 ? 0.73 : -0.46;
    const c = Math.cos(yaw), s = Math.sin(yaw);
    const root = Float64Array.of(c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1);
    const world = player.sample(clip, time, root);
    return {
      time, yaw,
      world: asset.skeleton.order.map((node) => Array.from(world[node])),
      palette: Array.from(skin.update(world)[0]),
    };
  });
}

// The campaign uses logical durations, which can differ from float clip keys.
function actionReferences(asset, species) {
  const clips = config.animals[species].clips;
  const durations = asset.clips.map(({name}) => clips[name].duration);
  const waypoint = [{x: -3, z: 7}];
  const states = [
    {status: 'waiting'},
    {status: 'waiting', path: [], motionPhase: 0.6},
    {status: 'waiting', path: waypoint},
    {status: 'entering', path: waypoint},
    {status: 'retreating', motionPhase: 0.2},
    {status: 'walking', motionPhase: clips.Walking.duration - 1e-10},
    {status: 'walking', motionPhase: clips.Walking.duration},
    {status: 'walking', motionPhase: clips.Walking.duration + 1e-10},
  ];
  const attacks = Object.keys(clips).filter((name) => !['Running', 'Walking', 'restpose'].includes(name));
  assert.equal(attacks.length, 4);
  for (const animation of attacks) {
    const {duration} = clips[animation];
    const hit = {status: 'attacking', animation, attackId: species + '/' + animation};
    states.push(
      {...hit, attackRemaining: duration + 0.1},
      {...hit, attackRemaining: duration / 2},
      {...hit, attackRemaining: 0},
      {...hit, attackDuration: duration + 0.5, attackRemaining: 0.1},
    );
  }
  const parent = createAnimalRoot();
  const cases = states.map((state, index) => {
    const animal = {species, x: 2, z: -1, heading: -0.37, ...state};
    const elapsed = 3.75 + index / 60;
    const y = 0.25 + 0.05 * index;
    return {
      animal, elapsed, y,
      expected: ref.animalPose(animal, elapsed),
      matrix: Array.from(parent.update(animal, () => y)),
    };
  });
  return {durations, cases};
}

// All glTF channels must have a destination. Keep the TRS signs when a
// quaternion and its negation describe the same rotation.
function clipReferences(asset, bones, player, renderPose) {
  const rest = bones.map((node) => Array.from(asset.skeleton.nodes[node].rest));
  const index = new Map(bones.map((node, i) => [node, i]));
  const matrix = new Float64Array(16);
  const values = new Float32Array(4);
  return asset.clips.map((clip) => {
    const tracks = clip.tracks.map(({node, path, step, times, values}) => {
      assert(index.has(node), clip.name + ' targets a non-bone node ' + node);
      return {bone: index.get(node), path, step, times: Array.from(times), values: Array.from(values)};
    });
    const samples = [0, 0.21, 0.58, 1, 1.1].map((phase) => {
      const time = phase * clip.duration;
      const pose = rest.map((t) => t.slice());
      player.sample(clip, time);
      for (const track of clip.tracks) {
        samplePhysicsTrack(track, Math.min(time, clip.duration), values);
        const dst = pose[index.get(track.node)];
        const offset = {translation: 0, rotation: 3, scale: 7}[track.path];
        for (let k = 0; k < (offset === 3 ? 4 : 3); ++k) dst[offset + k] = values[k];
      }
      for (const [i, node] of bones.entries()) {
        compose(matrix, pose[i]);
        assert.deepEqual(matrix, player.local[node]);
      }
      return {time, bones: pose, ...renderPose(pose, phase)};
    });
    return {name: clip.name, rest, tracks, samples};
  });
}

// Optional offline comparison for wild-animation-test. Nothing is sent to the game.
const references = [];
async function exportRig(species, bytes, parent, base, skin, pose, names) {
  const asset = await openPhysicsAsset(bytes, MeshoptDecoder);
  const {order, nodes, skins} = asset.skeleton;
  const joints = new Set(skins.flatMap((s) => s.joints));
  const bones = order.filter((id) => joints.has(id));
  assert.deepEqual(skins[0].joints.map((id) => nodes[id].name), names);
  assert.deepEqual(pose.bones.slice(0, bones.length).map((b) => b.name), bones.map((id) => nodes[id].name));
  const samples = [];
  function palette(input) {
    ref.applyConfirmedAnimalPose(parent, base, {...input, root: [0, 0, 0, ...input.root.slice(3)]});
    skin.update();
    return Array.from(skin.boneMatrices);
  }
  function record(input) {
    samples.push({
      root: input.root, model: input.model,
      bones: input.bones.slice(0, bones.length).map((b) => b.transform),
      expected: palette(input),
    });
  }
  record(pose);
  const player = createPhysicsPlayer(asset);
  const clip = asset.clips.find((c) => c.name === 'Running');
  for (const [phase, yaw] of [[0.21, 0.73], [0.58, -0.48]]) {
    player.sample(clip, phase * clip.duration);
    const group = new ref.Group();
    record({
      ...pose,
      root: [3, 4, -5, 0, Math.sin(yaw / 2), 0, Math.cos(yaw / 2), 1, 1, 1],
      model: [0, 0, 0, 0, 0, 0, 1, 1, 1, 1],
      bones: bones.map((id) => {
        group.matrix.fromArray(player.local[id]).decompose(group.position, group.quaternion, group.scale);
        const transform = [...group.position.toArray(), ...group.quaternion.toArray(), ...group.scale.toArray()];
        return {name: nodes[id].name, transform};
      }),
    });
  }
  const clips = clipReferences(asset, bones, player, (transforms, phase) => {
    const halfYaw = phase - 0.3;
    const root = [phase * 10, 4, -5, 0, Math.sin(halfYaw), 0, Math.cos(halfYaw), 1, 1, 1];
    const model = [0, phase * 0.1, 0, 0, 0, 0, 1, 1, 1, 1];
    const input = {
      ...pose, root, model,
      bones: bones.map((node, i) => ({name: nodes[node].name, transform: transforms[i]})),
    };
    return {root, model, expected: palette(input)};
  });
  const fitted = fittedLaunchSamples(asset, species, config, ref);
  fitted.masses = massSamples(fitted, ref);
  fitted.impulses = impulseSamples(fitted, ref);
  fitted.geometryImpulses = geometricImpulses(fitted);
  references.push({
    species, samples, clips,
    actions: actionReferences(asset, species),
    walk: walkReferences(asset, species),
    recovery: recoverySamples(asset, {...ref, species}),
    support: supportReferences(asset, species),
    ragdoll: ragdollSamples(asset, ref),
    bodies: bodySamples(asset, ref),
    launch: launchSamples(asset, ref),
    fitted,
    colliders: colliderSamples(asset, species, config, ref),
    moving: movingColliders(asset, species, config, ref),
    impacts: impactReferences(species),
    impactPoses: impactSamples(asset, species, config, ref),
    boneNames: bones.map((node) => nodes[node].name),
    nodes: order.map((id) => ({
      parent: order.indexOf(nodes[id].parent), bone: joints.has(id), local: Array.from(nodes[id].local),
    })),
    joints: skins[0].joints.map((id, i) => ({
      node: order.indexOf(id),
      inverse: Array.from(skins[0].inverseBindMatrices.subarray(i * 16, (i + 1) * 16)),
    })),
  });
}

async function compareRig(species) {
  const bytes = readFileSync(join(root, 'public/content/character-preview', species, 'preview.glb'));
  const rig = await openPhysicalRig(bytes, MeshoptDecoder);
  const model = openActorModel(readFileSync(join(dir, species + '.wga')));
  const glb = await ref.decodeCharacterPreview(bytes);
  const view = new DataView(glb.buffer, glb.byteOffset, glb.byteLength);
  const size = view.getUint32(12, true);
  const document = JSON.parse(new TextDecoder().decode(glb.subarray(20, 20 + size)));
  const base = await ref.loadWorkerPhysicsRig(species, {view, document, binOffset: 28 + size});
  await checkPhysics({species,bytes,decoder:MeshoptDecoder,glb:{view,document,binOffset:28+size},base,ref});
  const parent = new ref.Group();
  parent.add(base);
  const bones = [];
  let skeleton;
  base.traverse((node) => {
    if (node.isSkinnedMesh) skeleton ??= node.skeleton;
    if (node.isBone)
      bones.push({
        name: node.name,
        transform: [...node.position.toArray(), ...node.quaternion.toArray(), ...node.scale.toArray()],
      });
  });
  assert.deepEqual(
    rig.names,
    skeleton.bones.map((b) => b.name),
  );
  for (const clip of model.clips.values()) assert.deepEqual(rig.names, clip.bones);
  const identity = [0, 0, 0, 0, 0, 0, 1, 1, 1, 1];
  const pose = {actorId: 'a', active: true, root: [...identity], model: [...identity], bones};
  let worst = 0;
  function compare() {
    const out = new Float32Array(skeleton.boneMatrices.length).fill(NaN);
    ref.applyConfirmedAnimalPose(parent, base, {...pose, root: [0, 0, 0, ...pose.root.slice(3)]});
    skeleton.update();
    rig.write(pose, out);
    for (let i = 0; i < out.length; i++) worst = Math.max(worst, Math.abs(out[i] - skeleton.boneMatrices[i]));
    assert(worst < 2e-5, species + ' deviation ' + worst);
    return out;
  }
  const first = compare(),
    original = first.slice();
  pose.root = [3, 4, 5, 0, Math.sin(0.36), 0, Math.cos(0.36), 1, 1, 1];
  pose.model = [0.12, 0.33, -0.1, 0, 0, 0, 1, 0.95, 1.1, 0.98];
  bones[2].transform.splice(3, 4, Math.sin(0.25), 0, 0, Math.cos(0.25));
  for (const name of ['LeftToeBase', 'RightToeBase']) {
    if (!rig.names.includes(name)) bones.push({name, transform: [...identity]});
  }
  const second = compare();
  if (process.argv[4]) await exportRig(species, bytes, parent, base, skeleton, pose, rig.names);
  const physical = createPhysicsProjection();
  const b = {...pose, actorId: 'b', root: identity};
  const reply = {physicsPoses: [pose, b]};
  const state = {
    raid: {
      animals: [
        {id: 'a', species},
        {id: 'b', species},
      ],
    },
  };
  assert.deepEqual(physical.project(reply, state), {
    rows: [],
    pending: [
      {actorId: 'a', species},
      {actorId: 'b', species},
    ],
  });
  physical.register(species, rig);
  const {rows, pending} = physical.project(reply, state);
  assert.deepEqual(pending, []);
  assert.equal(rows.length, 2);
  assert.deepEqual(rows[0], ['a', 3, 4, 5, Array.from(second)]);
  assert.deepEqual(rows[1].slice(0, 4), ['b', 0, 0, 0]);
  assert.notDeepEqual(rows[0][4], rows[1][4]);
  assert.throws(() => physical.project({physicsPoses: [pose, pose]}, state));
  const viewer = createActorView(config);
  viewer.install(model);
  const waiting = viewer.frame(state, reply);
  assert.equal(waiting.draws.length, 0);
  assert.equal(waiting.pending.length, 2);
  viewer.install(model, {rig});
  const result = viewer.frame(state, reply);
  assert.deepEqual(result.pending, []);
  assert.equal(result.draws.length, 2);
  for (const [i, d] of result.draws.entries()) {
    assert.deepEqual([d.id, d.x, d.y, d.z, d.yaw], [...rows[i].slice(0, 4), 0]);
    assert.deepEqual(Array.from(d.palette), rows[i][4]);
  }
  assert.notEqual(result.draws[0].palette.buffer, result.draws[1].palette.buffer);
  const again = viewer.frame(state, reply);
  assert.equal(again.draws[0].palette, result.draws[0].palette);
  state.raid.animals[1].status = 'gone';
  assert.equal(viewer.frame(state, reply).draws.length, 1);
  viewer.release(species);
  assert.equal(viewer.frame(state, reply).draws.length, 0);
  assert.deepEqual(physical.project(reply, state).rows, [rows[0]]);
  physical.release(species);
  assert.deepEqual(physical.project({physicsPose: pose}, state), {
    rows: [],
    pending: [{actorId: 'a', species}],
  });

  assert.notDeepEqual(first, second);
  assert.deepEqual(first, original);
  const bad = structuredClone(pose);
  bad.bones[0].name = 'other';
  assert.throws(() => rig.write(bad, second));
  bad.bones[0].name = bones[0].name;
  bad.bones[0].transform[0] = NaN;
  assert.throws(() => rig.write(bad, second));
  assert.throws(() => rig.write(pose, second.subarray(1)));
  assert.deepEqual(first, original);
  console.log(species, 'bones', rig.names.length, 'max deviation', worst);
}

const errors = [];
async function check(name, run) {
  try {
    const result = await run();
    console.log('PASS', name, result ?? '');
  } catch (error) {
    console.error(name, error);
    errors.push(name);
  }
}
await check('projection', compareRows);
await check('poses', () => checkPoses(config, ref));
await check('WGA', () => checkBanks(dir));
for (const id of Object.keys(config.animals)) await check(id, () => compareRig(id));
await check('actor view', () => checkView(dir, config));
await check('late resources', () => checkResidency(dir, config));
await check('guardian', () => checkGuardian(dir));
await checkAdditions({root, dir, ref, config, MeshoptDecoder, check});
assert.deepEqual(errors, []);
if (process.argv[4]) writeFileSync(process.argv[4], JSON.stringify(references));
