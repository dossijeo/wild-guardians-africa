import {createPhysicsPlayer, createPhysicsPalette, createRagdollCapture, createAnimalFall} from './index.mjs';

// Owns one isolated Rapier solver; caller must close it after the paired test.
export function createPairFixture({prepared, clip, ref, separation = 12}) {
  const asset = prepared?.asset,
    links = ref?.RAGDOLL_LINKS;
  if (
    !Number.isFinite(separation) ||
    separation <= 0 ||
    !asset ||
    !Array.isArray(asset.clips) ||
    !Array.isArray(links) ||
    links.length !== 14 ||
    !ref.R ||
    typeof ref.BeastRagdollSolver !== 'function'
  )
    throw TypeError('Invalid pair fixture inputs');
  const running = asset.clips.find((c) => c.name === 'Running');
  if (!running || !Number.isFinite(running.duration) || running.duration <= 0)
    throw Error('Missing Running clip');
  const solver = new ref.BeastRagdollSolver(ref.R, {capacity: 2});
  let closed = false;
  function close() {
    if (closed) return;
    closed = true;
    solver.dispose();
  }
  try {
    solver.box({x: 0, y: -0.1, z: 0}, {x: 30, y: 0.1, z: 30});
    const time = running.duration * 0.43,
      heading = 0.73,
      c = Math.cos(heading),
      s = Math.sin(heading),
      options = [];
    for (let i = 0; i < 2; i++) {
      const x = 3.25 - separation * i,
        modelRoot = new Float64Array([c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, x, 1.4, -2.75, 1]);
      const player = createPhysicsPlayer(asset),
        restWorld = player.sample(null, 0).map((m) => m.slice());
      const animated = player.sample(running, time, modelRoot),
        world = animated.map((m) => m.slice()),
        standing = player.local.map((m) => m.slice());
      const palettes = createPhysicsPalette(asset)
          .update(world)
          .map((m) => m.slice()),
        frame = {local: standing, world, palettes};
      const capture = createRagdollCapture(asset, links, restWorld),
        source = capture.capture(world);
      const captured = {pose: source.pose, lengths: source.lengths.slice(), offsets: source.offsets.slice()};
      const fall = createAnimalFall(prepared, links, restWorld),
        id = 'qa-pair-' + i;
      const actor = fall.begin(solver, id, frame, {
        mass: 1,
        scale: 1,
        heading,
        direction: {x: 0.8, y: -0.2, z: 0.4},
        intensity: 1,
      });
      if (!actor || solver.actors.get(id) !== actor) throw Error('Failed to admit ' + id);
      options.push({
        solver,
        id,
        actor,
        prepared,
        links,
        restWorld,
        captured,
        standing,
        modelRoot,
        surface: () => 0,
        clip: i === 0 ? clip : null,
      });
    }
    for (let i = 0; i < 150; i++) solver.step();
    for (const entry of options)
      if (
        solver.actors.get(entry.id) !== entry.actor ||
        entry.actor.pose.length !== 98 ||
        !entry.actor.pose.every(Number.isFinite)
      )
        throw Error('Invalid paired actor after stepping');
    return {solver, options, close};
  } catch (error) {
    close();
    throw error;
  }
}
