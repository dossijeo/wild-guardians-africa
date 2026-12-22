import assert from 'node:assert/strict';

// Persistent Worker-equivalent rig, ordinary impact only (no fall/recovery).
export function checkImpact({asset, base, original, ref, species, prepareAnimalBase, createAnimalBase}) {
  assert.ok(base && !base.parent && asset?.skeleton?.order && asset?.meshes?.length);
  assert.ok(
    ref?.ANIMAL_ACTIONS?.animals?.[species] && ref.ATTACK?.profiles?.[species] && ref.ACTOR_CONTACT_MASKS,
  );
  for (const name of [
    'applyAnimalPose',
    'animalGroundSamples',
    'supportAnimalOnTerrain',
    'captureAnimalImpact',
    'restoreAnimalImpact',
    'applyAnimalImpact',
    'impactResponse',
    'AnimationMixer',
    'Group',
  ])
    assert.equal(typeof ref[name], 'function', `missing reference ${name}`);
  const nodes = [];
  base.traverse((n) => {
    if (n !== base && !n.isSkinnedMesh) nodes.push(n);
  });
  assert.equal(nodes.length, asset.skeleton.order.length);
  const byIndex = new Map(nodes.map((n, i) => [asset.skeleton.order[i], n]));
  const bySkin = new Map(),
    partCount = new Map();
  for (const mesh of asset.meshes) {
    const parent = byIndex.get(mesh.node),
      part = partCount.get(mesh.node) ?? 0;
    assert.ok(parent);
    partCount.set(mesh.node, part + 1);
    const item = parent.children.filter((n) => n.isSkinnedMesh)[part];
    assert.ok(item);
    if (!bySkin.has(mesh.skin)) bySkin.set(mesh.skin, item.skeleton);
  }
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
  const prepared = prepareAnimalBase(asset, species, ref.ANIMAL_ACTIONS.animals, ref.ACTOR_CONTACT_MASKS);
  const player = createAnimalBase(prepared, {profiles: ref.ATTACK.profiles});
  const clean = createAnimalBase(prepared, {profiles: ref.ATTACK.profiles});
  assert.notEqual(player, clean);
  const surface = (x, z) => 1.4 + 0.025 * x - 0.035 * z,
    root = new ref.Group();
  const stats = {
    species,
    steps: 0,
    nodes: 0,
    paletteValues: 0,
    maxNode: 0,
    maxPalette: 0,
    maxRoot: 0,
    maxGround: 0,
    maxTerrain: 0,
    maxReaction: 0,
    maxResidue: 0,
    tolerance: 1e-5,
  };
  const near = (a, b, key, label) => {
    assert.ok(Number.isFinite(a) && Number.isFinite(b), `${label}: nonfinite`);
    const delta = Math.abs(a - b);
    stats[key] = Math.max(stats[key], delta);
    assert.ok(delta <= stats.tolerance, `${label}: ${a} vs ${b}, delta ${delta}`);
  };
  let mixer;
  try {
    root.add(base);
    base.userData.beastSpecies = species;
    base.scale.set(1, 1, 1);
    mixer = new ref.AnimationMixer(base);
    const rig = {
      model: base,
      mixer,
      clips: original,
      cachedSkinning: 2,
      groundSamples: ref.animalGroundSamples(base),
    };
    const impact = (at, direction) => ({
      at,
      impactAt: at,
      point: {x: 4.38, y: 2.05, z: -2.76},
      direction,
      origin: {x: 0, y: 3, z: -5},
      ground: 1.55,
      intensity: 1.3,
    });
    const hit = impact(10.1, {x: 0.7, y: -0.25, z: 0.4}),
      second = impact(11.5, {x: -0.4, y: -0.3, z: 0.8});
    second.at = 11.35;
    const steps = [
      {at: 10, hit: null},
      {at: 10.1, hit},
      {at: 10.17, hit},
      {at: 10.26, hit},
      {at: 10.5, hit},
      {at: 11.21, hit},
      {at: 11.4, hit: second},
      {at: 11.5, hit: second},
      {at: 11.57, hit: second},
      {at: 12.61, hit: second},
    ];
    for (const step of steps) {
      const animal = {
        id: 'impact-check',
        species,
        status: 'entering',
        x: 4,
        z: -3,
        heading: 0.63,
        radius: 0.8,
        motionPhase: (step.at - 10) * 0.7,
        ...(step.hit ? {magicImpact: step.hit} : {}),
      };
      const before = JSON.stringify(animal);
      ref.restoreAnimalImpact(rig);
      ref.captureAnimalImpact(rig, animal, step.at);
      root.position.set(animal.x, surface(animal.x, animal.z), animal.z);
      const pose = ref.applyAnimalPose(rig, animal, step.at);
      const groundLift = base.position.y;
      ref.applyAnimalImpact(rig, animal, step.at);
      root.rotation.y = animal.heading;
      root.updateMatrixWorld(true);
      const terrainLift = ref.supportAnimalOnTerrain(rig, surface);
      root.updateMatrixWorld(true);
      const response = ref.impactResponse(animal, step.at);
      if (response)
        stats.maxReaction = Math.max(
          stats.maxReaction,
          Math.abs(response.pitch),
          Math.abs(response.roll),
          Math.abs(response.yaw),
        );
      const out = player.sample(animal, step.at, surface);
      assert.equal(JSON.stringify(animal), before, 'animal remains immutable');
      for (const field of ['name', 'time', 'loop', 'key'])
        assert.deepEqual(out.pose[field], pose[field], `${step.at}: pose ${field}`);
      for (let k = 0; k < 16; k++)
        near(out.root[k], root.matrixWorld.elements[k], 'maxRoot', `${step.at}: root ${k}`);
      near(out.groundLift, groundLift, 'maxGround', `${step.at}: grounding`);
      near(out.terrainLift, terrainLift, 'maxTerrain', `${step.at}: terrain`);
      for (const id of asset.skeleton.order) {
        const node = byIndex.get(id),
          world = out.world[id];
        assert.ok(node && world?.length === 16);
        for (let k = 0; k < 16; k++)
          near(world[k], node.matrixWorld.elements[k], 'maxNode', `${step.at}: node ${id}/${k}`);
        stats.nodes++;
      }
      for (const [skin, skeleton] of bySkin) {
        skeleton.update();
        const actual = out.palettes[skin],
          expected = skeleton.boneMatrices;
        assert.ok(actual && actual.length === expected.length);
        for (let k = 0; k < expected.length; k++)
          near(actual[k], expected[k], 'maxPalette', `${step.at}: palette ${skin}/${k}`);
        stats.paletteValues += expected.length;
      }
      if (step.at === 11.21 || step.at === 12.61) {
        assert.equal(response, null, 'impact ended');
        const {magicImpact, ...withoutHit} = animal;
        const baseline = clean.sample(withoutHit, step.at, surface);
        for (const id of asset.skeleton.order)
          for (let k = 0; k < 16; k++)
            near(out.world[id][k], baseline.world[id][k], 'maxResidue', `${step.at}: residual ${id}/${k}`);
      }
      stats.steps++;
    }
    assert.ok(stats.maxReaction > 1e-6, 'impact reaction was nontrivial');
  } finally {
    if (mixer) {
      mixer.stopAllAction();
      mixer.uncacheRoot(base);
    }
    root.remove(base);
    for (const s of saved) {
      s.node.name = s.name;
      s.node.position.copy(s.position);
      s.node.quaternion.copy(s.quaternion);
      s.node.scale.copy(s.scale);
      s.node.matrix.copy(s.matrix);
      s.node.matrixAutoUpdate = s.auto;
      if (s.auto) s.node.updateMatrix();
    }
    if (hadSpecies) base.userData.beastSpecies = oldSpecies;
    else delete base.userData.beastSpecies;
    base.updateMatrixWorld(true);
  }
  return stats;
}
