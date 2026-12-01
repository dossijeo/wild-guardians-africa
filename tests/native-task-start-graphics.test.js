import test from 'node:test';
import assert from 'node:assert/strict';
import {Mesh,BoxGeometry,PerspectiveCamera} from 'three';
import {WebGPURenderer,MeshBasicNodeMaterial} from 'three/webgpu';
import {uniform} from 'three/tsl';
import {nativeTaskStartGraphicsFixture} from './helpers/native-task-start-graphics.js';
import {prepareNativeRouteGpuTable,prepareNativeTaskStartGpuTable,sampleNativeRouteGpuTableRelative} from '../src/rendering/native-route-gpu-table.js';
import {createNativeGpuMotion,createNativeTaskStartGpuMotion} from '../src/rendering/native-gpu-motion.js';
import {createWebGpuResourceRegistry} from '../src/rendering/webgpu-resource-registry.js';
import {installRemoteClockBindings} from '../src/rendering/remote-clock-bindings.js';
import {nativeTaskStartPresentationMatches} from '../src/world/native-task-start-attestation.js';

const retagger=()=>installRemoteClockBindings({backend:{get:()=>({buffer:null}),updateBinding(){}}},{registerClockBinding(){throw Error('Uncompiled node has no physical binding');}});
test('a restored Task14 packs its own origin heading separately from the travel direction',()=>{
 const f=nativeTaskStartGraphicsFixture();
 try{
  const restoredOriginYaw=-1.375,table=prepareNativeTaskStartGpuTable(f.support({...f.proposal,restoredOriginYaw}));
  const firstInterior=Math.fround(table.data[20]/2);
  assert(firstInterior>0);
  assert.equal(sampleNativeRouteGpuTableRelative(table,0).yaw,restoredOriginYaw);
  assert.equal(sampleNativeRouteGpuTableRelative(table,firstInterior).yaw,Math.fround(f.proposal.rows[5]));
  assert.notEqual(sampleNativeRouteGpuTableRelative(table,firstInterior).yaw,restoredOriginYaw);
 }finally{f.close();}
});
test('retained first-task GPU samples preserve nonzero source phases without allocating a second texture',()=>{
 const seed={runPhase:23.125,walkPhase:41.75,carryPhase:9.5},f=nativeTaskStartGraphicsFixture(seed),registry=createWebGpuResourceRegistry(),hook=retagger();let motion;
 try{motion=createNativeTaskStartGpuMotion({actorId:'worker-900011',support:f.support(),resourceRegistry:registry});const texture=motion.texture,version=texture.version;
  let sample=motion.sample(f.proposal.startTime);for(const name of Object.keys(seed))assert.equal(sample[name],seed[name]);
  f.advance(12);const refreshed=f.planner.revalidateNativeTaskStartProposal(f.proposal.ticket);assert.equal(refreshed.status,'revalidated');
  assert.equal(motion.retargetNativeTaskStart(f.support(refreshed.proposal),{retagClock:hook.retagNativeTaskStart}).changedData,false);
  assert.equal(motion.texture,texture);assert.equal(texture.version,version);assert.equal(registry.status().owned.length,1);
  const actual=f.commit(refreshed.proposal);f.advance(12.25);const executed=f.planner.nativeRouteExecution(actual.nativeRoute.routeHandle);sample=motion.sample(12.25);
  for(const name of Object.keys(seed))assert(Math.abs(sample[name]-executed[name])<1e-5,`${name}: ${sample[name]} vs ${executed[name]}`);
  assert(Math.abs(sample.runPhase-seed.runPhase-.25)<1e-5);assert.equal(sample.walkPhase,seed.walkPhase);assert.equal(sample.carryPhase,seed.carryPhase);
 }finally{motion?.dispose();hook.dispose();registry.dispose();f.close();}
});
test('first-task resources use the same terrain, packed data and GPU motion as the actually issued route',()=>{
 const f=nativeTaskStartGraphicsFixture();let pending,actual;try{const support=f.support(),table=prepareNativeTaskStartGpuTable(support);assert(support?.valid());assert.equal(f.terrain.prepareNativeRoute(f.proposal,{terrainManifest:f.terrainManifest}),null);assert.throws(()=>prepareNativeRouteGpuTable(support));pending=createNativeTaskStartGpuMotion({actorId:'worker-900011',support});assert.equal(pending.status().sequence,null);assert.equal(pending.status().nativeResume,undefined);assert.deepEqual(pending.clockNode[Symbol.for('wild-guardians.remote-clock')].nativeStart,table.nativeStart);assert.equal(f.planner.nativeRouteTiming(f.proposal.expectedRouteHandle),null);
  const presentation=f.commit(),issued=f.terrain.prepareNativeRoute(presentation,{terrainManifest:f.terrainManifest});assert.deepEqual(table.data,prepareNativeRouteGpuTable(issued).data);assert(nativeTaskStartPresentationMatches(support.presentation,presentation,f.planner.nativeTaskStartBinding(f.proposal.actorId)));actual=createNativeGpuMotion({actorId:'worker-900011',support:issued});for(let i=0;i<=40;i++){const at=presentation.startTime+(presentation.endTime-presentation.startTime)*i/40;assert.deepEqual(pending.sample(at),actual.sample(at));for(const clip of ['Walk_Skip','Run','Idle'])assert.equal(pending.sampleForClip(at,clip,3.8),actual.sampleForClip(at,clip,3.8));}
 }finally{pending?.dispose();actual?.dispose();f.close();}
});
test('an unpublished first-task texture, node and graph survive retargeting with no upload when packed data are unchanged',()=>{
 const f=nativeTaskStartGraphicsFixture(),registry=createWebGpuResourceRegistry(),hook=retagger();let motion;try{motion=createNativeTaskStartGpuMotion({actorId:'worker-900011',support:f.support(),resourceRegistry:registry});const texture=motion.texture,version=texture.version,node=motion.clockNode,key=node.getCacheKey(),idle=motion.resolve(uniform(0),'Idle',3.8);f.advance(12);const next=f.planner.revalidateNativeTaskStartProposal(f.proposal.ticket);assert.equal(next.status,'revalidated');const result=motion.retargetNativeTaskStart(f.support(next.proposal),{retagClock:hook.retagNativeTaskStart});assert(result);assert.equal(result.changedData,false);assert.equal(motion.texture,texture);assert.equal(texture.version,version);assert.equal(motion.clockNode,node);assert.equal(node.getCacheKey(),key);assert.equal(motion.resolve(uniform(0),'Idle',3.8),idle);assert.equal(registry.status().owned.length,1);assert.equal(f.planner.nativeRouteTiming(next.proposal.expectedRouteHandle),null);motion.seal();assert.throws(()=>motion.retargetNativeTaskStart(f.support(next.proposal),{retagClock:hook.retagNativeTaskStart}),/published or shared/);
 }finally{motion?.dispose();hook.dispose();registry.dispose();f.close();}
});
test('a changed first-task terrain sample updates only its existing unpublished data texture',()=>{
 const f=nativeTaskStartGraphicsFixture(),registry=createWebGpuResourceRegistry(),hook=retagger();let motion;try{motion=createNativeTaskStartGpuMotion({actorId:'worker-900011',support:f.support(),resourceRegistry:registry});const texture=motion.texture,version=texture.version,before=texture.image.data.slice();f.advance(12);const next=f.planner.revalidateNativeTaskStartProposal(f.proposal.ticket).proposal,x=next.points.at(-2),z=next.points.at(-1),cx=Math.floor((x+24)/48),cz=Math.floor((z+24)/48),positions=f.residency.get(cx,cz).geometry.attributes.position;positions.array[(Math.floor(z-cz*48+24)*49+Math.floor(x-cx*48+24))*3+1]+=.125;positions.needsUpdate=true;const result=motion.retargetNativeTaskStart(f.support(next),{retagClock:hook.retagNativeTaskStart});assert.equal(result.changedData,true);assert.equal(motion.texture,texture);assert.equal(texture.version,version+1);assert.notDeepEqual(texture.image.data,before);assert.equal(registry.status().owned.length,1);
 }finally{motion?.dispose();hook.dispose();registry.dispose();f.close();}
});
test('first task and actual assignment compile the same existing WGSL program',()=>{
 const f=nativeTaskStartGraphicsFixture(),renderer=new WebGPURenderer({canvas:{width:1,height:1,style:{},addEventListener(){},removeEventListener(){},getContext(){return null;}}}),geometry=new BoxGeometry(),camera=new PerspectiveCamera(),materials=[];let pending,actual;renderer.hasFeature=()=>true;
 const shader=motion=>{const material=new MeshBasicNodeMaterial(),mesh=new Mesh(geometry,material);materials.push(material);motion.bind(material);const builder=renderer.backend.createNodeBuilder(mesh,renderer);builder.scene=f.scene;builder.camera=camera;builder.build();return {vertex:builder.vertexShader,fragment:builder.fragmentShader};};
 try{pending=createNativeTaskStartGpuMotion({actorId:'worker-900011',support:f.support()});const presentation=f.commit();actual=createNativeGpuMotion({actorId:'worker-900011',support:f.terrain.prepareNativeRoute(presentation,{terrainManifest:f.terrainManifest})});assert.deepEqual(shader(pending),shader(actual));}finally{pending?.dispose();actual?.dispose();for(const material of materials)material.dispose();geometry.dispose();f.close();}
});

