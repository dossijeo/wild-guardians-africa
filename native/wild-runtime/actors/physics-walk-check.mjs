import assert from 'node:assert/strict';

// Test-only comparison against fresh Three walking poses. No shared runtime state.
export function checkWalk({asset, base, original, ref, species, mapping, createWalkPlayer}) {
  assert.ok(base && !base.parent, 'reference rig must start detached');
  assert.ok(asset?.skeleton?.order && asset?.clips?.length && Array.isArray(mapping));
  for (const name of [
    'prepareWarthogHooves',
    'plantWarthogHooves',
    'balanceLionWalk',
    'AnimationMixer',
    'Group',
  ])
    assert.equal(typeof ref?.[name], 'function', `missing reference ${name}`);
  assert.equal(typeof createWalkPlayer, 'function');
  const clip = asset.clips.find((c) => c.name === 'Walking');
  const matches = original.filter((c) => c.name === 'Walking');
  assert.ok(clip && clip.duration > 0 && matches.length === 1, 'real Walking clip required');
  assert.ok(Math.abs(clip.duration - matches[0].duration) < 1e-5, 'clip duration');
  const nodes = [];
  base.traverse((n) => {
    if (n !== base && !n.isSkinnedMesh) nodes.push(n);
  });
  assert.equal(nodes.length, asset.skeleton.order.length);
  const byIndex = new Map(nodes.map((n, i) => [asset.skeleton.order[i], n]));
  const saved = [];
  base.traverse((n) =>
    saved.push({
      node: n,
      name: n.name,
      position: n.position.clone(),
      quaternion: n.quaternion.clone(),
      scale: n.scale.clone(),
      matrix: n.matrix.clone(),
      auto: n.matrixAutoUpdate,
    }),
  );
  const hadSpecies = Object.prototype.hasOwnProperty.call(base.userData, 'beastSpecies'),
    oldSpecies = base.userData.beastSpecies;
  const restore = () => {
    for (const s of saved) {
      s.node.name = s.name;
      s.node.position.copy(s.position);
      s.node.quaternion.copy(s.quaternion);
      s.node.scale.copy(s.scale);
      s.node.matrix.copy(s.matrix);
      s.node.matrixAutoUpdate = s.auto;
      if (s.auto) s.node.updateMatrix();
    }
  };
  const root = new ref.Group(),
    wrapper = new ref.Group();
  let mixer = null;
  const stats = {
    species,
    phases: 0,
    nodeValues: 0,
    maxDelta: 0,
    maxCorrection: 0,
    hoofSamples: 0,
    tolerance: 1e-5,
  };
  const near = (a, b, label) => {
    assert.ok(Number.isFinite(a) && Number.isFinite(b), `${label}: nonfinite`);
    const d = Math.abs(a - b);
    stats.maxDelta = Math.max(stats.maxDelta, d);
    stats.nodeValues++;
    assert.ok(d <= stats.tolerance, `${label}: delta ${d}`);
  };
  try {
    root.position.set(13.25, 2.1, -7.75);
    root.rotation.y = 0.73;
    root.add(wrapper);
    wrapper.add(base);
    base.userData.beastSpecies = species;
    root.updateMatrixWorld(true);
    const matrix = Float64Array.from(root.matrixWorld.elements);
    const regular = createWalkPlayer(asset, species);
    if (species === 'warthog') {
      assert.ok(!base.getObjectByName('Mesh_0_1')?.isSkinnedMesh, 'worker hoof binding changed');
      ref.prepareWarthogHooves(wrapper);
    }
    const hoof = species === 'warthog' ? createWalkPlayer(asset, species, {hooves: true}) : null;
    assert.equal(typeof regular?.sample, 'function');
    if (hoof) assert.equal(typeof hoof.sample, 'function');
    function compare(world, label) {
      for (const id of asset.skeleton.order) {
        const node = byIndex.get(id),
          actual = world[id];
        assert.ok(node && actual?.length === 16, `${label}: missing node ${id}`);
        for (let k = 0; k < 16; k++)
          near(actual[k], node.matrixWorld.elements[k], `${label} node ${id}/${k}`);
      }
    }
    function sample(player, time, withHooves) {
      restore();
      base.userData.beastSpecies = species;
      mixer = new ref.AnimationMixer(base);
      const action = mixer.clipAction(matches[0]);
      action.setLoop(ref.LoopOnce, 1);
      action.clampWhenFinished = true;
      action.play();
      mixer.setTime(time);
      root.updateMatrixWorld(true);
      const before = asset.skeleton.order.map((id) => byIndex.get(id).matrixWorld.elements.slice());
      if (withHooves) ref.plantWarthogHooves(wrapper);
      else {
        if (species === 'warthog') ref.plantWarthogHooves(wrapper);
        ref.balanceLionWalk(base);
      }
      root.updateMatrixWorld(true);
      if (withHooves || species === 'lion') {
        let d = 0;
        asset.skeleton.order.forEach((id, i) => {
          const after = byIndex.get(id).matrixWorld.elements;
          for (let k = 0; k < 16; k++) d = Math.max(d, Math.abs(before[i][k] - after[k]));
        });
        stats.maxCorrection = Math.max(stats.maxCorrection, d);
        if (withHooves) stats.hoofSamples++;
      }
      compare(player.sample(clip, time, matrix), `${withHooves ? 'hooves' : 'regular'} ${time}`);
      mixer.stopAllAction();
      mixer.uncacheRoot(base);
      mixer = null;
      stats.phases++;
    }
    const phases = Array.from({length: 17}, (_, i) => i / 16).concat([0.43, 0.43, 0.16]);
    for (const phase of phases) sample(regular, phase * clip.duration, false);
    if (species === 'lion') assert.ok(stats.maxCorrection > 1e-7, 'lion correction must move the spine');
    restore();
    root.updateMatrixWorld(true);
    compare(regular.sample(null, 0, matrix), 'regular rest');
    if (hoof) {
      restore();
      root.updateMatrixWorld(true);
      const candidates = mapping.filter(
        (mesh) =>
          mesh?.isSkinnedMesh &&
          mesh.parent?.name === 'Mesh_0' &&
          mesh.geometry.attributes.position.count === 16800,
      );
      assert.equal(candidates.length, 1, 'unique authored hoof mesh');
      candidates[0].name = 'Mesh_0_1';
      // Cache is attached to temporary wrapper, so the caller's base is not registered.
      ref.prepareWarthogHooves(wrapper);
      for (const phase of phases) sample(hoof, phase * clip.duration, true);
      assert.ok(stats.maxCorrection > 1e-7, 'hoof reference correction must actually move a node');
      restore();
      root.updateMatrixWorld(true);
      compare(hoof.sample(null, 0, matrix), 'hoof rest');
    }
    // Sampling from a previous output matrix must snapshot the root before it changes.
    const active = hoof ?? regular;
    const target =
      asset.skeleton.order.find((id) => asset.skeleton.nodes[id].name === (hoof ? 'LeftFoot' : 'Spine1')) ??
      asset.skeleton.order[0];
    const previous = active.sample(clip, 0.5 * clip.duration, matrix)[target];
    const savedRoot = previous.slice();
    const current = active.sample(null, 0, previous);
    const fresh = createWalkPlayer(asset, species).sample(null, 0, savedRoot);
    for (const id of asset.skeleton.order)
      assert.deepEqual(current[id], fresh[id], 'root alias or residual posture');
  } finally {
    if (mixer) {
      mixer.stopAllAction();
      mixer.uncacheRoot(base);
    }
    wrapper.remove(base);
    root.remove(wrapper);
    restore();
    if (hadSpecies) base.userData.beastSpecies = oldSpecies;
    else delete base.userData.beastSpecies;
    base.updateMatrixWorld(true);
  }
  assert.ok(stats.phases && stats.nodeValues);
  return stats;
}
