import {createSolidEnvelope} from './physics-solid-envelope.mjs';
import {createContactResolver} from './physics-contact-offset.mjs';
import {createHipTranslation} from './physics-contact-translate.mjs';

export function createSolidRecovery(prepared, reference) {
  const envelope = createSolidEnvelope(prepared),
    resolver = createContactResolver(reference),
    translation = createHipTranslation(prepared.asset);
  const result = {frame: null, shift: null, unresolved: 0};
  return {
    apply(frame, root, solids, peers = null, supportLift = 0) {
      if (
        !Number.isFinite(supportLift) ||
        !Array.isArray(solids) ||
        (peers !== null && !Array.isArray(peers)) ||
        !(root instanceof Float64Array) ||
        root.length !== 16
      )
        throw TypeError('Invalid solid recovery inputs');
      const bounds = envelope.sample(frame, solids.length > 0);
      // Resolve horizontal contacts at the expected support height without
      // translating the skeleton twice. The envelope is private scratch space.
      bounds.min.y += supportLift;
      bounds.max.y += supportLift;
      const resolved = resolver.resolve(bounds, solids, peers);
      result.frame = translation.apply(frame, root, resolved.shift);
      result.shift = resolved.shift;
      result.unresolved = resolved.unresolved;
      return result;
    },
  };
}
