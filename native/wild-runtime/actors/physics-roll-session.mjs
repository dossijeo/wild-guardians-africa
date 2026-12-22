import {recoveryRollTarget} from './physics-recovery-roll.mjs';
import {yawRecoveryRoot} from './physics-roll-root.mjs';

export function beginAnimalRoll({solver, id, actor, preview, modelRoot, options} = {}) {
  if (
    !solver ||
    !(solver.actors instanceof Map) ||
    typeof solver.rollTo !== 'function' ||
    typeof id !== 'string' ||
    !id ||
    !actor ||
    solver.actors.get(id) !== actor ||
    actor.kinematic ||
    actor.roll ||
    !preview ||
    typeof preview.sample !== 'function'
  )
    throw TypeError('Invalid roll session');
  const target = preview.sample(0.65)?.pose;
  if (solver.actors.get(id) !== actor || actor.kinematic || actor.roll)
    throw Error('Roll actor changed during preview');
  const {yaw, orientation} = recoveryRollTarget(actor.pose, target),
    root = yawRecoveryRoot(modelRoot, yaw);
  solver.rollTo(id, orientation, options);
  const roll = actor.roll;
  if (
    solver.actors.get(id) !== actor ||
    !roll ||
    typeof roll.done !== 'boolean' ||
    typeof roll.timedOut !== 'boolean'
  )
    throw Error('Solver did not start roll');
  return {
    yaw,
    orientation,
    root,
    status() {
      if (solver.actors.get(id) !== actor || actor.roll !== roll) throw Error('Roll ownership changed');
      if (roll.timedOut) return 'timed-out';
      return roll.done ? 'ready' : 'rolling';
    },
  };
}
