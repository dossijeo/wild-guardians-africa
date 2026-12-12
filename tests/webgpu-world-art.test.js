import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {MeshStandardNodeMaterial,WebGPURenderer} from 'three/webgpu';
import {attribute,lights,texture,uniform} from 'three/tsl';
import {createWorldToonDecorator,worldArtOutput} from '../src/rendering/webgpu-world-art.js';

test('instanced world art reads model-space bounds, keeps alpha and builds with the real WebGPU backend',()=>{
 const geometry=new THREE.InstancedBufferGeometry().copy(new THREE.BoxGeometry(1,2,1));
 geometry.setAttribute('wgScale',new THREE.InstancedBufferAttribute(new Float32Array([1,1,1]),3));
 geometry.setAttribute('wgRotation',new THREE.InstancedBufferAttribute(new Float32Array([1,0]),2));
 const material=new MeshStandardNodeMaterial({alphaTest:.35}),mesh=new THREE.Mesh(geometry,material);
 mesh.userData.artMinCrown=new THREE.Vector4(-.5,-1,-.5,.68);
 mesh.userData.artSizeLeaf=new THREE.Vector4(1,2,1,.8);
 mesh.userData.artWetGlow=new THREE.Vector2(.2,0);
 material.outputNode=worldArtOutput('manglares',{light:uniform(new THREE.Vector3(0,1,0)),night:uniform(0)},null,{props:true});
 const canvas={width:1,height:1,style:{},addEventListener(){},removeEventListener(){},getContext(){return null;}};
 const renderer=new WebGPURenderer({canvas});renderer.hasFeature=()=>true;
 try{
  const builder=renderer.backend.createNodeBuilder(mesh,renderer);
  builder.scene=new THREE.Scene();builder.camera=new THREE.PerspectiveCamera();builder.build();
  assert.match(builder.vertexShader,/wgScale/);assert.match(builder.vertexShader,/wgRotation/);
  assert.match(builder.fragmentShader,/fwidth/);assert.match(builder.fragmentShader,/discard/);
 }finally{geometry.dispose();material.dispose();}
});

test('world toon grading preserves the worker albedo, crop emission and shared material variants',()=>{
 const map=new THREE.DataTexture(new Uint8Array([128,90,52,255]),1,1);
 map.minFilter=map.magFilter=THREE.LinearFilter;
 const environment={day:texture(map),dark:texture(map),night:uniform(0),light:uniform(new THREE.Vector3(0,1,0)),reflectionReady:uniform(1)};
 const decorate=createWorldToonDecorator('desierto',environment,null);
 const worker=new MeshStandardNodeMaterial({metalness:1}),matte=new MeshStandardNodeMaterial(),crop=new MeshStandardNodeMaterial();
 const geometry=new THREE.BoxGeometry(),canvas={width:1,height:1,style:{},addEventListener(){},removeEventListener(){},getContext(){return null;}};
 const renderer=new WebGPURenderer({canvas});renderer.hasFeature=()=>true;renderer.outputColorSpace=THREE.LinearSRGBColorSpace;
 try{
  worker.colorNode=attribute('wgOriginalColor','vec4');geometry.setAttribute('wgOriginalColor',new THREE.Float32BufferAttribute(new Float32Array(geometry.attributes.position.count*4).fill(.8),4));
  decorate(worker,'worker');decorate(matte,'worker');assert.equal(worker.outputNode,matte.outputNode);
  matte.userData.matteWorkerBody=true;decorate(matte,'worker');assert.notEqual(worker.outputNode,matte.outputNode);
  crop.emissiveNode=attribute('iBlessing','vec4').rgb;geometry.setAttribute('iBlessing',geometry.attributes.wgOriginalColor);
  decorate(crop,'crop');assert.notEqual(crop.outputNode,worker.outputNode);
  for(const [material,attributeName] of [[worker,'wgOriginalColor'],[crop,'iBlessing']]){
   const builder=renderer.backend.createNodeBuilder(new THREE.Mesh(geometry,material),renderer);
   builder.scene=new THREE.Scene();builder.camera=new THREE.PerspectiveCamera();builder.lightsNode=lights([]);builder.build();
   assert.match(builder.vertexShader,new RegExp(attributeName));
   assert.match(builder.fragmentShader,/textureSampleLevel/);assert.match(builder.fragmentShader,/sRGBTransferOETF/);
  }
 }finally{geometry.dispose();worker.dispose();matte.dispose();crop.dispose();map.dispose();}
});
