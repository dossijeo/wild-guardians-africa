import test from 'node:test';
import assert from 'node:assert/strict';
import {MeshBasicMaterial,Scene} from 'three';
import {visibleHorizonRegion,createWebGpuHorizon} from '../src/rendering/webgpu-horizon.js';
import {exteriorHorizonWater} from '../src/rendering/horizon-water-geometry.js';

const keys=new Set();
for(let x=-3;x<=1;x++)for(let z=1;z<=5;z++)keys.add(x+','+z);
const residency={forEachVisibleGround:fn=>keys.forEach(key=>fn(null,key))};
const region=visibleHorizonRegion(residency);
test('horizon uses the complete published square, with a one metre water seam',()=>{
 assert.deepEqual(region.bounds,[-168,24,72,264]);
 assert.equal(visibleHorizonRegion({forEachVisibleGround:fn=>keys.forEach(key=>{if(key!=='-1,3')fn(null,key);})}),null);
 // A 2 by 2 square centred on the southwest corner, in the native local frame.
 const point=(x,z)=>[x-region.cx*48,0,z-region.cz*48,0,1,0,1,1,1];
 const quad=[point(-169,23),point(-169,25),point(-167,25),point(-167,23)];
 const all=Float32Array.from([...quad[0],...quad[1],...quad[2],...quad[0],...quad[2],...quad[3]]);
 const exterior=exteriorHorizonWater(all,region);
 let area=0;
 for(let i=0;i<exterior.length;i+=27){
  const [a,b,c]=[i,i+9,i+18].map(k=>[exterior[k],exterior[k+2]]);
  area+=Math.abs((b[0]-a[0])*(c[1]-a[1])-(c[0]-a[0])*(b[1]-a[1]))/2;
  assert.ok([a,b,c].every(([x])=>x+region.cx*48<=-168)||[a,b,c].every(([,z])=>z+region.cz*48<=24));
 }
 assert.equal(area,3);
});

test('a later revision cannot publish a previously prepared horizon',async()=>{
 const scene=new Scene(),waterMaterial=new MeshBasicMaterial(),ground={create:()=>new MeshBasicMaterial()};
 let revision=1,admit,requested;
 const prepared=new Promise(resolve=>{requested=resolve;});
 const stream={status:()=>({sequence:7}),farVisualRevision:()=>revision,queryFarVisualChunk:async()=>({terrain:{biome:'canyons'}})};
 const worker={postMessage({id}){queueMicrotask(()=>this.onmessage({data:{id,data:{terrain:new Float32Array(27),water:new Float32Array()}}}));},terminate(){}};
 const admission={prepareTicket(){requested();return new Promise(resolve=>{admit=resolve;});},
  deferRelease(_,release){release();},deferCompilations(release){release();}};
 const errors=[];
 const owner=createWebGpuHorizon({scene,waterMaterial,ground,residency,stream,admission,waterColor:'#336699',biome:'canyons',wake(){},workerFactory:()=>worker,onError:e=>errors.push(e)});
 try{
  owner.update();await prepared;
  assert.equal(scene.children.length,0);
  revision++;admit({valid:()=>true});await new Promise(resolve=>setImmediate(resolve));
  owner.update();assert.equal(scene.children.length,0);assert.deepEqual(errors,[]);
 }finally{owner.dispose();waterMaterial.dispose();}
});

test('a changing near footprint never renders the old apron over its new terrain',async()=>{
 const scene=new Scene(),waterMaterial=new MeshBasicMaterial(),groundMaterial=new MeshBasicMaterial();
 let visible=['0,0','1,0'],created=0,disposed=0;
 groundMaterial.addEventListener('dispose',()=>disposed++);
 const worker={postMessage({id}){queueMicrotask(()=>this.onmessage({data:{id,data:{terrain:new Float32Array(27),water:new Float32Array()}}}));},terminate(){}};
 const stream={status:()=>({sequence:7}),farVisualRevision:()=>1,queryFarVisualChunk:async()=>({terrain:{biome:'desert'}})};
 const admission={prepareTicket:async()=>({valid:()=>true}),deferRelease(_,release){release();},deferCompilations(release){release();}};
 const owner=createWebGpuHorizon({scene,waterMaterial,ground:{create(){created++;return groundMaterial;}},
  residency:{forEachVisibleGround:fn=>visible.forEach(key=>fn(null,key))},stream,admission,
  waterColor:'#336699',biome:'desert',wake(){},workerFactory:()=>worker,onError:assert.fail});
 try{
  owner.update();await new Promise(resolve=>setImmediate(resolve));owner.update();
  assert.deepEqual(owner.status().region.bounds,[-24,-24,72,24]);
  const first=scene.children[0];
  visible.push('1,1');owner.invalidateRegion();owner.update();
  assert.equal(first.visible,false);assert.equal(owner.status().region,null);
  visible.push('0,1');owner.invalidateRegion();
  await new Promise(resolve=>setTimeout(resolve,110));
  owner.update();await new Promise(resolve=>setImmediate(resolve));owner.update();
  assert.deepEqual(owner.status().region.bounds,[-24,-24,72,72]);
  assert.equal(first.parent,null);assert.equal(scene.children.length,1);assert.equal(created,1);
 }finally{owner.dispose();waterMaterial.dispose();}
 assert.equal(disposed,1);assert.equal(scene.children.length,0);
});
