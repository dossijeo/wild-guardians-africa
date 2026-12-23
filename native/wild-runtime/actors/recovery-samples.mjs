import {decodeAnimalRecoveries} from './physics-recovery-bank.mjs';
import {createAnimalRecovery} from './physics-recovery-player.mjs';
import {createPhysicsPlayer} from './physics-player.mjs';

// ref.species is supplied by exportRig alongside the existing ref.manifest/ref.bytes.
export function recoverySamples(asset, ref) {
  if (typeof ref?.species !== 'string') throw new TypeError('Expected ref.species');
  const clip = decodeAnimalRecoveries(ref.manifest, ref.bytes).get(ref.species);
  if (!clip) throw new Error('Missing recovery clip: ' + ref.species);
  const {order, skins} = asset.skeleton;
  const joints = new Set(skins.flatMap((skin) => skin.joints));
  const bones = order.filter((id) => joints.has(id)); // Same order as check.mjs boneNames.
  const player = createPhysicsPlayer(asset);
  const walk = asset.clips.find((c) => c.name === 'Walking');
  const run = asset.clips.find((c) => c.name === 'Running');
  if (!walk || !run) throw new Error('Walking and Running clips required');
  function rigidPose(source) {
    return source.map((m) => {
      const out = m.slice();
      for (let col = 0; col < 3; col++) {
        const i = col * 4;
        const length = Math.hypot(out[i], out[i + 1], out[i + 2]);
        if (!(length > 0) || !Number.isFinite(length)) throw new Error('Invalid pose scale');
        for (let row = 0; row < 3; row++) out[i + row] /= length;
      }
      return out;
    });
  }
  player.sample(walk, walk.duration * 0.21);
  const standing = rigidPose(player.local);
  player.sample(run, run.duration * 0.58);
  const fallen = rigidPose(player.local);
  const recovery = createAnimalRecovery(asset, clip, standing, fallen);
  const identity = new Float64Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
  const select = (matrices) => bones.map((id) => Array.from(matrices[id]));
  const samples = [0, 0.325, 0.65, 0.783, 2.2, 3.717, 3.75, 3.9, 4.05, 5].map((age) => ({
    age,
    local: select(recovery.sample(age, identity).local),
  }));
  return {standing: select(standing), fallen: select(fallen), samples};
}
