import {createRagdollCapture} from './physics-ragdoll-capture.mjs';
import {createColliderFit} from './physics-collider-fit.mjs';
import {createBodyBinding} from './physics-body-binding.mjs';
import {createPhysicsPalette} from './physics-palette.mjs';

// One rig per animal. Returned buffers are reused until the next call.
export function createFallRig(prepared, links, restWorld) {
  const asset = prepared?.asset;
  if (!asset) throw new TypeError('Invalid prepared animal');
  const capture = createRagdollCapture(asset, links, restWorld);
  const colliders = createColliderFit(prepared, links, restWorld);
  const binding = createBodyBinding(asset, links, restWorld);
  const palette = createPhysicsPalette(asset);
  const capturedResult = {pose: null, colliders: null};
  const appliedResult = {local: null, world: null, palettes: palette.palettes};
  let ready = false;

  return {
    capture(frame) {
      if (!frame || !frame.world || !frame.local || !frame.palettes)
        throw new TypeError('Invalid fall frame');
      ready = false;
      const captured = capture.capture(frame.world);
      const shapes = colliders.fit(frame.world, frame.palettes);
      binding.bind(frame.local, captured);
      capturedResult.pose = captured.pose;
      capturedResult.colliders = shapes;
      ready = true;
      return capturedResult;
    },
    apply(local, modelRoot, snapshot, weight = 1) {
      if (!ready) throw new Error('Fall rig has not been captured');
      const transforms = binding.apply(local, modelRoot, snapshot, weight);
      palette.update(transforms.world);
      appliedResult.local = transforms.local;
      appliedResult.world = transforms.world;
      return appliedResult;
    },
  };
}
