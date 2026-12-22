import {samplePhysicsTrack} from './physics-clips.mjs';
import {compose, multiply} from './actor-rig.mjs';

export function createPhysicsPlayer(asset) {
  const skeleton = asset?.skeleton;
  if (
    !skeleton ||
    !Array.isArray(skeleton.nodes) ||
    !Array.isArray(skeleton.order) ||
    !Array.isArray(asset.clips)
  )
    throw TypeError('Invalid physics asset');
  const nodes = skeleton.nodes,
    local = nodes.map((n) => n.local.slice()),
    world = nodes.map(() => new Float64Array(16));
  const trs = nodes.map((n) => (n.rest ? new Float64Array(n.rest) : null)),
    animated = new Uint8Array(nodes.length);
  const origin = new Float64Array(16);
  const scratch = new Float32Array(4),
    identity = new Float64Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
  return {
    local,
    world,
    sample(clip, time, root = identity) {
      if (clip !== null && !asset.clips.includes(clip)) throw TypeError('Clip not in physics asset');
      if (!Number.isFinite(time) || time < 0 || !(root instanceof Float64Array) || root.length !== 16)
        throw TypeError('Invalid physics sample');
      for (let i = 0; i < 16; i++) if (!Number.isFinite(root[i])) throw TypeError('Invalid root');
      // The caller can use a previous world matrix as the new root.
      origin.set(root);
      for (let i = 0; i < nodes.length; i++)
        if (animated[i]) {
          local[i].set(nodes[i].local);
          trs[i].set(nodes[i].rest);
          animated[i] = 0;
        }
      if (clip) {
        const t = Math.min(time, clip.duration);
        for (const track of clip.tracks) {
          const dst = trs[track.node];
          if (!dst) throw Error('Animated node lacks TRS');
          samplePhysicsTrack(track, t, scratch);
          const offset = track.path === 'translation' ? 0 : track.path === 'rotation' ? 3 : 7;
          const count = track.path === 'rotation' ? 4 : 3;
          for (let i = 0; i < count; i++) dst[offset + i] = scratch[i];
          animated[track.node] = 1;
        }
      }
      for (const id of skeleton.order) {
        const n = nodes[id];
        if (animated[id]) compose(local[id], trs[id]);
        multiply(world[id], n.parent < 0 ? origin : world[n.parent], local[id]);
      }
      return world;
    },
  };
}
