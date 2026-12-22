import assert from 'node:assert/strict';

// Test-only comparison: cloned geometry prevents the original fit cache and
// authored contact masks from contaminating the caller's reference rig.
export function checkColliders({
  asset,
  base,
  original,
  ref,
  species,
  createPhysicsPlayer,
  createPhysicsPalette,
  prepareAnimalBase,
  createColliderFit,
}) {
  assert.ok(asset?.skeleton?.order && asset?.clips?.length && base && !base.parent);
  assert.ok(ref?.ANIMAL_ACTIONS?.animals?.[species] && ref.ACTOR_CONTACT_MASKS);
  assert.ok(Array.isArray(ref.RAGDOLL_LINKS) && ref.RAGDOLL_LINKS.length === 14);
  for (const name of ['BeastRagdollBinding', 'Group', 'AnimationMixer', 'clone'])
    assert.equal(typeof ref[name], 'function', `missing reference ${name}`);
  for (const fn of [createPhysicsPlayer, createPhysicsPalette, prepareAnimalBase, createColliderFit])
    assert.equal(typeof fn, 'function');
  const clip = asset.clips.find((c) => c.name === 'Running');
  const matches = original.filter((c) => c.name === 'Running');
  assert.ok(clip && clip.duration > 0 && matches.length === 1, 'real Running clip required');
  assert.ok(Math.abs(clip.duration - matches[0].duration) < 1e-5, 'clip duration');
  const prepared = prepareAnimalBase(asset, species, ref.ANIMAL_ACTIONS.animals, ref.ACTOR_CONTACT_MASKS);
  const player = createPhysicsPlayer(asset),
    palette = createPhysicsPalette(asset);
  const rest = player.sample(null, 0).map((m) => m.slice());
  const fit = createColliderFit(prepared, ref.RAGDOLL_LINKS, rest);
  assert.equal(typeof fit?.fit, 'function');
  const model = ref.clone(base),
    root = new ref.Group(),
    geometries = [];
  assert.ok(model && model !== base && !model.parent, 'isolated skeletal clone');
  model.traverse((n) => {
    if (!n.isSkinnedMesh) return;
    assert.ok(n.geometry && typeof n.geometry.clone === 'function');
    n.geometry = n.geometry.clone();
    geometries.push(n.geometry);
  });
  assert.ok(geometries.length, 'reference has meshes');
  const tolerance = 1e-5,
    stats = {species, passes: 0, links: 0, hullValues: 0, maxDelta: 0, tolerance};
  let mixer;
  const near = (a, b, label) => {
    assert.ok(Number.isFinite(a) && Number.isFinite(b), `${label}: nonfinite`);
    const d = Math.abs(a - b);
    stats.maxDelta = Math.max(stats.maxDelta, d);
    assert.ok(d <= tolerance, `${label}: ${a} vs ${b}, delta ${d}; hull mismatch can indicate a vertex tie`);
  };
  try {
    root.add(model);
    model.userData.beastSpecies = species;
    root.updateMatrixWorld(true);
    const binding = new ref.BeastRagdollBinding(model, {species});
    mixer = new ref.AnimationMixer(model);
    const action = mixer.clipAction(matches[0]);
    action.setLoop(ref.LoopOnce, 1);
    action.clampWhenFinished = true;
    function compare(world, recompute, label, instance = fit) {
      root.updateMatrixWorld(true);
      binding.capture();
      const expected = binding.colliders({refit: recompute});
      const actual = instance.fit(world, palette.update(world), {refit: recompute});
      assert.ok(
        Array.isArray(actual) && actual.length === 14 && expected.length === 14,
        `${label}: fit count`,
      );
      for (let i = 0; i < 14; i++) {
        const a = actual[i],
          b = expected[i];
        if (b === null) {
          assert.equal(a, null, `${label}: missing fit ${i}`);
          continue;
        }
        assert.ok(a && typeof a === 'object', `${label}: missing fit ${i}`);
        assert.deepEqual(Object.keys(a).sort(), Object.keys(b).sort(), `${label}: fields ${i}`);
        assert.equal(a.samples, b.samples, `${label}: sample count ${i}`);
        near(a.radius, b.radius, `${label} ${i}: radius`);
        near(a.halfHeight, b.halfHeight, `${label} ${i}: halfHeight`);
        for (const axis of ['x', 'y', 'z'])
          near(a.offset[axis], b.offset[axis], `${label} ${i}: offset.${axis}`);
        assert.ok(a.hull && b.hull && a.hull.length === b.hull.length, `${label} ${i}: hull length`);
        for (let k = 0; k < b.hull.length; k++) near(a.hull[k], b.hull[k], `${label} ${i}: hull[${k}]`);
        stats.hullValues += b.hull.length;
        stats.links++;
      }
      stats.passes++;
    }
    compare(player.sample(null, 0), false, 'rest first fit');
    root.position.set(13.25, 2.1, -7.75);
    root.rotation.y = 0.73;
    root.updateMatrixWorld(true);
    const worldRoot = Float64Array.from(root.matrixWorld.elements),
      time = clip.duration * 0.43;
    action.reset().setLoop(ref.LoopOnce, 1);
    action.clampWhenFinished = true;
    action.play();
    mixer.setTime(time);
    root.updateMatrixWorld(true);
    compare(player.sample(clip, time, worldRoot), true, 'Running refit');
    compare(player.sample(clip, time, worldRoot), false, 'Running cached');
    // A second instance shares the reduced selection, including after a full refit.
    const peer = createColliderFit(prepared, ref.RAGDOLL_LINKS, rest);
    compare(player.sample(clip, time, worldRoot), false, 'Running shared selection', peer);
    assert.ok(stats.links > 0 && stats.hullValues > 0, 'nonempty fitted hulls');
  } finally {
    if (mixer) {
      mixer.stopAllAction();
      mixer.uncacheRoot(model);
    }
    root.remove(model);
    for (const geometry of geometries) geometry.dispose();
  }
  return stats;
}
