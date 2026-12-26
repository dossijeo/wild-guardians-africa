import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {MeshStandardNodeMaterial,WebGPURenderer} from 'three/webgpu';
import {attribute,lights,texture,uniform} from 'three/tsl';
import {createWorldToonDecorator,worldArtOutput} from '../src/rendering/webgpu-world-art.js';
import {cameraClearanceMask,cameraHidesHit} from '../src/rendering/webgpu-camera-clearance.js';

test('eye clearance follows an individual rotated prop across translated chunks and compacted instances',()=>{
 const geometry=new THREE.InstancedBufferGeometry();
 for(const [name,width,values] of [['wgOffset',3,[4,1,2,20,1,2]],['wgScale',3,[2,1,-1,1,1,1]],['wgRotation',2,[0,1,1,0]]])
  geometry.setAttribute(name,new THREE.InstancedBufferAttribute(new Float32Array(values),width));
 const object=new THREE.Mesh(geometry);
 object.position.set(48,0,-48);object.updateMatrixWorld();
 Object.assign(object.userData,{cameraClearance:true,artMinCrown:new THREE.Vector4(-1,0,-1,0),artSizeLeaf:new THREE.Vector4(4,6,2,0)});
 const eye=new THREE.Vector3(52,4,-52.8),hit={object,instanceId:0};
 assert.equal(cameraHidesHit(hit,eye),true);
 assert.equal(cameraHidesHit({...hit,instanceId:1},eye),false);
 assert.equal(cameraHidesHit(hit,new THREE.Vector3(52,10,-52)),false);
 assert.equal(cameraHidesHit(hit,new THREE.Vector3(52,9.49,-52)),true);
 assert.equal(cameraHidesHit(hit,new THREE.Vector3(52,9.5,-52)),false);
 geometry.attributes.wgOffset.setXYZ(0,20,1,2);
 assert.equal(cameraHidesHit(hit,eye),false);
 geometry.dispose();object.material.dispose();
});

test('instanced world art reads model-space bounds, keeps alpha and builds with the real WebGPU backend',()=>{
 const geometry=new THREE.InstancedBufferGeometry().copy(new THREE.BoxGeometry(1,2,1));
 geometry.setAttribute('wgOffset',new THREE.InstancedBufferAttribute(new Float32Array([0,0,0]),3));
 geometry.setAttribute('wgScale',new THREE.InstancedBufferAttribute(new Float32Array([1,1,1]),3));
 geometry.setAttribute('wgRotation',new THREE.InstancedBufferAttribute(new Float32Array([1,0]),2));
 const material=new MeshStandardNodeMaterial({alphaTest:.35}),mesh=new THREE.Mesh(geometry,material);
 mesh.userData.artMinCrown=new THREE.Vector4(-.5,-1,-.5,.68);
 mesh.userData.artSizeLeaf=new THREE.Vector4(1,2,1,.8);
 mesh.userData.artWetGlow=new THREE.Vector2(.2,0);
 material.outputNode=worldArtOutput('manglares',{light:uniform(new THREE.Vector3(0,1,0)),night:uniform(0)},null,{props:true});
 material.maskNode=cameraClearanceMask();
 const canvas={width:1,height:1,style:{},addEventListener(){},removeEventListener(){},getContext(){return null;}};
 const renderer=new WebGPURenderer({canvas});renderer.hasFeature=()=>true;
 try{
  const builder=renderer.backend.createNodeBuilder(mesh,renderer);
  builder.scene=new THREE.Scene();builder.camera=new THREE.PerspectiveCamera();builder.build();
  assert.match(builder.vertexShader,/wgScale/);assert.match(builder.vertexShader,/wgRotation/);
  assert.match(builder.vertexShader,/wgOffset/);assert.match(builder.vertexShader,/dot\(/);
  assert.doesNotMatch(builder.fragmentShader,/52\.9829/);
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
