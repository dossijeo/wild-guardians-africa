import assert from 'node:assert/strict';

// End-to-end ordinary animal presentation, against the same Three functions
// used by the Worker. Impact, ragdoll and recovery are deliberately out of scope.
export function checkBase({asset, base, original, ref, species, prepareAnimalBase, createAnimalBase}) {
  assert.ok(asset?.skeleton?.order && asset?.meshes?.length && asset?.clips?.length);
  assert.ok(base && !base.parent, 'reference rig must start detached');
  assert.ok(ref?.ANIMAL_ACTIONS?.animals?.[species] && ref.ACTOR_CONTACT_MASKS);
  for (const name of [
    'applyAnimalPose',
    'animalGroundSamples',
    'supportAnimalOnTerrain',
    'AnimationMixer',
    'Group',
  ])
    assert.equal(typeof ref[name], 'function', `missing reference ${name}`);
  assert.equal(typeof prepareAnimalBase, 'function');
  assert.equal(typeof createAnimalBase, 'function');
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
    assert.ok(parent, `missing node ${mesh.node}`);
    partCount.set(mesh.node, part + 1);
    const originalMesh = parent.children.filter((n) => n.isSkinnedMesh)[part];
    assert.ok(originalMesh, `missing primitive ${mesh.node}/${part}`);
    if (!bySkin.has(mesh.skin)) bySkin.set(mesh.skin, originalMesh.skeleton);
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
  const prepared = prepareAnimalBase(asset, species, ref.ANIMAL_ACTIONS.animals, ref.ACTOR_CONTACT_MASKS);
  const player = createAnimalBase(prepared),
    peer = createAnimalBase(prepared);
  assert.notEqual(player, peer);
  assert.equal(typeof player.sample, 'function');
  assert.equal(typeof peer.sample, 'function');
  const ramp = (x, z) => 1.4 + 0.025 * x - 0.035 * z;
  const surfaces = [ramp, () => 0, (x, z) => 0.4 * Math.sin(x * 1.7) + 0.2 * Math.cos(z * 2.1)];
  const cases = [
    {id: 'wait', species, status: 'waiting', x: 3, z: -5, heading: 0.3},
    {id: 'walk', species, status: 'walking', x: 4, z: -7, heading: 0.9, motionPhase: 0.41},
    {id: 'enter', species, status: 'entering', x: -2, z: 5, heading: -0.8, motionPhase: 0.72},
    {
      id: 'retreat',
      species,
      status: 'retreating',
      x: 5,
      z: 2,
      heading: 1.2,
      path: [{x: 8, z: -1}],
      motionPhase: 0.31,
    },
  ];
  for (const name of Object.keys(ref.ANIMAL_ACTIONS.animals[species].clips)) {
    if (name === 'Walking' || name === 'Running') continue;
    const d = ref.ANIMAL_ACTIONS.animals[species].clips[name].duration;
    cases.push({
      id: `attack-${name}`,
      species,
      status: 'attacking',
      animation: name,
      attackId: `hit-${name}`,
      attackRemaining: d * 0.57,
      x: 1,
      z: 9,
      heading: 0.4,
    });
  }
  assert.ok(cases.length > 4, 'attack coverage required');
  const root = new ref.Group(),
    stats = {
      species,
      cases: 0,
      nodes: 0,
      paletteValues: 0,
      maxNode: 0,
      maxPalette: 0,
      maxRoot: 0,
      maxGround: 0,
      maxTerrain: 0,
      tolerance: 1e-5,
    };
  let mixer;
  const compare = (x, y, key, label) => {
    assert.ok(Number.isFinite(x) && Number.isFinite(y), `${label}: nonfinite`);
    const diff = Math.abs(x - y);
    stats[key] = Math.max(stats[key], diff);
    assert.ok(diff <= stats.tolerance, `${label}: ${x} vs ${y} delta ${diff}`);
  };
  try {
    root.add(base);
    base.userData.beastSpecies = species;
    const groundSamples = ref.animalGroundSamples(base);
    const peerOutput = peer.sample(cases[1], 1.7, ramp);
    const peerWorld = peerOutput.world.map((m) => m.slice());
    const peerPalettes = peerOutput.palettes.map((m) => m.slice());
    for (const invalid of [{magicDown: true}, {recovery: {}}, {fallRemaining: 1}, {status: 'gone'}]) {
      assert.throws(() => player.sample({...cases[0], ...invalid}, 1.7, ramp), TypeError);
    }
    let previous, firstPose, buffers;
    for (const surface of surfaces)
      for (const animal of cases) {
        restore();
        base.userData.beastSpecies = species;
        base.scale.set(1, 1, 1);
        root.position.set(animal.x, surface(animal.x, animal.z), animal.z);
        root.rotation.y = 0;
        root.updateMatrixWorld(true);
        mixer = new ref.AnimationMixer(base);
        const rig = {model: base, mixer, clips: original, cachedSkinning: 2, groundSamples};
        const elapsed = 1.7,
          before = JSON.stringify(animal);
        const pose = ref.applyAnimalPose(rig, animal, elapsed);
        const groundLift = base.position.y;
        root.rotation.y = animal.path?.length
          ? Math.atan2(animal.path[0].x - animal.x, animal.path[0].z - animal.z)
          : (animal.heading ?? 0);
        root.updateMatrixWorld(true);
        const terrainLift = ref.supportAnimalOnTerrain(rig, surface);
        root.updateMatrixWorld(true);
        const result = player.sample(animal, elapsed, surface);
        if (previous) {
          assert.equal(result, previous);
          assert.equal(result.pose, firstPose);
          const current = [result.root, ...result.local, ...result.world, ...result.palettes];
          for (let i = 0; i < buffers.length; i++) assert.equal(current[i], buffers[i], 'reused matrix');
        } else {
          firstPose = result.pose;
          buffers = [result.root, ...result.local, ...result.world, ...result.palettes];
          assert.notEqual(firstPose, peerOutput.pose);
          assert.notEqual(result.root, peerOutput.root);
        }
        previous = result;
        assert.equal(JSON.stringify(animal), before, 'animal remains immutable');
        for (const field of ['name', 'time', 'loop', 'key'])
          assert.deepEqual(result.pose[field], pose[field], `${animal.id}: pose ${field}`);
        for (let k = 0; k < 16; k++)
          compare(result.root[k], root.matrixWorld.elements[k], 'maxRoot', `${animal.id}: root ${k}`);
        compare(result.groundLift, groundLift, 'maxGround', `${animal.id}: ground`);
        compare(result.terrainLift, terrainLift, 'maxTerrain', `${animal.id}: terrain`);
        for (const id of asset.skeleton.order) {
          const node = byIndex.get(id),
            world = result.world[id];
          assert.ok(node && world?.length === 16, `${animal.id}: node ${id}`);
          for (let k = 0; k < 16; k++)
            compare(world[k], node.matrixWorld.elements[k], 'maxNode', `${animal.id}: node ${id}/${k}`);
          stats.nodes++;
        }
        for (const [skin, skeleton] of bySkin) {
          skeleton.update();
          const actual = result.palettes[skin],
            expected = skeleton.boneMatrices;
          assert.ok(actual && actual.length === expected.length, `${animal.id}: palette ${skin}`);
          for (let k = 0; k < expected.length; k++)
            compare(actual[k], expected[k], 'maxPalette', `${animal.id}: palette ${skin}/${k}`);
          stats.paletteValues += expected.length;
        }
        assert.deepEqual(peerOutput.world, peerWorld, 'peer world unchanged');
        assert.deepEqual(peerOutput.palettes, peerPalettes, 'peer palettes unchanged');
        mixer.stopAllAction();
        mixer.uncacheRoot(base);
        mixer = null;
        stats.cases++;
      }
  } finally {
    if (mixer) {
      mixer.stopAllAction();
      mixer.uncacheRoot(base);
    }
    root.remove(base);
    restore();
    if (hadSpecies) base.userData.beastSpecies = oldSpecies;
    else delete base.userData.beastSpecies;
    base.updateMatrixWorld(true);
  }
  return stats;
}
