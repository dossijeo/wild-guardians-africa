import assert from 'node:assert/strict';
import {createCycleExit, createPhysicsPlayer, createPhysicsPalette, yawRecoveryRoot} from './index.mjs';

// Called with the actual completed solver frame, not a synthetic fall.
export function checkCycleExit({prepared, completion}) {
  const asset = prepared?.asset,
    finalFrame = completion?.frame,
    root = completion?.root;
  assert.ok(asset?.skeleton?.order && finalFrame?.local && finalFrame?.world && finalFrame?.palettes);
  assert.ok(root instanceof Float64Array && root.length === 16);
  const clip = asset.clips.find((c) => c.name === 'Running');
  assert.ok(clip && clip.duration > 0, 'Running clip required');
  const snapFrame = (f) => ({
    local: f.local.map((x) => x.slice()),
    world: f.world.map((x) => x.slice()),
    palettes: f.palettes.map((x) => x.slice()),
  });
  const before = snapFrame(finalFrame),
    rootBefore = root.slice(),
    correction = finalFrame.horizontalCorrection;
  const at = 17,
    exit = createCycleExit(asset, completion, at);
  assert.equal(exit.id, completion.id);
  assert.ok(exit.root instanceof Float64Array);
  assert.notEqual(exit.root, root);
  for (let i = 0; i < 16; i++) {
    const delta = i === 12 ? (correction?.x ?? 0) : i === 14 ? (correction?.z ?? 0) : 0;
    assert.ok(Math.abs(exit.root[i] - rootBefore[i] - delta) < 1e-8, `root ${i}`);
  }
  assert.throws(() => createCycleExit(asset, {...completion, frame: {...finalFrame, unresolved: 1}}, at));
  const nativeRoot = yawRecoveryRoot(exit.root, 0.41);
  nativeRoot[12] += 1.3;
  nativeRoot[14] -= 0.7;
  const nativeRootBefore = nativeRoot.slice(),
    player = createPhysicsPlayer(asset),
    palette = createPhysicsPalette(asset);
  const world = player.sample(clip, clip.duration * 0.27, nativeRoot);
  const nativeFrame = {local: player.local, world, palettes: palette.update(world)},
    nativeBefore = snapFrame(nativeFrame);
  const joints = new Set(asset.skeleton.skins.flatMap((s) => s.joints));
  const hip = asset.skeleton.order.find(
    (i) => joints.has(i) && /^(mixamorig[:_]?)?Hips$/.test(asset.skeleton.nodes[i].name),
  );
  assert.notEqual(hip, undefined);
  const tolerance = 1e-5;
  let maxInitial = 0,
    maxFinal = 0,
    values = 0;
  function compare(a, b, label) {
    assert.equal(a.length, b.length, label);
    for (let i = 0; i < a.length; i++) {
      assert.ok(Number.isFinite(a[i]) && Number.isFinite(b[i]), label);
      const d = Math.abs(a[i] - b[i]);
      assert.ok(d <= tolerance, `${label}[${i}] ${d}`);
      values++;
      if (label === 'initial hip') maxInitial = Math.max(maxInitial, d);
      else maxFinal = Math.max(maxFinal, d);
    }
  }
  let frame = exit.sample(at, nativeFrame, nativeRoot);
  assert.equal(frame.done, false);
  compare(frame.world[hip], finalFrame.world[hip], 'initial hip');
  frame = exit.sample(at + 0.15, nativeFrame, nativeRoot);
  assert.equal(frame.done, false);
  for (const list of [frame.local, frame.world, frame.palettes])
    for (const m of list) for (const v of m) assert.ok(Number.isFinite(v), 'midpoint finite');
  frame = exit.sample(at + 0.31, nativeFrame, nativeRoot);
  assert.equal(frame.done, true);
  for (const name of ['local', 'world', 'palettes']) {
    assert.equal(frame[name].length, nativeFrame[name].length);
    for (let i = 0; i < frame[name].length; i++)
      compare(frame[name][i], nativeFrame[name][i], `final ${name} ${i}`);
  }
  for (const name of ['local', 'world', 'palettes']) {
    for (let i = 0; i < before[name].length; i++) assert.deepEqual(finalFrame[name][i], before[name][i]);
    for (let i = 0; i < nativeBefore[name].length; i++)
      assert.deepEqual(nativeFrame[name][i], nativeBefore[name][i]);
  }
  assert.deepEqual(root, rootBefore);
  assert.deepEqual(nativeRoot, nativeRootBefore);
  return {values, maxInitial, maxFinal, tolerance, corrected: !!correction};
}