test('the first issued route samples its exact pinned vertices and budget knot without snapping interior times',()=>{
 const f=nativeTaskStartGraphicsFixture();try{const actual=f.commit(),plan=f.planner.nativeRouteTiming(actual.nativeRoute.routeHandle);for(let i=0;i<plan.distances.length;i++){const at=actual.rows.find((value,index)=>index%16===0&&actual.rows[index+3]===plan.distances[i]);assert(Number.isFinite(at));const pose=f.planner.sampleNativeRoute(actual.nativeRoute.routeHandle,at);assert.equal(pose.x,plan.points[i*2]);assert.equal(pose.z,plan.points[i*2+1]);if(i>0&&i<plan.distances.length-1){assert(f.planner.sampleNativeRoute(actual.nativeRoute.routeHandle,at-1e-9).distance<pose.distance);assert(f.planner.sampleNativeRoute(actual.nativeRoute.routeHandle,at+1e-9).distance>pose.distance);}}const budget=Array.from(actual.rows).findIndex((value,index)=>index%16===3&&value===plan.runDistance);assert(budget>=0);const pose=f.planner.sampleNativeRoute(actual.nativeRoute.routeHandle,actual.rows[budget-3]);assert.equal(pose.runRemaining,0);assert.equal(pose.runDistance,plan.runDistance);}finally{f.close();}
});

