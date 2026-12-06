import test from 'node:test';
import assert from 'node:assert/strict';
import {Bone, Color, Group, LinearSRGBColorSpace, PerspectiveCamera, Scene, SRGBColorSpace} from 'three';
import {createWebGpuGuardianAttack} from '../src/rendering/webgpu-guardian-attack.js';
import {spellWindBinding} from '../src/rendering/guardian-spell-wind.js';

test('confirmed awakening follows a camera orbit at fixed age with the authored mantle motion', async () => {
  const origin = {x: 4, y: 1, z: -6}, target = {x: 6, y: 0, z: -3};
  const state = {elapsed: 0, day: 1, time: 100, events: [], plants: [{id: 'p', alive: true}]};
  const model = new Group(), mantle = new Bone();
  mantle.name = 'MantleFL2';
  model.add(mantle);
  const scene = new Scene(), camera = new PerspectiveCamera();
  const visual = createWebGpuGuardianAttack({scene, state, renderer: {backend: {isWebGPUBackend: true}},
    clock: () => 0, loadModel: async () => ({scene: model, animations: []})});
  try {
    await visual.prepare({awakening: true});
    assert.ok(visual.beginAwakening({kind: 'bless', id: 'b', targetId: 'p', selection: {origin, contact: target}}));
    state.plants[0].blessing = {at: 0};
    state.events.push({id: 'e', commandId: 'b', type: 'BlessingApplied', targetId: 'p', presentation: {elapsed: 0}});
    visual.sync();
    state.elapsed = 1;
    const phase = spellWindBinding(mantle).phase;
    for (const [dx, dz] of [[5, 0], [-4, -4], [0, 7], [5, 0]]) {
      camera.position.set(origin.x + dx, 5, origin.z + dz);
      visual.tick(camera);
      assert.equal(visual.status().active.provisional, false);
      assert.ok(Math.abs(model.parent.rotation.y - Math.atan2(dx, dz)) < 1e-8);
      assert.ok(Math.abs(mantle.rotation.z - .08 * Math.sin(5 - phase)) < 1e-8);
      assert.ok(Math.abs(mantle.rotation.x - .10 * Math.sin(4 - phase)) < 1e-8);
    }
  } finally { visual.dispose(); }
});

test('awakening keeps the admitted crop height for the leaf orbit and impact after recovery', async () => {
  const plant = {id: 'p', alive: true, species: 'sorgo', growth: 321};
  const state = {elapsed: 0, events: [], plants: [plant], structures: [], time: 100};
  const command = {id: 'b', kind: 'bless', targetId: plant.id,
    selection: {origin: {x: 2, y: 3, z: 0}, contact: {x: 0, y: 0, z: 0}}};
  const camera = new PerspectiveCamera();
  let height = NaN;
  const samples = [];
  function make() {
    const scene = new Scene();
    const visual = createWebGpuGuardianAttack({scene, state, renderer: {backend: {isWebGPUBackend: true}},
      clock: () => 0, loadModel: async () => ({scene: new Group(), animations: []}),
      sampleCropHeight(species, growth) { samples.push([species, growth]); return height; }});
    let impact;
    scene.traverse(object => { if (object.geometry?.type === 'TorusGeometry') impact = object; });
    return {visual, impact};
  }
  const first = make(), second = make();
  try {
    await first.visual.prepare({awakening: true});
    first.visual.beginAwakening(command);
    plant.blessing = {at: 0};
    state.events.push({id: 'e', commandId: 'b', targetId: plant.id, type: 'BlessingApplied', presentation: {elapsed: 0}});
    first.visual.sync();
    height = 1.975415;
    state.elapsed = 2.05;
    first.visual.tick(camera);
    assert.ok(first.impact.visible);
    assert.equal(first.impact.scale.x, height * .6);
    assert.deepEqual(samples.at(-1), ['sorgo', 321]);
    const checkpoint = first.visual.exportRecoveryCheckpoint(4);
    height = NaN;
    const sampled = samples.length;
    assert.throws(() => second.visual.restoreRecoveryCheckpoint({
      ...checkpoint, active: {...checkpoint.active, ritualHeight: NaN}
    }, 4), /Invalid guardian checkpoint gesture/);
    second.visual.restoreRecoveryCheckpoint(checkpoint, 4);
    await second.visual.prepare({awakening: true});
    second.visual.tick(camera);
    assert.ok(second.impact.visible);
    assert.equal(second.impact.scale.x, first.impact.scale.x);
    assert.equal(samples.length, sampled);
  } finally { first.visual.dispose(); second.visual.dispose(); }
});


for (const outputColorSpace of [LinearSRGBColorSpace, SRGBColorSpace]) {
  test('awakening leaf tint reaches the canvas once for ' + outputColorSpace, async () => {
    const scene = new Scene();
    const visual = createWebGpuGuardianAttack({
      scene, state: {elapsed: 0, events: [], plants: [], structures: [], time: 400},
      renderer: {backend: {isWebGPUBackend: true}, outputColorSpace},
      loadModel: async () => ({scene: new Group(), animations: []})
    });
    try {
      await visual.prepare({awakening: true});
      let leaves;
      scene.traverse(mesh => { if (mesh.isInstancedMesh && mesh.count === 48) leaves = mesh; });
      const displayed = leaves.material.color.clone();
      if (outputColorSpace === SRGBColorSpace) displayed.convertLinearToSRGB();
      const authored = new Color(0x38ffd1).convertLinearToSRGB();
      assert.deepEqual(displayed.toArray(), authored.toArray());
    } finally { visual.dispose(); }
  });
}
