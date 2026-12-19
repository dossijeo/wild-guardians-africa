import test from 'node:test';
import assert from 'node:assert/strict';
import {nearestVillageRoute} from '../src/world/villages.js';
import {createSpatialNavigationMovement,SpatialChunkUnavailable} from '../src/world/wild-engine/spatial-navigation-movement.js';

test('route bound retains reachable detours and stable ties; distant candidates alone are pruned',()=>{
 const start={x:0,z:0},a={id:'a',entry:{x:3,z:0}},b={id:'b',entry:{x:4,z:0}},blocked={id:'blocked',entry:{x:1,z:0}},far={id:'far',entry:{x:100,z:0}};
 const calls=[],paths=new Map([[1,null],[3,[{x:0,z:3},{x:3,z:3},a.entry]],[4,[b.entry]]]);
 const nav={path:(departure,end,radius,ignore,worker)=>{assert.equal(departure,start);assert.equal(radius,.28);assert.equal(ignore,null);assert.equal(worker,true);calls.push(end.x);return paths.get(end.x);}};
 const best=nearestVillageRoute(nav,start,[far,a,b,blocked]);assert.equal(best.v,b);assert.equal(best.length,4);assert.deepEqual(calls,[1,3,4]);
 calls.length=0;paths.set(3,[{x:3.5,z:0},a.entry]);const tie=nearestVillageRoute(nav,start,[b,a,far]);assert.equal(tie.v,a);assert.equal(tie.length,4);assert.deepEqual(calls,[3,4]);
});
test('an unreachable nearer village cannot cap the search and no reachable route returns null',()=>{
 const near={id:'near',x:1,z:0},far={id:'far',x:1000,z:0},calls=[];
 const nav={path:(_,end)=>{calls.push(end.id);return end===far?[end]:null;}};
 assert.equal(nearestVillageRoute(nav,{x:0,z:0},[far,near]).v,far);assert.deepEqual(calls,['near','far']);
 nav.path=()=>null;assert.equal(nearestVillageRoute(nav,{x:0,z:0},[near,far]),null);
});

test('only a disjoint native graph with the competitive area resident excludes an unresolved village',()=>{
 const start={x:-10,z:22},near={id:'near',entry:{x:10,z:22}},known={id:'known',entry:{x:-10,z:-3}};
 const keys=['0,0','0,1'];
 let targetRegion=2,unknownReason='native-graph';
 const session={field:{},core:{captureResidentChunks:()=>({keys})},
  routeActor:(_,end)=>end===known.entry?{status:'found',points:[end]}:{status:'unknown',reason:unknownReason},
  actorCanStand:()=>true,actorStepClear:()=>true,
  actorEnclosure:(point,profile)=>{
   assert.deepEqual(profile,{worker:true});
   return {ids:[point.x===start.x?1:targetRegion],status:'open-frontier'};
  }};
 const nav=createSpatialNavigationMovement(session,{biome:'gran-canon',structures:[],villages:[]});
 const select=()=>nearestVillageRoute(nav,start,[near,known]);
 assert.equal(select().v,known);
 keys.pop();
 assert.throws(select,SpatialChunkUnavailable,'a missing chunk within the distance bound can change the winner');
 keys.push('0,1');
 targetRegion=1;
 assert.throws(select,SpatialChunkUnavailable,'a shared component may still have a directed route to resolve');
 targetRegion=2;
 unknownReason='end-connector';
 assert.throws(select,SpatialChunkUnavailable,'a failed endpoint connector requires its own proof');
 unknownReason='native-graph';
 assert.throws(()=>nearestVillageRoute(nav,start,[near]),SpatialChunkUnavailable,'an unresolved candidate cannot replace a certified route');
});
