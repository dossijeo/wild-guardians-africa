// Fixed-rate accumulator. Unprocessed time remains available across calls.
export function createFixedStep(stepSize, maxSteps = 8) {
  if (!Number.isFinite(stepSize) || stepSize <= 0 || !Number.isSafeInteger(maxSteps) || maxSteps <= 0)
    throw new RangeError('Invalid fixed-step configuration');
  let pending = 0,
    compensation = 0,
    running = false,
    failed = false;
  function add(value) {
    const adjusted = value - compensation;
    const sum = pending + adjusted;
    compensation = sum - pending - adjusted;
    pending = sum;
  }
  return {
    get pending() {
      return pending;
    },
    advance(dt, tick) {
      if (failed) throw new Error('Fixed-step clock is blocked after a failed tick');
      if (running) throw new Error('Fixed-step clock cannot be reentered');
      if (!Number.isFinite(dt) || dt < 0 || typeof tick !== 'function')
        throw new TypeError('Invalid fixed-step advance');
      if (!Number.isFinite(pending + dt)) throw new RangeError('Fixed-step time overflow');
      running = true;
      try {
        add(dt);
        let count = 0;
        while (count < maxSteps) {
          const tolerance = 8 * Number.EPSILON * Math.max(stepSize, Math.abs(pending));
          if (pending < stepSize && stepSize - pending > tolerance) break;
          try {
            tick();
          } catch (error) {
            failed = true;
            throw error;
          }
          add(-stepSize);
          if (pending < 0 && pending >= -tolerance) {
            pending = 0;
            compensation = 0;
          }
          count++;
        }
        return count;
      } finally {
        running = false;
      }
    },
  };
}
