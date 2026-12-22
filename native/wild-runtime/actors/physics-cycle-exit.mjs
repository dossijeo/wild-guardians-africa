import {createRecoveryExit} from './physics-exit-player.mjs';

// The completed frame already includes collision correction. Only the returned
// navigation root is shifted; the exit captures the frame without changing it.
export function createCycleExit(asset, completion, at, duration = 0.3) {
  if (
    !completion ||
    typeof completion.id !== 'string' ||
    !completion.id ||
    !completion.frame ||
    !(completion.root instanceof Float64Array) ||
    completion.root.length !== 16 ||
    !Number.isFinite(at) ||
    !Number.isFinite(duration) ||
    duration <= 0
  )
    throw TypeError('Invalid recovery completion');
  const source = completion.root;
  for (let i = 0; i < 16; i++) if (!Number.isFinite(source[i])) throw RangeError('Nonfinite recovery root');
  if (source[3] !== 0 || source[7] !== 0 || source[11] !== 0 || source[15] !== 1)
    throw RangeError('Nonaffine recovery root');
  const unresolved = completion.frame.unresolved;
  if (unresolved !== undefined && (!Number.isFinite(unresolved) || unresolved < 0))
    throw RangeError('Invalid unresolved count');
  if (unresolved > 0) throw Error('Recovery has unresolved contacts');
  const correction = completion.frame.horizontalCorrection;
  if (
    correction != null &&
    (!Number.isFinite(correction.x) || !Number.isFinite(correction.y) || !Number.isFinite(correction.z))
  )
    throw TypeError('Invalid horizontal correction');
  const root = source.slice();
  if (correction) {
    root[12] += correction.x;
    root[14] += correction.z;
  }
  if (!Number.isFinite(root[12]) || !Number.isFinite(root[14])) throw RangeError('Invalid corrected root');
  const exit = createRecoveryExit(asset, completion.frame, at, duration);
  return {
    id: completion.id,
    root,
    sample(now, nativeFrame, nativeRoot) {
      return exit.sample(now, nativeFrame, nativeRoot);
    },
  };
}
