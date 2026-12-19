import test from 'node:test';
import assert from 'node:assert/strict';
import {DataTexture,PerspectiveCamera,Vector3,Scene,LinearSRGBColorSpace} from 'three';
import {MeshBasicNodeMaterial,WebGPURenderer} from 'three/webgpu';
import {texture,uniform,vec4} from 'three/tsl';
import {createWebGpuWaterMaterial} from '../src/rendering/webgpu-water-material.js';
import {createWebGpuLavaMaterial} from '../src/rendering/webgpu-lava-material.js';
import {createWebGpuRegionalGround} from '../src/rendering/webgpu-regional-ground.js';

for(const [biome,id] of [['sabana','savanna'],['gran-rio','grand_river'],['volcanes','volcanoes']])
test(biome+' shares the regional grid and shades its seam and horizon with the live fluid',async()=>{
 const state={biome,time:100,day:1},terrain={biome:id,seed:123};
 const bounds={minX:-432,minZ:-432,maxX:432,maxZ:432};
 const positions=new Float32Array([-432,0,-432,-432,1,432,432,0,-432]),indices=new Uint32Array([0,1,2]);
 const colorMap={bounds,width:2,height:2,data:new Uint8Array(16),waterColor:[.1,.2,.3]};
 const field={bounds,nx:1,nz:1,colors:new Float32Array(9),colorMap,positions,indices};
 const signal=new AbortController().signal;
 let grids=0,seams=0,materialsReleased=0;
 const atlas=new DataTexture(),clockNode=uniform(0);
 const environment={day:texture(atlas),dark:texture(atlas),slope:texture(atlas),
  night:uniform(0),blend:uniform(1),light:uniform(new Vector3(0,1,0))};
 const waterMaterial=biome==='volcanes'?createWebGpuLavaMaterial({color:'#ae3412',seed:123,clockNode,clip:false}):
  createWebGpuWaterMaterial({color:'#3baacd',seed:123,clockNode,environment,globalSurface:true,biome});
 const provider=createWebGpuRegionalGround({state,profile:{},quality:'media',waterMaterial,ground:{create(){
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
  assert.equal(a.root.children.length,4);
  for(const i of [0,1]){
   const land=a.root.children[i],water=a.root.children[i+2];
   assert.equal(water.geometry,land.geometry);
   assert.equal(water.userData.nativeFluid,'horizon');
   assert.notEqual(water.material,waterMaterial);
   assert.deepEqual(water.material._wgFluidOffset,waterMaterial._wgFluidOffset);
   assert.equal(waterMaterial.maskNode,null);
  }
  assert.deepEqual([...a.root.children[1].geometry.attributes.normal.array],[0,1,0,0,1,0,0,1,0]);
  const renderer=new WebGPURenderer({canvas:{width:832,height:512}});renderer.outputColorSpace=LinearSRGBColorSpace;renderer.hasFeature=()=>false;
  for(const [index,mesh] of a.root.children.entries()){
   const builder=renderer.backend.createNodeBuilder(mesh,renderer);
   builder.scene=new Scene();builder.camera=new PerspectiveCamera();builder.build();
   assert.match(builder.fragmentShader,/textureSample/);
   assert.match(builder.fragmentShader,/discard;/);
   if(index>=2){
    if(biome!=='volcanes')assert.ok(builder.uniforms.fragment.some(u=>u.node.value===atlas),'sky reflection on both grid and seam');
    assert.ok(builder.uniforms.fragment.some(u=>u.node===clockNode),'uses the live fluid clock');
   }
  }
  provider.update();state.time=400;provider.update();
  a.release();assert.equal(released,0);assert.equal(materialsReleased,2);
  provider.dispose();assert.equal(released,0);
 }finally{b.release();waterMaterial.dispose();atlas.dispose();}
 assert.equal(released,1);assert.equal(materialsReleased,4);
});
test('the estuary keeps an optical bed across footprint changes and cuts its surface at the actual near rectangle',async()=>{
 const state={biome:'manglares',time:100,day:1},signal=new AbortController().signal;
 const atlas=new DataTexture(),environment={day:texture(atlas),dark:texture(atlas),slope:texture(atlas),
  night:uniform(0),blend:uniform(1),light:uniform(new Vector3(0,1,0))};
 const waterMaterial=createWebGpuWaterMaterial({color:'#479A6C',seed:123,clockNode:uniform(0),environment,globalSurface:true,biome:'manglares'});
 const bounds={minX:-432,minZ:-432,maxX:432,maxZ:432},positions=new Float32Array([-432,0,-432,-432,1,432,432,0,-432]),indices=new Uint32Array([0,1,2]);
 const colorMap={bounds,width:2,height:2,data:new Uint8Array(16)},waterBed={minX:-432,minZ:-432,width:864,height:864,nx:2,nz:2,lo:2,span:1.17,bytes:new Uint8Array(16)};
 const field={bounds,nx:1,nz:1,colors:new Float32Array(9),colorMap,waterBed,positions,indices};
 const provider=createWebGpuRegionalGround({state,profile:{},quality:'media',ground:{createFarMaterial(){const m=new MeshBasicNodeMaterial();m.outputNode=vec4(1);return m;}},
  waterMaterial,readSpecies:async()=>[{slot:0,localBase:[0,0,0]}],load:async request=>{
   if(request.nearBounds)return {data:{positions,indices}};
   assert.equal(request.regionalWaterBed,true);assert.equal(request.colorMapStep,2);assert.equal(request.step,32);
   return {data:{ground:field}};
  }});
 const build=(cx,hole)=>provider.build({terrain:{biome:'mangrove',seed:123},signal,target:{cx,cz:0,bounds:hole}});
 const a=await build(1,[-24,-24,24,24]),b=await build(2,[24,-72,120,72]);
 const [first,second]=[a,b].map(item=>item.root.children[2]);
 let released=0;first.material.bedMap.addEventListener('dispose',()=>released++);
 try{
  assert.equal(first.material,second.material);assert.notEqual(first.geometry,second.geometry);
  assert.equal(first.material.bedMap.image.data,waterBed.bytes);assert.equal(first.material.depthWrite,false);
  const pos=second.geometry.attributes.position,ids=second.geometry.index.array;
  let area=0;
  for(let i=0;i<ids.length;i+=3){
   const [a,b,c]=Array.from(ids.slice(i,i+3),j=>[pos.getX(j),pos.getZ(j)]);
   const xs=[a[0],b[0],c[0]],zs=[a[1],b[1],c[1]];
   assert.ok(Math.max(...xs)<=24||Math.min(...xs)>=120||Math.max(...zs)<=-72||Math.min(...zs)>=72);
   area+=Math.abs((b[0]-a[0])*(c[1]-a[1])-(c[0]-a[0])*(b[1]-a[1]))/2;
  }
  assert.equal(area,864*864-96*144);
  const renderer=new WebGPURenderer({canvas:{width:832,height:512}});renderer.hasFeature=()=>false;
  const builder=renderer.backend.createNodeBuilder(first,renderer);builder.scene=new Scene();builder.camera=new PerspectiveCamera();builder.build();
  assert.match(builder.fragmentShader,/discard;/);assert.match(builder.fragmentShader,/65280/);
  a.release();provider.dispose();assert.equal(released,0);
 }finally{b.release();waterMaterial.dispose();atlas.dispose();}
 assert.equal(released,1);
});
