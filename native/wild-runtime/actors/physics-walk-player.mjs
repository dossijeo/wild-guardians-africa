import {createPhysicsPlayer} from './physics-player.mjs';
import {createLionWalk} from './physics-walk-lion.mjs';
import {createHoofWalk} from './physics-walk-hooves.mjs';
import {multiply} from './actor-rig.mjs';

// One wrapper per actor; no model, root or other actor state is modified.
export function createWalkPlayer(asset, species, {hooves = false} = {}) {
  const skeleton = asset?.skeleton;
  if (
    !skeleton ||
    !Array.isArray(skeleton.nodes) ||
    !Array.isArray(skeleton.order) ||
    typeof species !== 'string' ||
    typeof hooves !== 'boolean'
  )
    throw new TypeError('Invalid walk player input');
  const player = createPhysicsPlayer(asset),
    nodes = skeleton.nodes,
    order = skeleton.order;
  let apply = null,
    names = [];
  if (species === 'lion') {
    apply = createLionWalk(asset);
    names = ['Spine1'];
  } else if (species === 'warthog' && hooves) {
    apply = createHoofWalk(asset);
    names = ['LeftFoot', 'RightFoot'];
  }
  if (apply !== null && typeof apply !== 'function') throw new TypeError('Invalid walk corrector');
  const targets = [];
  for (const name of names) {
    const id = order.find((i) => nodes[i]?.name === name);
    if (id !== undefined && !targets.includes(id)) targets.push(id);
  }
  const saved = targets.map(() => new Float64Array(16));
  // Recompute only changed nodes and their descendants, in parent-first order.
  const marked = new Uint8Array(nodes.length),
    affected = [];
  for (const id of targets) marked[id] = 1;
  for (const id of order) {
    const parent = nodes[id].parent;
    if (parent >= 0 && marked[parent]) marked[id] = 1;
    if (marked[id]) affected.push(id);
  }
  const origin = new Float64Array(16),
    identity = new Float64Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
  let dirty = false;
  function sample(clip, time, root = identity) {
    if (!(root instanceof Float64Array) || root.length !== 16) throw new TypeError('Invalid physics root');
    // root may be an output of the previous sample, including an affected node.
    origin.set(root);
    if (dirty) {
      for (let i = 0; i < targets.length; i++) player.local[targets[i]].set(saved[i]);
      dirty = false;
    }
    player.sample(clip, time, origin);
    if (apply && targets.length && clip?.name === 'Walking') {
      for (let i = 0; i < targets.length; i++) saved[i].set(player.local[targets[i]]);
      dirty = true; // Also restores a partially applied corrector after an exception.
      apply(player.local, player.world);
      for (const id of affected) {
        const parent = nodes[id].parent;
        multiply(player.world[id], parent < 0 ? origin : player.world[parent], player.local[id]);
      }
    }
    return player.world;
  }
  return {local: player.local, world: player.world, sample};
}
