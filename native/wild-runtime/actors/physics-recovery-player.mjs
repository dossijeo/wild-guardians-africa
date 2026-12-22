import {samplePhysicsTrack} from './physics-clips.mjs';
import {createPhysicsPalette} from './physics-palette.mjs';
import {readRotation, blendRotation, setRotation} from './physics-body-math.mjs';
import {multiply} from './actor-rig.mjs';

// AuthoredBeastRecovery without surface and solid-contact corrections.
export function createAnimalRecovery(asset, clip, standing, fallen) {
  const sk = asset?.skeleton,
    nodes = sk?.nodes;
  if (
    !Array.isArray(nodes) ||
    !Array.isArray(sk.order) ||
    !Array.isArray(sk.skins) ||
    !clip ||
    !Number.isFinite(clip.duration) ||
    clip.duration <= 0 ||
    !Array.isArray(clip.tracks)
  )
    throw new TypeError('Invalid recovery asset or clip');
  const count = nodes.length;
  function validMatrices(list) {
    if (!Array.isArray(list) || list.length !== count) throw new TypeError('Invalid recovery matrices');
    for (const m of list) {
      if (!(m instanceof Float64Array) || m.length !== 16) throw new TypeError('Invalid recovery matrix');
      for (let i = 0; i < 16; i++)
        if (!Number.isFinite(m[i])) throw new RangeError('Nonfinite recovery matrix');
    }
  }
  validMatrices(standing);
  validMatrices(fallen);
  const local = standing.map((m) => m.slice()),
    world = nodes.map(() => new Float64Array(16));
  const ids = new Set();
  for (const skin of sk.skins) for (const id of skin.joints) ids.add(id);
  const byName = new Map();
  for (const id of sk.order) if (ids.has(id)) byName.set(nodes[id].name, id);
  let hip = -1;
  for (const [name, id] of byName) if (name.replace(/^mixamorig[:_]?/, '') === 'Hips') hip = id;
  if (hip < 0) throw new Error('Recovery skeleton lacks Hips');
  // Keep the two endpoint poses as quaternion + translation, once per joint.
  function endpoint(m) {
    const pose = readRotation(m, new Float64Array(7));
    for (let i = 0; i < 3; i++) pose[4 + i] = m[12 + i];
    return pose;
  }
  const joints = Array.from(ids, (id) => ({
    id,
    up: endpoint(standing[id]),
    down: endpoint(fallen[id]),
    rotation: null,
    translation: null,
  }));
  const byId = new Map(joints.map((joint) => [joint.id, joint]));
  for (const track of clip.tracks) {
    const dot = track.name?.lastIndexOf('.') ?? -1;
    const name = dot < 0 ? track.name : track.name.slice(0, dot);
    const property = dot < 0 ? '' : track.name.slice(dot + 1);
    const id = byName.get(name);
    if (
      id === undefined ||
      !['rotation', 'translation'].includes(track.path) ||
      (property && property !== (track.path === 'rotation' ? 'quaternion' : 'position'))
    )
      throw new Error('Invalid recovery channel ' + track.name);
    const joint = byId.get(id);
    if (joint[track.path]) throw Error('Duplicate recovery channel ' + track.name);
    joint[track.path] = track;
  }
  const hipTrack = byId.get(hip).translation;
  if (!hipTrack) throw new Error('Recovery clip lacks hips');
  const sample = new Float32Array(4),
    offset = new Float64Array(3);
  samplePhysicsTrack(hipTrack, clip.duration, sample);
  for (let i = 0; i < 3; i++) offset[i] = standing[hip][12 + i] - sample[i];
  const palette = createPhysicsPalette(asset),
    result = {local, world, palettes: palette.palettes};
  const mixed = new Float64Array(4);
  const entryDuration = 0.65,
    playDuration = 3.1,
    exitDuration = 0.3;
  const duration = entryDuration + playDuration + exitDuration;
  const smooth = (value) => {
    const t = Math.max(0, Math.min(1, value));
    return t * t * (3 - 2 * t);
  };
  return {
    duration,
    sample(age, modelRoot) {
      if (!Number.isFinite(age) || age < 0 || !(modelRoot instanceof Float64Array) || modelRoot.length !== 16)
        throw new TypeError('Invalid recovery sample');
      for (let i = 0; i < 16; i++) if (!Number.isFinite(modelRoot[i])) throw new RangeError('Invalid root');
      const playAge = age - entryDuration;
      const entry = smooth(age / entryDuration),
        exit = smooth((playAge - playDuration) / exitDuration);
      const time = Math.max(0, Math.min(1, playAge / playDuration)) * clip.duration;
      for (let i = 0; i < joints.length; i++) {
        const {id, up, down, rotation, translation} = joints[i],
          m = local[id];
        if (translation) samplePhysicsTrack(translation, time, sample);
        for (let k = 0; k < 3; k++) {
          const value = translation ? sample[k] + (id === hip ? offset[k] : 0) : up[4 + k];
          m[12 + k] =
            entry < 1 ? value + (down[4 + k] - value) * (1 - entry) : value + (up[4 + k] - value) * exit;
        }
        if (rotation) samplePhysicsTrack(rotation, time, sample);
        const q = rotation ? sample : up;
        // The entry and exit windows never overlap.
        if (entry < 1) blendRotation(q, down, 1 - entry, mixed);
        else if (exit > 0) blendRotation(q, up, exit, mixed);
        setRotation(m, entry < 1 || exit > 0 ? mixed : q);
      }
      for (let i = 0; i < sk.order.length; i++) {
        const id = sk.order[i],
          parent = nodes[id].parent;
        multiply(world[id], parent < 0 ? modelRoot : world[parent], local[id]);
      }
      palette.update(world);
      return result;
    },
  };
}
