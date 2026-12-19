import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {Color,Scene,Texture} from 'three';
import {createRegionalTrees} from '../src/rendering/webgpu-regional-trees.js';
const species=JSON.parse(readFileSync(new URL('../public/content/far-vegetation.json',import.meta.url))).biomes.mangrove;
const turn=()=>new Promise(resolve=>setImmediate(resolve));
const tree=(id,slot)=>({id,slot,x:150,z:80,y:3,yaw:0,scale:1});
function fixture(){
 const scene=new Scene(),visible=new Set(['resident']),errors=[],tickets=[];
 let leases=0;
 const atlas={async acquire(slot){
  leases++;return {metadata:species[slot],day:new Texture(),night:new Texture(),release(){leases--;}};
 }};
 const admission={prepareAndPublish(root,{signal},commit){
  return new Promise(resolve=>{tickets.push(()=>{commit();resolve();});signal.addEventListener('abort',resolve,{once:true});});
 },deferRelease(_,fn){fn();}};
 const grid=createRegionalTrees({scene,biome:{hasVisibleProp:id=>visible.has(id)},atlas,admission,range:330,
  fogColor:new Color(),onChange(){},onError:e=>errors.push(e)});
 return {scene,grid,tickets,visible,errors,leases:()=>leases};
}
test('regional trees reuse one batch per species and yield to published models and suppression',async()=>{
 const {grid,scene,tickets,visible,errors,leases}=fixture();
 const trees=[tree('resident',0),tree('outside',0),tree('cut',1)];
 grid.suppress(['cut']);grid.update(trees);await turn();
 assert.equal(scene.children.length,0);assert.equal(tickets.length,1);tickets.shift()();await turn();
 const [first,second]=scene.children[0].children;
 const mask=m=>Array.from(m.geometry.attributes.wgFarReady.array);
 assert.deepEqual(mask(first),[0,1]);assert.deepEqual(mask(second),[0]);
 assert.equal(first.castShadow,false);assert.equal(leases(),2);
 visible.delete('resident');visible.add('outside');grid.invalidate();grid.update(trees);
 assert.deepEqual(mask(first),[1,0]);
 grid.suppress([]);grid.setNight(.8);grid.update(trees);
 assert.deepEqual(mask(second),[1]);assert.equal(first.material._wgFarPhase.value,.8);
 assert.equal(tickets.length,0);grid.dispose();assert.equal(leases(),0);
 assert.equal(scene.children.length,0);assert.deepEqual(errors,[]);
});
test('keep the old canopy until replacement and ignore stale or closed admissions',async()=>{
 const {grid,scene,tickets,leases,errors}=fixture();
 grid.update([tree('a',0)]);await turn();tickets.shift()();await turn();
 const first=scene.children[0];
 grid.update([tree('b',0)]);await turn();
 grid.update([tree('c',1)]);await turn();tickets.shift()();
 assert.equal(scene.children[0],first);tickets.shift()();await turn();
 assert.notEqual(scene.children[0],first);assert.equal(scene.children.length,1);
 grid.update([tree('d',2)]);await turn();grid.dispose();tickets.shift()();await turn();
 assert.equal(scene.children.length,0);assert.equal(leases(),0);assert.deepEqual(errors,[]);
});
