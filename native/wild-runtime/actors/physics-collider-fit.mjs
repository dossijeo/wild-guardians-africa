import {buildRagdollLinks} from './physics-ragdoll-links.mjs';
import {createRagdollCapture} from './physics-ragdoll-capture.mjs';
import {createColliderGroups} from './physics-collider-groups.mjs';
import {fitColliderGroup} from './physics-collider-shape.mjs';

// A prepared asset owns its standing-pose support selection. Refit is independent.
const supportCache = new WeakMap();

export function createColliderFit(prepared, links, restWorld) {
  const asset = prepared?.asset;
  if (!asset || !Array.isArray(asset.meshes) || !Array.isArray(links) || links.length !== 14)
    throw new TypeError('Invalid collider fit inputs');
  const {entries} = buildRagdollLinks(asset, links, restWorld);
  const capture = createRagdollCapture(asset, links, restWorld);
  const collect = createColliderGroups(prepared, entries);
  const frames = links.map(() => ({x: 0, y: 0, z: 0, qx: 0, qy: 0, qz: 0, qw: 1}));

  return {
    fit(world, palettes, {refit = false} = {}) {
      const pose = capture.capture(world).pose;
      for (let i = 0; i < links.length; i++) {
        const a = pose[links[i][0]],
          b = pose[links[i][1]],
          f = frames[i];
        if (!a || !b) throw new Error('Missing collider endpoint');
        f.x = (a.x + b.x) * 0.5;
        f.y = (a.y + b.y) * 0.5;
        f.z = (a.z + b.z) * 0.5;
        let x = b.x - a.x,
          y = b.y - a.y,
          z = b.z - a.z;
        const len = Math.hypot(x, y, z);
        if (len > 0) {
          x /= len;
          y /= len;
          z /= len;
        }
        // Inverse of Three's setFromUnitVectors(+Y, direction), including
        // its opposite-vector fallback axis and zero-length normalization.
        const w = 1 + y;
        if (w < 1e-8) {
          f.qx = 0;
          f.qy = 0;
          f.qz = -1;
          f.qw = 0;
        } else {
          const inverseLength = 1 / Math.hypot(z, x, w);
          f.qx = -z * inverseLength;
          f.qy = 0;
          f.qz = x * inverseLength;
          f.qw = w * inverseLength;
        }
      }
      const cached = refit ? null : (supportCache.get(prepared) ?? null);
      const selected = !refit && !cached ? asset.meshes.map(() => new Set()) : null;
      const groups = collect(frames, palettes, cached, refit);
      if (!Array.isArray(groups) || groups.length !== frames.length)
        throw new Error('Invalid collider groups');
      const fits = groups.map((group) => fitColliderGroup(group, selected));
      if (selected)
        supportCache.set(
          prepared,
          selected.map((set) => [...set]),
        );
      return fits;
    },
  };
}
