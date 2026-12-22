import {createBodyBinding} from './physics-body-binding.mjs';
import {createGroundedRecovery} from './physics-recovery-ground.mjs';
import {createAnimalRescue} from './physics-rescue-player.mjs';
import {createRecoveryFollow} from './physics-recovery-follow.mjs';

// Snapshot the current physical pose before constructing either recovery path.
export function buildRecoveryFollower(options, root, mode) {
  const {
    actor,
    prepared,
    links,
    restWorld,
    captured,
    standing,
    surface,
    clip,
    contacts = null,
  } = options ?? {};
  const asset = prepared?.asset;
  if (
    !asset ||
    !actor ||
    !(actor.pose instanceof Float32Array) ||
    actor.pose.length !== 98 ||
    !Array.isArray(standing) ||
    !(root instanceof Float64Array) ||
    root.length !== 16 ||
    !(captured?.lengths instanceof Float64Array) ||
    !(captured.offsets instanceof Float64Array) ||
    typeof surface !== 'function' ||
    (mode !== 'authored' && mode !== 'rescue')
  )
    throw new TypeError('Invalid recovery follower options');
  if (mode === 'authored' && !clip) throw new TypeError('Authored recovery requires clip');
  const binding = createBodyBinding(asset, links, restWorld);
  binding.bind(standing, captured);
  const fallen = binding.apply(standing, root, actor.pose).local;
  const recovery =
    mode === 'authored'
      ? createGroundedRecovery(prepared, clip, standing, fallen, surface, contacts)
      : createAnimalRescue({
          prepared,
          links,
          restWorld,
          standing,
          fallen,
          modelRoot: root,
          surface,
        });
  return createRecoveryFollow({asset, links, restWorld, captured, recovery, modelRoot: root});
}
