import {createPhysicsPalette} from './physics-palette.mjs';
import {samplePhysicsPoint} from './physics-points.mjs';
import {readRotation, rotatePoint, blendRotation} from './physics-body-math.mjs';
import {createRescueIK} from './physics-rescue-ik.mjs';

// Compiled once from standing/fallen worlds. No input pose is mutated.
export function createRescueLimbs({ctx, prepared, bones, modelRoot, standingWorld, fallenWorld}) {
  const asset = prepared?.asset,
    nodes = asset?.skeleton?.nodes,
    meshes = asset?.meshes,
    skins = asset?.skeleton?.skins,
    samples = prepared?.samples;
  if (
    !Array.isArray(nodes) ||
    !Array.isArray(meshes) ||
    !Array.isArray(skins) ||
    !Array.isArray(samples) ||
    !(bones instanceof Map) ||
    !(modelRoot instanceof Float64Array) ||
    !Array.isArray(standingWorld) ||
    !Array.isArray(fallenWorld) ||
    typeof ctx?.surface !== 'function'
  )
    throw TypeError('Invalid rescue limbs');
  const resolve = (name, required = true) => {
    const entry = bones.get(name);
    if (!entry && required) throw Error('Missing rescue bone ' + name);
    return entry?.id;
  };
  const pos = (world, id) => new Float64Array([world[id][12], world[id][13], world[id][14]]);
  const delta = (a, b) => {
    const out = new Float64Array([a[0] - b[0], a[1] - b[1], a[2] - b[2]]),
      n = Math.hypot(out[0], out[1], out[2]);
    if (n) {
      out[0] /= n;
      out[1] /= n;
      out[2] /= n;
    }
    return out;
  };
  const quat = (world, id) => readRotation(world[id], new Float64Array(4));
  const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  const facing = readRotation(modelRoot, new Float64Array(4)),
    forward = rotatePoint(facing, 0, 0, 1, new Float64Array(3)),
    sideways = rotatePoint(facing, 1, 0, 0, new Float64Array(3));
  const palettes = createPhysicsPalette(asset).update(standingWorld),
    point = new Float64Array(3);
  function make(side, kind) {
    const upper = resolve(side + (kind === 'leg' ? 'UpLeg' : 'Arm'), kind === 'leg'),
      knee = resolve(side + (kind === 'leg' ? 'Leg' : 'ForeArm'), kind === 'leg'),
      foot = resolve(side + (kind === 'leg' ? 'Foot' : 'Hand'), kind === 'leg');
    if (upper === undefined || knee === undefined || foot === undefined) return null;
    const a = pos(standingWorld, upper),
      b = pos(standingWorld, knee),
      f = pos(standingWorld, foot),
      fa = pos(fallenWorld, upper),
      fb = pos(fallenWorld, knee),
      ff = pos(fallenWorld, foot);
    return {
      upper,
      knee,
      foot,
      length1: distance(a, b),
      length2: distance(b, f),
      supportTarget: f,
      supportOrientation: quat(standingWorld, foot),
      fallenTarget: ff,
      fallenOrientation: quat(fallenWorld, foot),
      fallenPole: delta(fb, fa),
      target: new Float64Array(3),
      poleWorld: new Float64Array(3),
      contactOrientation: new Float64Array(4),
    };
  }
  const legs = ['Left', 'Right'].map((side) => make(side, 'leg'));
  let clearance = Infinity;
  for (const leg of legs)
    clearance = Math.min(
      clearance,
      leg.supportTarget[1] - ctx.surface(leg.supportTarget[0], leg.supportTarget[2]),
    );
  for (const leg of legs)
    leg.supportTarget[1] =
      ctx.surface(leg.supportTarget[0], leg.supportTarget[2]) + Math.max(0.05, clearance);
  const arms = [];
  for (let i = 0; i < 2; i++) {
    const side = i === 0 ? 'Left' : 'Right',
      arm = make(side, 'arm');
    if (!arm) continue;
    const sign = i === 0 ? 1 : -1,
      length = arm.length1 + arm.length2,
      handY = arm.supportTarget[1];
    for (let k = 0; k < 3; k++)
      arm.supportTarget[k] =
        legs[i].supportTarget[k] + forward[k] * length * 0.45 + sideways[k] * sign * length * 0.12;
    let handClearance = 0.07;
    for (let m = 0; m < meshes.length; m++) {
      const mesh = meshes[m],
        skin = skins[mesh.skin];
      for (const index of samples[m]) {
        let best = 0;
        for (let k = 1; k < 4; k++)
          if (mesh.weights[index * 4 + k] > mesh.weights[index * 4 + best]) best = k;
        let id = skin.joints[mesh.joints[index * 4 + best]],
          steps = 0;
        while (id >= 0 && id !== arm.foot) {
          if (++steps > nodes.length) throw Error('Cyclic skeleton');
          id = nodes[id].parent;
        }
        if (id === arm.foot) {
          samplePhysicsPoint(mesh, palettes[mesh.skin], index, point);
          handClearance = Math.max(handClearance, handY - point[1] + 0.01);
        }
      }
    }
    arm.supportTarget[1] = ctx.surface(arm.supportTarget[0], arm.supportTarget[2]) + handClearance;
    const poleLength = Math.hypot(sign, -0.3);
    arm.basePole = rotatePoint(facing, sign / poleLength, 0, -0.3 / poleLength, new Float64Array(3));
    arms.push(arm);
  }
  const solve = createRescueIK(ctx, asset),
    smooth = (t) => {
      t = Math.max(0, Math.min(1, t));
      return t * t * (3 - 2 * t);
    };
  function applyGroup(limb, brace, weight, pole) {
    for (let i = 0; i < 3; i++) {
      limb.target[i] = limb.fallenTarget[i] * (1 - brace) + limb.supportTarget[i] * brace;
      limb.poleWorld[i] = pole[i] * brace + limb.fallenPole[i] * (1 - brace);
    }
    const n = Math.hypot(limb.poleWorld[0], limb.poleWorld[1], limb.poleWorld[2]);
    if (n) for (let i = 0; i < 3; i++) limb.poleWorld[i] /= n;
    blendRotation(limb.fallenOrientation, limb.supportOrientation, brace, limb.contactOrientation);
    solve(limb, weight);
  }
  return function applyLimbs(t, brace) {
    if (!Number.isFinite(t) || !Number.isFinite(brace)) throw TypeError('Invalid recovery progress');
    const footWeight = 1 - smooth((t - 0.85) / 0.15),
      handWeight = 1 - smooth((t - 0.48) / 0.3);
    for (const leg of legs) applyGroup(leg, brace, footWeight, forward);
    for (const arm of arms) applyGroup(arm, brace, handWeight, arm.basePole);
  };
}
