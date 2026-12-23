import {createPhysicsPlayer} from './physics-player.mjs';
import {createRagdollCapture} from './physics-ragdoll-capture.mjs';
import {createBodySnapshot} from './physics-body-snapshot.mjs';
import {createBodyBinding} from './physics-body-binding.mjs';

// Offline numeric reference; no Three or shared pose buffers in the result.
export function bodySamples(asset, ref) {
  const links = ref?.RAGDOLL_LINKS,
    order = asset?.skeleton?.order;
  if (!Array.isArray(links) || links.length !== 14 || !Array.isArray(order) || !Array.isArray(asset?.clips))
    throw TypeError('Invalid body sample inputs');
  const find = (name) => {
    const a = asset.clips.filter((c) => c.name === name);
    if (a.length !== 1 || !Number.isFinite(a[0].duration) || a[0].duration <= 0)
      throw Error('Missing ' + name);
    return a[0];
  };
  const walk = find('Walking'),
    run = find('Running'),
    player = createPhysicsPlayer(asset);
  const restWorld = player.sample(null, 0).map((m) => m.slice());
  const root = new Float64Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 3, 2, -4, 1]);
  const capture = createRagdollCapture(asset, links, restWorld),
    snapshot = createBodySnapshot(asset, links, restWorld),
    binding = createBodyBinding(asset, links, restWorld);
  const walkingWorld = player.sample(walk, 0.1, root),
    captured = capture.capture(walkingWorld);
  const stored = {lengths: captured.lengths.slice(), offsets: captured.offsets.slice()};
  binding.bind(player.local, stored);
  const runningWorld = player.sample(run, 0.23, root),
    original = snapshot(runningWorld, stored, new Float64Array(98)),
    modified = original.slice();
  modified[0] += 0.11;
  modified[1] += 0.04;
  modified[2] -= 0.07;
  // A small Y rotation premultiplied onto the second rigid body's orientation.
  const i = 7 + 3,
    x = modified[i],
    y = modified[i + 1],
    z = modified[i + 2],
    w = modified[i + 3],
    s = Math.sin(0.06),
    c = Math.cos(0.06);
  let qx = c * x + s * z,
    qy = c * y + s * w,
    qz = c * z - s * x,
    qw = c * w - s * y;
  const n = Math.hypot(qx, qy, qz, qw);
  if (!Number.isFinite(n) || !n) throw Error('Invalid body quaternion');
  modified[i] = qx / n;
  modified[i + 1] = qy / n;
  modified[i + 2] = qz / n;
  modified[i + 3] = qw / n;
  player.sample(walk, 0.31, root);
  const local = player.local.map((m) => m.slice()),
    cases = [];
  for (const weight of [0, 0.35, 1]) {
    const frame = binding.apply(local, root, modified, weight);
    cases.push({weight, world: order.map((id) => Array.from(frame.world[id]))});
  }
  return {original: Array.from(original), modified: Array.from(modified), cases};
}
