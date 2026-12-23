import {createPhysicsPlayer} from './physics-player.mjs';
import {buildRagdollLinks} from './physics-ragdoll-links.mjs';
import {createRagdollCapture} from './physics-ragdoll-capture.mjs';

// Offline reference; all returned arrays are detached from reusable player buffers.
export function ragdollSamples(asset, ref) {
  const links = ref?.RAGDOLL_LINKS,
    order = asset?.skeleton?.order;
  if (!Array.isArray(links) || links.length !== 14 || !Array.isArray(order) || !Array.isArray(asset.clips))
    throw TypeError('Invalid ragdoll sample inputs');
  const player = createPhysicsPlayer(asset),
    restWorld = player.sample(null, 0).map((m) => m.slice()),
    bound = buildRagdollLinks(asset, links, restWorld),
    capture = createRagdollCapture(asset, links, restWorld);
  const mapped = bound.entries.map((entry, i) => {
    const bone = order.indexOf(entry.bone.id),
      tip = order.indexOf(entry.tip.id);
    if (bone < 0 || tip < 0) throw Error('Link node outside traversal');
    return {
      bone,
      tip,
      parent: bound.parents[i],
      virtualTip: entry.tip.point !== null,
      localTip: entry.tip.point === null ? [0, 0, 0] : Array.from(entry.tip.point),
    };
  });
  const origin = [3, 2, -4],
    cases = [];
  function record(name, time, world) {
    const data = capture.capture(world);
    const start = [],
      end = [];
    for (const link of links) {
      const a = data.pose[link[0]],
        b = data.pose[link[1]];
      if (!a || !b) throw Error('Missing capture point');
      start.push([a.x + origin[0], a.y + origin[1], a.z + origin[2]]);
      end.push([b.x + origin[0], b.y + origin[1], b.z + origin[2]]);
    }
    cases.push({
      clip: name,
      time,
      origin: origin.slice(),
      start,
      end,
      lengths: Array.from(data.lengths),
      offsets: Array.from(data.offsets),
    });
  }
  record('', 0, restWorld);
  for (const name of ['Walking', 'Running']) {
    const matches = asset.clips.filter((c) => c.name === name);
    if (matches.length !== 1 || !Number.isFinite(matches[0].duration) || matches[0].duration <= 0)
      throw Error('Missing ' + name);
    const clip = matches[0];
    for (const phase of [0.1, 0.5, 0.8]) {
      const time = phase * clip.duration;
      record(name, time, player.sample(clip, time));
    }
  }
  return {links: mapped, cases};
}
