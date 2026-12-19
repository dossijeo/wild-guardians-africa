import test from 'node:test';
import assert from 'node:assert/strict';
import { BufferGeometry, Camera, Mesh, MeshBasicMaterial, Scene } from 'three';
import RenderObjects from '../node_modules/three/src/renderers/common/RenderObjects.js';
import { installGeometryRetirement } from '../src/rendering/webgpu-geometry-lifetime.js';

test('shared colour and shadow passes release retired geometry and follow replacements', () => {
  const renderer = { backend: {} };
  const releases = [];
  const nodes = { getCacheKey: () => 0, delete() {} };
  const bindings = { delete(draw) { releases.push(draw); } };
  const objects = renderer._objects = new RenderObjects(renderer, nodes, {}, { delete() {} }, bindings, {});
  installGeometryRetirement(renderer);
  const scene = new Scene(), camera = new Camera(), lights = {}, context = {};
  const shared = new MeshBasicMaterial(), shadow = new MeshBasicMaterial();
  function get(mesh, material = shared) {
    renderer._currentSourceMaterial = material === shared ? null : shared;
    return objects.get(mesh, material, scene, camera, lights, context, null);
  }
  const first = new Mesh(new BufferGeometry(), shared), second = new Mesh(new BufferGeometry(), shared);
  const colour = get(first), depth = get(first, shadow), other = get(second);
  first.geometry.dispose();
  assert.deepEqual(releases, [colour, depth]);
  assert.equal(get(second), other);
  assert.notEqual(get(first), colour);
  const original = second.geometry;
  second.geometry = new BufferGeometry();
  assert.equal(get(second), other);
  original.dispose();
  assert.equal(releases.length, 2);
  second.geometry.dispose();
  assert.equal(releases[2], other);
  shared.dispose();
  first.geometry.dispose();
  shadow.dispose();
  assert.equal(releases.length, 4);
});
