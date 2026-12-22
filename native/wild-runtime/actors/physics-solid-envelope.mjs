import {createContactEnvelope} from './physics-contact-envelope.mjs';
import {createContactBounds} from './physics-contact-bounds.mjs';

// The expensive immutable-asset scan is shared without retaining prepared assets.
const skinBounds = new WeakMap();

export function createSolidEnvelope(prepared) {
  const envelope = createContactEnvelope(prepared);
  const bounds = new Float64Array(6);
  const result = {min: {x: 0, y: 0, z: 0}, max: {x: 0, y: 0, z: 0}};
  return {
    sample(frame, includeSkin) {
      const sample = envelope.sample(frame);
      bounds[0] = sample.min.x;
      bounds[1] = sample.min.y;
      bounds[2] = sample.min.z;
      bounds[3] = sample.max.x;
      bounds[4] = sample.max.y;
      bounds[5] = sample.max.z;
      if (includeSkin) {
        let expanded = skinBounds.get(prepared);
        if (!expanded) {
          expanded = createContactBounds(prepared.asset, prepared.contacts);
          skinBounds.set(prepared, expanded);
        }
        expanded.expand(frame.palettes, bounds);
      }
      result.min.x = bounds[0];
      result.min.y = bounds[1];
      result.min.z = bounds[2];
      result.max.x = bounds[3];
      result.max.y = bounds[4];
      result.max.z = bounds[5];
      return result;
    },
  };
}
