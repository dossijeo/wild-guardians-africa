import test from 'node:test';
import assert from 'node:assert/strict';
import {Bone, Group, PerspectiveCamera, Scene} from 'three';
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
