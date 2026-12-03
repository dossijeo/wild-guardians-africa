import test from 'node:test';
import assert from 'node:assert/strict';
import {PerspectiveCamera,Scene,LinearSRGBColorSpace} from 'three';
import {MeshBasicNodeMaterial,WebGPURenderer} from 'three/webgpu';
import {vec4} from 'three/tsl';
import {createWebGpuRegionalGround} from '../src/rendering/webgpu-regional-ground.js';

test('adjacent resident footprints retain one regional grid and release their own seam and material',async()=>{
 const state={biome:'sabana',time:100,day:1},terrain={biome:'savanna',seed:123};
 const bounds={minX:-432,minZ:-432,maxX:432,maxZ:432};
 const positions=new Float32Array([-432,0,-432,-432,1,432,432,0,-432]),indices=new Uint32Array([0,1,2]);
 const colorMap={bounds,width:2,height:2,data:new Uint8Array(16),waterColor:[.1,.2,.3]};
 const field={bounds,nx:1,nz:1,colors:new Float32Array(9),colorMap,positions,indices};
 const signal=new AbortController().signal;
 let grids=0,seams=0,materialsReleased=0;
 const provider=createWebGpuRegionalGround({state,profile:{},quality:'media',ground:{create(){
  const m=new MeshBasicNodeMaterial();m.outputNode=vec4(1);m.addEventListener('dispose',()=>materialsReleased++);return m;
 }},readSpecies:async()=>[{slot:0,localBase:[0,0,0]}],load:async request=>{
  assert.deepEqual(request.spatialTerrain,terrain);
  if(request.nearBounds){seams++;return {data:{positions,indices}};}
  assert.equal(request.step,16);assert.equal(request.colorMapStep,4);grids++;return {data:{ground:field}};
 }});
 const build=(cx,x)=>provider.build({terrain,signal,target:{cx,cz:0,bounds:[x,-24,x+48,24]}});
 const a=await build(1,24),b=await build(2,72);
 const shared=a.root.children[0].geometry;let released=0;shared.addEventListener('dispose',()=>released++);
 try{
  assert.equal(b.root.children[0].geometry,shared);assert.equal(grids,1);assert.equal(seams,2);
  assert.notEqual(a.root.children[1].geometry,b.root.children[1].geometry);
  assert.ok(a.root.children[0].material.maskNode);assert.equal(a.root.children[1].material.maskNode,null);
  assert.deepEqual([...a.root.children[1].geometry.attributes.normal.array],[0,1,0,0,1,0,0,1,0]);
  const renderer=new WebGPURenderer({canvas:{width:832,height:512}});renderer.outputColorSpace=LinearSRGBColorSpace;renderer.hasFeature=()=>false;
  for(const [index,mesh] of a.root.children.entries()){
   const builder=renderer.backend.createNodeBuilder(mesh,renderer);
   builder.scene=new Scene();builder.camera=new PerspectiveCamera();builder.build();
   assert.match(builder.fragmentShader,/textureSample/);
   if(index===0)assert.match(builder.fragmentShader,/discard;/);
  }
  provider.update();state.time=400;provider.update();
  a.release();assert.equal(released,0);assert.equal(materialsReleased,2);
  provider.dispose();assert.equal(released,0);
 }finally{b.release();}
 assert.equal(released,1);assert.equal(materialsReleased,4);
});