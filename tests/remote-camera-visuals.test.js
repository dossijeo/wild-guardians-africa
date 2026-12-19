import test from 'node:test';
import assert from 'node:assert/strict';
import { Scene, PerspectiveCamera } from 'three';
import { WebGPURenderer } from 'three/webgpu';
import { createWebGpuNativeSky } from '../src/rendering/webgpu-native-sky.js';
import { createWebGpuBlessingVfx } from '../src/rendering/webgpu-blessing-vfx.js';

function renderer() {
 const result = new WebGPURenderer({ canvas: { width:1,height:1,style:{},addEventListener(){},removeEventListener(){},getContext(){return null;} } });
 result.hasFeature = () => true;
 return result;
}
function build(renderer, mesh, scene) {
 const builder = renderer.backend.createNodeBuilder(mesh, renderer);
 builder.scene = scene; builder.camera = new PerspectiveCamera(); builder.build();
 return builder;
}
test('sky WGSL reads the live camera basis and projection without CPU camera sampling', async () => {
 const scene = new Scene(), sky = createWebGpuNativeSky({ scene,
  fetchImpl: async url => url.includes('skies.json') ? { ok:true,json:async()=>({panoramas:[{url:'day'},{url:'night'}]}) } : { ok:true,arrayBuffer:async()=>new ArrayBuffer(1) },
  prepare: async () => ({image:{width:1,height:1,pixels:new Uint8Array([1,2,3,128])}}),
 });

 try {
  assert.equal(await sky.ready, true);
  sky.update({ isPerspectiveCamera:true, updateMatrixWorld(){throw Error('CPU camera sampling');} }, {elapsed:0});
  const mesh=scene.getObjectByName('panorama-sky');
  assert.equal(mesh.frustumCulled,false);
  assert.equal(mesh.material.depthTest,false);
  assert.equal(mesh.material.depthWrite,false);
  assert.ok(mesh.renderOrder < -1000); // behind the mountain backdrop
  assert.deepEqual([...mesh.geometry.getAttribute('position').array],[-1,-1,0,3,-1,0,-1,3,0]);
  const builder = build(renderer(),mesh,scene);
  assert.doesNotMatch(builder.vertexShader,/cameraViewMatrix|cameraProjectionMatrix|modelWorldMatrix/);
  assert.match(builder.fragmentShader,/cameraWorldMatrix/);
  assert.match(builder.fragmentShader,/cameraProjectionMatrixInverse/);
 } finally { sky.dispose(); }
});
test('blessing billboard WGSL reads the live camera basis without a CPU prepare dependency', () => {
 const scene = new Scene(), effect = createWebGpuBlessingVfx({scene,state:{elapsed:0,plants:[],structures:[],events:[]},residency:{get:()=>null}});
 try {
  effect.prepare({updateWorldMatrix(){throw Error('CPU camera sampling');}});
  const mesh = scene.children.find(item=>item.isMesh);
  const builder = build(renderer(),mesh,scene);
  // The sprite is expanded in clip space after the live view transform.
  assert.match(builder.vertexShader,/cameraViewMatrix/);
  assert.match(builder.vertexShader,/cameraProjectionMatrix/);
 } finally { effect.dispose(); }
});