test('a first-task GPU table remains resident when its real assignment is later suspended',()=>{
 const f=nativeTaskStartGraphicsFixture(),registry=createWebGpuResourceRegistry();let motion,held;try{motion=createNativeTaskStartGpuMotion({actorId:'worker-900011',support:f.support(),resourceRegistry:registry});const actual=f.commit(),at=actual.startTime+.2;f.advance(at);const pose=f.planner.sampleNativeRoute(actual.nativeRoute.routeHandle,at),nativePose=Float64Array.from([pose.x,pose.z,pose.distance,pose.phase,pose.yaw,pose.firstRemainingPoint,pose.arrived?1:0,at,pose.duration,pose.runPhase,pose.walkPhase,pose.carryPhase,pose.runDistance,pose.walkDistance,pose.runRemaining,0,0,2]),reference={kind:'native-suspended-body',version:1,nativeRoute:actual.nativeRoute,bodyId:1,resumeGeneration:actual.nativeRoute.routeHandle.generation+1,suspendedAt:at,worldBoundary:{...f.proposal.worldBoundary,ticket:f.proposal.worldBoundary.ticket+1,effectiveTime:at}},version=motion.texture.version;held=motion.prepareSuspended({reference,nativePose,height:f.residency.surface(pose.x,pose.z),isCurrent:()=>true});assert.equal(held.texture,motion.texture);assert.equal(held.texture.version,version);assert.equal(registry.status().owned.length,1);assert.equal(held.clockNode[Symbol.for('wild-guardians.remote-clock')].nativeStart,undefined);motion.dispose();assert(held.valid());assert.equal(held.status().dataReferences,1);}finally{held?.dispose();motion?.dispose();registry.dispose();f.close();}
});
