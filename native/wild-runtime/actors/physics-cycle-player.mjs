import {buildRecoveryFollower} from './physics-cycle-pose.mjs';
import {beginAnimalRoll} from './physics-roll-session.mjs';

export function beginRecoveryCycle(options) {
  const {solver, id, actor, modelRoot, clip} = options ?? {};
  if (
    !solver ||
    !(solver.actors instanceof Map) ||
    solver.actors.get(id) !== actor ||
    !actor ||
    actor.kinematic ||
    actor.roll ||
    !Number.isSafeInteger(solver.stats?.steps) ||
    !Number.isFinite(solver.stepSize) ||
    solver.stepSize <= 0 ||
    !(modelRoot instanceof Float64Array) ||
    modelRoot.length !== 16
  )
    throw TypeError('Invalid recovery cycle');
  // Animation players overwrite their pose arrays on the next sample. Keep the
  // two reference poses stable through the dynamic roll, but read the actor live.
  let inputs = {
    actor,
    clip,
    prepared: options.prepared,
    links: options.links,
    surface: options.surface,
    contacts: options.contacts ?? null,
    standing: options.standing.map((m) => m.slice()),
    restWorld: options.restWorld.map((m) => m.slice()),
    captured: {lengths: options.captured.lengths.slice(), offsets: options.captured.offsets.slice()},
  };
  let phase,
    root = modelRoot.slice(),
    yaw = 0,
    roll = null,
    follower = null,
    ticks = 0,
    stepAtStart = 0,
    preparedFrame = null,
    pending = false;
  const identity = () => {
    if (solver.actors.get(id) !== actor) throw Error('Recovery actor changed');
  };
  function start(mode) {
    identity();
    follower = buildRecoveryFollower(inputs, root, mode);
    identity();
    solver.makeKinematic(id);
    if (solver.actors.get(id) !== actor || !actor.kinematic) throw Error('Kinematic transition failed');
    inputs = null;
    roll = null;
    ticks = 0;
    phase = mode;
  }
  if (clip) {
    const preview = buildRecoveryFollower({...inputs, contacts: null}, root, 'authored');
    roll = beginAnimalRoll({solver, id, actor, preview, modelRoot: root, options: options.rollOptions});
    root = roll.root;
    yaw = roll.yaw;
    phase = 'rolling';
  } else start('rescue');
  return {
    get root() {
      return root;
    },
    get yaw() {
      return yaw;
    },
    status() {
      identity();
      return phase;
    },
    beforeStep() {
      identity();
      if (pending || phase === 'complete') throw Error('Invalid recovery step order');
      if (phase === 'rolling') {
        roll.status();
        preparedFrame = null;
      } else {
        if (!actor.kinematic) throw Error('Recovery actor is not kinematic');
        const next = Math.min(follower.duration, (ticks + 1) * solver.stepSize);
        preparedFrame = follower.follow(solver, id, next, null, 1).frame;
      }
      stepAtStart = solver.stats.steps;
      pending = true;
    },
    afterStep() {
      identity();
      if (!pending) throw Error('Recovery step not prepared');
      if (solver.stats.steps !== stepAtStart + 1) throw Error('Expected exactly one solver step');
      pending = false;
      if (phase === 'rolling') {
        const state = roll.status();
        if (state !== 'rolling') start(state === 'ready' ? 'authored' : 'rescue');
        return null;
      }
      if (!actor.kinematic) throw Error('Recovery actor is not kinematic');
      ticks++;
      if (ticks * solver.stepSize >= follower.duration) {
        phase = 'complete';
        follower = null;
      }
      return preparedFrame;
    },
  };
}
