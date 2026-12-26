// Campaign-side state around a solver already owned and stepped by the caller.
export function beginFall(animal, elapsed) {
  if (!animal || !Number.isFinite(elapsed) || elapsed < 0)
    throw new TypeError('Invalid campaign fall start');
  animal.magicDown = {phase: 'falling', since: elapsed, until: elapsed + 9};
  animal.path = null;
  animal.attackRemaining = 0;
  animal.hitApplied = true;
  if (animal.status === 'attacking') animal.status = 'walking';
}

export function updateFall(animal, nav, phase, elapsed, x, z, state) {
  if (!animal?.magicDown || !Number.isInteger(phase) || phase < 1 || phase > 5 ||
      !Number.isFinite(elapsed) || elapsed < animal.magicDown.since ||
      !Number.isFinite(x) || !Number.isFinite(z) ||
      !Number.isFinite(animal.x) || !Number.isFinite(animal.z))
    throw new TypeError('Invalid campaign fall update');
  const start = {x: animal.x, z: animal.z};
  let target = {x, z};
  const current = nav.nativeGuardianImpactCurrent?.(state, animal);
  if (current && (x !== start.x || z !== start.z)) {
    if (typeof nav.tryGuardianLanding !== 'function') throw Error('Missing native landing adapter');
    if (!nav.tryGuardianLanding(animal, start, target)) {
      let safe = start, clear = 0, blocked = 1;
      for (let i = 0; i < 8; i++) {
        const fraction = (clear + blocked) / 2;
        const point = {x: start.x + (x - start.x) * fraction, z: start.z + (z - start.z) * fraction};
        if (nav.tryGuardianLanding(animal, start, point)) { safe = point; clear = fraction; }
        else blocked = fraction;
      }
      target = safe;
    }
  }
  animal.x = target.x;
  animal.z = target.z;
  animal.magicDown.until = Math.max(animal.magicDown.until, elapsed + .5);
  animal.magicDown.phase = phase === 1 ? 'falling' : phase === 2 ? 'rolling' : 'recovering';
}

// Call after the phase-5 update. Departure/cancellation is a separate release
// path and should not call this completion helper.
export function endFall(animal) {
  if (!animal?.magicDown) throw Error('No active campaign fall');
  delete animal.magicDown;
  animal.path = null;
  animal.approach = null;
  animal.destinationId = null;
}
