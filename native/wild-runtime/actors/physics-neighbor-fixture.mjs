import {createPairFixture} from './physics-pair-fixture.mjs';
import {multiply} from './actor-rig.mjs';

// Test-only adapter; the pair fixture owns the isolated solver.
export function createNeighborFixture({prepared, clip, ref, separation = 12}) {
  if (!prepared?.asset || !clip || !ref) throw TypeError('Invalid neighbor fixture input');
  const pair = createPairFixture({prepared, clip, ref, separation});
  try {
    const sk = prepared.asset.skeleton,
      nodes = sk?.nodes,
      order = sk?.order,
      skins = sk?.skins;
    if (!Array.isArray(nodes) || !Array.isArray(order) || !Array.isArray(skins) || pair.options.length !== 2)
      throw TypeError('Invalid neighbor skeleton');
    const joints = new Set();
    for (const skin of skins) for (const id of skin.joints) joints.add(id);
    let hip = -1;
    for (const id of order)
      if (joints.has(id) && nodes[id].name.replace(/^mixamorig[:_]?/, '') === 'Hips') hip = id;
    if (hip < 0) throw Error('Recovery skeleton lacks Hips');
    const options = pair.options.map((option) => {
      if (
        !(option.modelRoot instanceof Float64Array) ||
        option.modelRoot.length !== 16 ||
        !Array.isArray(option.standing) ||
        option.standing.length !== nodes.length
      )
        throw TypeError('Invalid standing pose');
      const world = nodes.map(() => new Float64Array(16));
      for (const id of order) {
        const local = option.standing[id];
        if (!(local instanceof Float64Array) || local.length !== 16)
          throw TypeError('Invalid standing matrix');
        const parent = nodes[id].parent;
        multiply(world[id], parent < 0 ? option.modelRoot : world[parent], local);
      }
      const h = world[hip],
        reference = {x: h[12], y: h[13], z: h[14]};
      if (!Number.isFinite(reference.x) || !Number.isFinite(reference.y) || !Number.isFinite(reference.z))
        throw RangeError('Nonfinite standing hip');
      return {...option, clip, contacts: {reference, solids: [], peers: []}};
    });
    return {solver: pair.solver, options, close: pair.close};
  } catch (error) {
    pair.close();
    throw error;
  }
}
