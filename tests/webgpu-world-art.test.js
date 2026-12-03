import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {MeshStandardNodeMaterial,WebGPURenderer} from 'three/webgpu';
import {uniform} from 'three/tsl';
import {worldArtOutput} from '../src/rendering/webgpu-world-art.js';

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
