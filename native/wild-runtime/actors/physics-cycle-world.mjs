import {beginRecoveryCycle} from './physics-cycle-player.mjs';
import {createFixedStep} from './physics-fixed-step.mjs';

export function createCycleWorld(solver, livePeers = null) {
  if (livePeers !== null && typeof livePeers?.refresh !== 'function') throw TypeError('Invalid live peers');
  if (
    !solver ||
    !(solver.actors instanceof Map) ||
    typeof solver.step !== 'function' ||
    !Number.isFinite(solver.stepSize) ||
    solver.stepSize <= 0 ||
    !Number.isSafeInteger(solver.stats?.steps)
  )
    throw TypeError('Invalid cycle solver');
  const cycles = new Map(),
    clock = createFixedStep(solver.stepSize);
  let expected = solver.stats.steps,
    busy = false,
    fault = false;
  function check() {
    if (fault) throw Error('Cycle world faulted');
    if (solver.stats.steps !== expected) {
      fault = true;
      throw Error('External solver step detected');
    }
  }
  return {
    add(options) {
      check();
      if (busy) throw Error('Cycle world reentry');
      if (
        !options ||
        typeof options.id !== 'string' ||
        !options.id ||
        cycles.has(options.id) ||
        solver.actors.get(options.id) !== options.actor
      )
        throw Error('Invalid or duplicate cycle actor');
      busy = true;
      try {
        const cycle = beginRecoveryCycle({...options, solver});
        cycles.set(options.id, {cycle, actor: options.actor});
        return cycle;
      } catch (e) {
        fault = true;
        throw e;
      } finally {
        busy = false;
      }
    },
    advance(dt) {
      check();
      if (busy) throw Error('Cycle world reentry');
      busy = true;
      const completed = [];
      try {
        const steps = clock.advance(dt, () => {
          check();
          if (livePeers) livePeers.refresh();
          for (const [id, e] of cycles) {
            if (solver.actors.get(id) !== e.actor) throw Error('Cycle actor changed');
            e.cycle.beforeStep();
          }
          const hadActors = solver.actors.size > 0;
          solver.step();
          expected += hadActors ? 1 : 0;
          check();
          for (const [id, e] of cycles) {
            const frame = e.cycle.afterStep();
            if (e.cycle.status() === 'complete') {
              completed.push({id, frame, root: e.cycle.root});
              cycles.delete(id);
            }
          }
        });
        return {steps, pending: clock.pending, active: cycles.size, completed};
      } catch (e) {
        fault = true;
        throw e;
      } finally {
        busy = false;
      }
    },
  };
}
