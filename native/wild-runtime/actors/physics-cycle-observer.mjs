// Test-only observation of the exact cycle afterStep call made by the world.
export function observeCycleSteps(options, world, inspect) {
  if (
    !Array.isArray(options) ||
    options.length !== 2 ||
    !world ||
    typeof world.add !== 'function' ||
    typeof inspect !== 'function' ||
    !options[0]?.solver?.stats ||
    options[1]?.solver !== options[0].solver
  )
    throw new TypeError('Invalid cycle observation');
  const solver = options[0].solver,
    installed = [];
  let restored = false;
  function restore() {
    if (restored) return;
    restored = true;
    for (const item of installed)
      if (item.cycle.afterStep === item.wrapper) item.cycle.afterStep = item.original;
  }
  try {
    for (const option of options) {
      const cycle = world.add(option),
        original = cycle.afterStep;
      if (typeof original !== 'function') throw new TypeError('Cycle lacks afterStep');
      const wrapper = function (...args) {
        const frame = original.apply(this, args);
        if (frame != null)
          inspect({id: option.id, frame, root: cycle.root, step: solver.stats.steps, option});
        return frame;
      };
      cycle.afterStep = wrapper;
      installed.push({cycle, original, wrapper});
    }
  } catch (error) {
    restore();
    throw error;
  }
  return restore;
}
