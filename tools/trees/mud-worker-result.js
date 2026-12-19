import {BufferAttribute, BufferGeometry} from 'three';
import {mudPatchGeometry} from '../../src/rendering/mud-patches.js';
import {computeMudEdgeSteps} from '../../src/rendering/mangrove-mud-edge-data.js';
import {mudSnapshotField} from './mud-worker-input.js';

export function buildMudWorkerResult(input) {
  const patch = mudPatchGeometry(mudSnapshotField(input), input.cx, input.cz, input.scale);
  if (!patch) return null;
  const {position, normal, uv} = patch.attributes;
  const result = {position: position.array, normal: normal.array, uv: uv.array, userData: patch.userData};
  try {
    if (!input.edgeTerrain) return result;
    const terrain = new BufferGeometry();
    try {
      terrain.setAttribute('position', new BufferAttribute(input.edgeTerrain.positions, 3));
      terrain.setIndex(new BufferAttribute(input.edgeTerrain.indices, 1));
      terrain.computeVertexNormals();
      const work = computeMudEdgeSteps({
        gp: terrain.attributes.position, gn: terrain.attributes.normal, p: position,
        origin: [input.cx * 48, input.cz * 48], outlines: patch.userData.mudOutlines
      });
      let step;
      do { step = work.next(); } while (!step.done);
      result.normal = step.value.normals;
      result.edge = step.value.edges;
      return result;
    } finally { terrain.dispose(); }
  } finally { patch.dispose(); }
}

export function mudResultBuffers(result) {
  if (!result) return [];
  const buffers = [result.position.buffer, result.normal.buffer, result.uv.buffer];
  if (result.edge) buffers.push(result.edge.buffer);
  return buffers;
}
