import {workerPose} from '../src/rendering/worker-actions.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {uniform} from 'three/tsl';
import {MeshBasicNodeMaterial,WebGPURenderer} from 'three/webgpu';
import {createNativeRouteExecutionFixture} from './helpers/native-route-execution.js';
import {createWebGpuTerrainResidency} from '../src/rendering/webgpu-terrain-residency.js';
import {createConfirmedTerrainSupport} from '../src/rendering/confirmed-terrain-support.js';
import {createNativeGpuMotion} from '../src/rendering/native-gpu-motion.js';
import {prepareNativeRouteGpuTable,sampleNativeRouteGpuTable,NATIVE_ROUTE_GPU_WIDTH as gpuWidth} from '../src/rendering/native-route-gpu-table.js';
import {createConfirmedGpuMotion} from '../src/rendering/confirmed-gpu-motion.js';
import {bindWebGpuActorMotion} from '../src/rendering/webgpu-actor-motion-binding.js';
import {createWebGpuResourceRegistry} from '../src/rendering/webgpu-resource-registry.js';
import {ceilFloat32,floorFloat32} from '../src/rendering/float32-time.js';
import {nativeClockResourceEnd} from '../src/rendering/native-clock-resource-end.js';

function fixture(){
 const f=createNativeRouteExecutionFixture(),scene=new THREE.Scene(),material=new THREE.MeshBasicMaterial({side:THREE.DoubleSide}),residency=createWebGpuTerrainResidency({scene,material}),chunks=[];
 for(let z=-1;z<=1;z++)for(let x=-1;x<=1;x++){f.session.core.selectChunk(x,z);residency.replace(f.session.core.chunkPayload(),1,'terrain');chunks.push({cx:x,cz:z,revision:1});}
 const terrain=createConfirmedTerrainSupport({residency}),handle=f.worker(1,f.point(-6,0),f.point(6,0),{urgent:true,runRemaining:3.25}),packet=f.bridge.captureNativeRoutePresentation(handle),manifest={epoch:'terrain',chunks},support=terrain.prepareNativeRoute(packet,{terrainManifest:manifest});assert(support?.valid());
 return {...f,scene,residency,terrain,support,manifest,handle,close(){terrain.dispose();residency.dispose();material.dispose();f.session.dispose();}};
}
function suspensionFor(f,at=f.support.presentation.startTime+.5){const nativeRoute=f.support.presentation.nativeRoute,pose=f.bridge.sampleNativeRoute(f.handle,at),nativePose=Float64Array.from([pose.x,pose.z,pose.distance,pose.phase,pose.yaw,pose.firstRemainingPoint,pose.arrived?1:0,at,pose.duration,pose.runPhase,pose.walkPhase,pose.carryPhase,pose.runDistance,pose.walkDistance,pose.runRemaining,0,0,2]);return {reference:{kind:'native-suspended-body',version:1,nativeRoute,bodyId:1,resumeGeneration:nativeRoute.routeHandle.generation+1,suspendedAt:at,worldBoundary:{version:1,authorityEpoch:nativeRoute.routeHandle.authorityEpoch,nativeSession:nativeRoute.routeHandle.session,ticket:1,effectiveTime:at}},nativePose,height:f.residency.surface(pose.x,pose.z),isCurrent:()=>true};}

test('a prepared suspension retains the same immutable texture without re-upload and outlives the moving presentation',()=>{
 const f=fixture(),registry=createWebGpuResourceRegistry();let motion,held;try{motion=createNativeGpuMotion({actorId:'worker-900011',support:f.support,resourceRegistry:registry,heightOffset:.025});const texture=motion.texture,version=texture.version,values=texture.image.data.slice(),input=suspensionFor(f);let releases=0;texture.addEventListener('dispose',()=>releases++);held=motion.prepareSuspended(input);assert.equal(held.texture,texture);assert.equal(texture.version,version);assert.deepEqual(texture.image.data,values);assert.equal(motion.status().dataReferences,2);assert.equal(registry.status().owned.length,1);assert.equal(registry.status().owned[0].bytes,values.byteLength);
  const at=input.reference.suspendedAt,pose=held.sample(at),later=held.sample(f.support.presentation.endTime+100);for(const field of ['x','y','z','yaw','phase','runPhase','walkPhase','carryPhase'])assert.equal(later[field],pose[field]);assert.equal(later.currentSpeed,0);assert.equal(later.running,0);assert(held.sampleForClip(f.support.presentation.endTime+100,'Idle',3.8)>held.sampleForClip(at,'Idle',3.8));assert.equal(held.sampleForClip(f.support.presentation.endTime+100,'Carry_Crate'),pose.carryPhase);assert.throws(()=>held.sample(at-.01),/sample time/);assert.equal(held.clockNode[Symbol.for('wild-guardians.remote-clock')].nativeRoute,undefined);assert.deepEqual(held.clockNode[Symbol.for('wild-guardians.remote-clock')].nativeSuspended,input.reference);
  input.nativePose.fill(-1);motion.dispose();assert.equal(held.valid(),true);assert.deepEqual(held.sample(at),pose);assert.equal(held.status().dataReferences,1);assert.equal(releases,0);held.dispose();held.dispose();assert.equal(releases,1);assert.equal(registry.status().owned.length,0);
 }finally{held?.dispose();motion?.dispose();registry.dispose();f.close();}
});

test('aborting a suspension releases only its reference and malformed proposals never retain the texture',()=>{
 const f=fixture();let motion,held;try{motion=createNativeGpuMotion({actorId:'worker-900011',support:f.support});const input=suspensionFor(f);for(const mutate of [v=>v.nativePose[0]=1e100,v=>v.nativePose[15]=1,v=>v.nativePose[16]=1,v=>v.nativePose[7]++,v=>v.nativePose[17]=1,v=>v.reference.nativeRoute.assignmentSequence++,v=>v.height=Infinity,v=>v.isCurrent=()=>false]){const next={...input,reference:structuredClone(input.reference),nativePose:input.nativePose.slice()};mutate(next);assert.throws(()=>motion.prepareSuspended(next));assert.equal(motion.status().dataReferences,1);}
  let current=true;held=motion.prepareSuspended({...input,isCurrent:()=>current});assert.equal(held.valid(),true);current=false;assert.equal(held.valid(),false);held.dispose();assert.equal(motion.valid(),true);assert.equal(motion.status().dataReferences,1);assert.throws(()=>held.prepareSuspended(input),/unavailable/);
 }finally{held?.dispose();motion?.dispose();f.close();}
});

test('moving and suspended presentations compile the identical program with a uniform state branch',()=>{
 const f=fixture(),renderer=new WebGPURenderer({canvas:{width:1,height:1,style:{},addEventListener(){},removeEventListener(){},getContext(){return null;}}}),geometry=new THREE.BoxGeometry(),camera=new THREE.PerspectiveCamera(),materials=[];renderer.hasFeature=()=>true;let moving,held;
 const shader=motion=>{const material=new MeshBasicNodeMaterial(),mesh=new THREE.Mesh(geometry,material);materials.push(material);motion.bind(material);const builder=renderer.backend.createNodeBuilder(mesh,renderer);builder.scene=f.scene;builder.camera=camera;builder.build();return builder.vertexShader;};
 try{moving=createNativeGpuMotion({actorId:'worker-900011',support:f.support});held=moving.prepareSuspended(suspensionFor(f));assert.equal(shader(moving),shader(held));}finally{held?.dispose();moving?.dispose();for(const material of materials)material.dispose();geometry.dispose();f.close();}
});

test('native GPU preparation captures position, orientation and worker phases in one immutable assignment resource',()=>{
 const f=fixture();try{const before=f.body(1),motion=createNativeGpuMotion({actorId:'worker-900011',support:f.support,anchorYaw:.3});try{const status=motion.status();assert.equal(status.sequence,f.support.presentation.nativeRoute.assignmentSequence);assert.equal(status.rows,f.support.actor.segments.length+1);assert.equal(motion.clockNode.value,0);assert.deepEqual(motion.clockNode[Symbol.for('wild-guardians.remote-clock')].nativeRoute,f.support.presentation.nativeRoute);assert.deepEqual(f.body(1),before);for(const name of ['phaseNode','runPhaseNode','walkPhaseNode','carryPhaseNode','runningNode','currentSpeedNode','arrivedNode'])assert(motion[name].isNode);for(let i=0;i<40;i++){const at=f.support.presentation.startTime+(f.support.presentation.endTime-f.support.presentation.startTime)*i/39,native=f.bridge.sampleNativeRoute(f.handle,at),actual=motion.sample(at);for(const field of ['x','z','phase','runPhase','walkPhase','carryPhase','runRemaining'])assert(Math.abs(actual[field]-native[field])<.00003,`${field}: ${actual[field]} != ${native[field]}`);assert(Math.abs(actual.y-f.residency.surface(actual.x,actual.z))<.000003);assert(Math.abs(actual.yawDelta-(native.yaw-.3))<1e-6);}assert(Object.isFrozen(status.installed.start));assert.equal(motion.texture.generateMipmaps,false);assert.equal(motion.valid(),true);}finally{motion.dispose();}}finally{f.close();}
});

test('full route lookup packs more than 256 height intervals without truncation or tall texture assumptions',()=>{
 const f=fixture();try{const points=Array.from({length:130},(_,i)=>f.point(i%2?5:-5,0)),origin=f.point(-6,0),end=points.at(-1),ptr=f.w.nav_intent_attack_route_input_ptr(points.length);new Float32Array(f.w.memory.buffer,ptr,points.length*2).set(points.flatMap(p=>[p.x,p.z]));assert.equal(f.w.nav_intent_restore_home(900011,origin.x,origin.z,end.x,end.z,points.length),1);const raw=f.bridge.intentChanges().at(-1).routeHandle,prepared=f.bridge.prepareNativeRouteMotion(raw,{radius:.28}),packet=f.bridge.captureNativeRoutePresentation(prepared.routeHandle),support=f.terrain.prepareNativeRoute(packet,{terrainManifest:f.manifest}),table=prepareNativeRouteGpuTable(support);assert(table.count>256);assert.equal(table.count,support.actor.segments.length+1);assert.equal(table.width,256*5);assert(table.height<256);assert.equal(table.data[(table.count-1)*gpuWidth],floorFloat32(packet.endTime-packet.startTime));for(let i=0;i<table.count-1;i++)assert.equal(table.data[i*gpuWidth],ceilFloat32(support.actor.segments[i].t0-packet.startTime));const final=sampleNativeRouteGpuTable(table,nativeClockResourceEnd(packet.startTime,packet.endTime));assert.equal(final.arrived,1);assert.equal(final.currentSpeed,0);assert.equal(final.firstRemainingPoint,points.length);for(let i=0;i<30;i++){const at=packet.startTime+(packet.endTime-packet.startTime)*i/29,actual=sampleNativeRouteGpuTable(table,at),expected=f.bridge.sampleNativeRoute(prepared.routeHandle,at);assert(Math.abs(actual.x-expected.x)<.002);assert(Math.abs(actual.z-expected.z)<.00001);}}finally{f.close();}
});

test('a terminal terrain crossing within one Float32 clock step keeps the exact endpoint',()=>{
 const f=fixture();
 try{
  const origin=f.point(-6,0),edge=Math.ceil(f.point(0,0).x);
  const neighbor=new Float32Array([edge]),bits=new Uint32Array(neighbor.buffer);
  bits[0]+=edge>0?-1:1;
  const end={x:neighbor[0],z:origin.z};
  const points=[...Array.from({length:130},(_,i)=>f.point(i%2?5:-5,0)),end];
  const ptr=f.w.nav_intent_attack_route_input_ptr(points.length);
  new Float32Array(f.w.memory.buffer,ptr,points.length*2).set(points.flatMap(p=>[p.x,p.z]));
  assert.equal(f.w.nav_intent_restore_home(900011,origin.x,origin.z,end.x,end.z,points.length),1);
  const raw=f.bridge.intentChanges().at(-1).routeHandle;
  const prepared=f.bridge.prepareNativeRouteMotion(raw,{radius:.28});
  const packet=f.bridge.captureNativeRoutePresentation(prepared.routeHandle);
  const support=f.terrain.prepareNativeRoute(packet,{terrainManifest:f.manifest});
  const last=support.actor.segments.at(-1),duration=floorFloat32(packet.endTime-packet.startTime);
  assert.equal(last.x0,edge);
  assert.equal(last.x1,end.x);
  assert(ceilFloat32(last.t0-packet.startTime)>duration);

  const table=prepareNativeRouteGpuTable(support);
  assert.equal(table.count,support.actor.segments.length+1);
  assert.equal(table.data[(table.count-2)*gpuWidth],duration);
  assert.equal(table.data[(table.count-1)*gpuWidth],duration);
  assert.equal(sampleNativeRouteGpuTable(table,packet.endTime).arrived,0);
  const pose=sampleNativeRouteGpuTable(table,nativeClockResourceEnd(packet.startTime,packet.endTime));
  assert.deepEqual([pose.arrived,pose.currentSpeed,pose.x,pose.y,pose.z],
   [1,0,end.x,Math.fround(support.actor.endHeight),Math.fround(end.z)]);
 }finally{f.close();}
});

test('coincident packed ages preserve the two sides of an interior terrain crossing',()=>{
 const f=fixture();
 try{
  f.session.actorSectorRevision({worker:true});
  const origin=f.point(-6,0),corner={x:Math.round(f.point(0,0).x),z:Math.round(f.point(0,0).z)};
  const diagonalStart={x:corner.x-.25,z:corner.z-.25};
  // Move one Float32 step off the corner so the three crossings have distinct times.
  const end={x:corner.x+.25,z:corner.z+.2500000298023224};
  const points=[diagonalStart,end];
  const ptr=f.w.nav_intent_attack_route_input_ptr(points.length);
  new Float32Array(f.w.memory.buffer,ptr,points.length*2).set(points.flatMap(p=>[p.x,p.z]));
  assert.equal(f.w.nav_intent_restore_home(900011,origin.x,origin.z,end.x,end.z,points.length),1);
  const native=f.bridge.intentChanges().at(-1).routeHandle;
  const prepared=f.bridge.prepareNativeRouteMotion(native,{radius:.28});
  assert.equal(prepared.status,'prepared');
  const packet=f.bridge.captureNativeRoutePresentation(prepared.routeHandle);
  const support=f.terrain.prepareNativeRoute(packet,{terrainManifest:f.manifest});
  const {segments}=support.actor;
  const crossing=segments.findIndex((part,i)=>i>0&&
   ceilFloat32(part.t0-packet.startTime)===ceilFloat32(segments[i-1].t0-packet.startTime)&&
   Math.fround(part.z0)!==Math.fround(segments[i-1].z0));
  assert(crossing>0);

  const table=prepareNativeRouteGpuTable(support),age=ceilFloat32(segments[crossing].t0-packet.startTime);
  assert.equal(table.count,segments.length+1);
  assert(age>0&&age<table.duration);
  assert.equal(table.data[(crossing-1)*gpuWidth],age);
  assert.equal(table.data[crossing*gpuWidth],age);
  assert.notEqual(table.data[(crossing-1)*gpuWidth+3],table.data[crossing*gpuWidth+3]);
  for(const at of [segments[crossing].t0-.001,segments[crossing].t0+.001]){
   const sample=sampleNativeRouteGpuTable(table,at),expected=f.bridge.sampleNativeRoute(prepared.routeHandle,at);
   assert(Math.hypot(sample.x-expected.x,sample.z-expected.z)<.00001);
   assert(Math.abs(sample.y-f.residency.surface(sample.x,sample.z))<.000003);
   assert.equal(sample.arrived,0);
  }
  const final=sampleNativeRouteGpuTable(table,nativeClockResourceEnd(packet.startTime,packet.endTime));
  assert.deepEqual([final.x,final.z,final.arrived],[Math.fround(end.x),Math.fround(end.z),1]);

  const vertical=segments.slice(),left=vertical[crossing-1],right=vertical[crossing];
  vertical[crossing-1]={...left,y1:left.y1+1};
  vertical[crossing]={...right,y0:right.y0+1};
  assert.throws(()=>prepareNativeRouteGpuTable({...support,actor:{...support.actor,segments:vertical}}),/represented on GPU/);
 }finally{f.close();}
});

test('native and historical paths share exclusive material ownership and restore the original graph',()=>{
 const f=fixture(),material=new MeshBasicNodeMaterial(),historical=createConfirmedGpuMotion({actorId:'other',clock:uniform(0)});try{const native=createNativeGpuMotion({actorId:'worker-900011',support:f.support}),previous=material.positionNode;try{native.bind(material);assert.throws(()=>historical.bind(material),/already owned/);native.unbind(material);assert.equal(material.positionNode,previous);historical.bind(material);assert.throws(()=>native.bind(material),/already owned/);historical.unbind(material);native.bind(material);native.dispose();assert.equal(material.positionNode,previous);assert.throws(()=>native.bind(material),/disposed/);}finally{native.dispose();}}finally{historical.dispose();material.dispose();f.close();}
});

test('existing actor binder owns only the selected rig and preserves anchor, picking and restoration',()=>{
 const f=fixture(),renderer={backend:{isWebGPUBackend:true},library:{fromMaterial:material=>new MeshBasicNodeMaterial({color:material.color})}},original=new MeshBasicNodeMaterial(),geometry=new THREE.BoxGeometry(),root=new THREE.Group(),mesh=new THREE.Mesh(geometry,original),other=new THREE.Mesh(geometry,original);try{const native=createNativeGpuMotion({actorId:'worker-900011',support:f.support}),start=native.status().installed.start;root.position.set(start.x,start.y,start.z);root.add(mesh);f.scene.add(root,other);const binding=bindWebGpuActorMotion({root,renderer,motion:native,actorId:'worker-900011',getPickTime:()=>start.at+.5});try{assert.notEqual(mesh.material,original);assert.equal(other.material,original);assert.deepEqual(root.position.toArray(),[start.x,start.y,start.z]);assert.equal(binding.meshCount,1);const sample=native.sample(start.at+.5),ray=new THREE.Raycaster(new THREE.Vector3(sample.x,sample.y+10,sample.z),new THREE.Vector3(0,-1,0));f.scene.updateMatrixWorld(true);assert(ray.intersectObject(root,true).length>0);}finally{binding.dispose();native.dispose();}assert.equal(mesh.material,original);}finally{geometry.dispose();original.dispose();f.close();}
});

test('native resources retain existing terrain until a dependency changes and release their registry lease once',()=>{
 const f=fixture(),registry=createWebGpuResourceRegistry();try{const motion=createNativeGpuMotion({actorId:'worker-900011',support:f.support,resourceRegistry:registry});assert.equal(registry.status().owned.length,1);let releases=0;motion.texture.addEventListener('dispose',()=>releases++);f.session.core.selectChunk(1,1);f.residency.replace(f.session.core.chunkPayload(),2,'terrain');assert.equal(motion.valid(),true);const start=motion.status().installed.start;f.residency.get(Math.floor((start.x+24)/48),Math.floor((start.z+24)/48)).geometry.attributes.position.needsUpdate=true;assert.equal(motion.valid(),false);motion.dispose();motion.dispose();assert.equal(releases,1);assert.equal(registry.status().owned.length,0);assert.equal(motion.status().installed,null);}finally{registry.dispose();f.close();}
});

test('unadmitted gate candidates and expired support cannot create a playable GPU resource',()=>{
 const f=fixture();try{assert.throws(()=>createNativeGpuMotion({actorId:'worker-900011',support:{...f.support,presentation:{...f.support.presentation,executionScope:'unadmitted-desert-gate-candidate'}}}),/Unusable/);assert.throws(()=>prepareNativeRouteGpuTable({...f.support,valid:()=>false}),/current terrain/);assert.throws(()=>prepareNativeRouteGpuTable({...f.support,valid:()=>1}),/current terrain/);}finally{f.close();}
});

test('collapsed GPU knot times reject the entire resource before replacing an existing material',()=>{
 const f=fixture();try{const native=createNativeGpuMotion({actorId:'worker-900011',support:f.support}),material=new MeshBasicNodeMaterial();try{native.bind(material);const graph=material.positionNode,presentation=structuredClone(f.support.presentation),times=[10,11+1e-9,11+2e-9,12];presentation.rows=new Float64Array(times.length*16);for(let i=0;i<times.length;i++){presentation.rows.set(f.support.presentation.rows.slice(0,16),i*16);presentation.rows[i*16]=times[i];presentation.rows[i*16+1]=i;presentation.rows[i*16+2]=0;}presentation.startTime=10;presentation.endTime=12;const segments=times.slice(1).map((at,i)=>({t0:times[i],t1:at,x0:i,y0:0,z0:0,x1:i+1,y1:0,z1:0})),support={kind:'native-route-terrain-support',valid:()=>true,presentation,actor:{actorId:String(presentation.nativeRoute.actorId),startHeight:0,endHeight:0,segments}};assert.throws(()=>prepareNativeRouteGpuTable(support),/represented on GPU/);assert.equal(material.positionNode,graph);assert.equal(native.valid(),true);}finally{native.dispose();material.dispose();}}finally{f.close();}
});

test('native phase selection and the original worker foot offset use the same assignment without another clock',()=>{
 const f=fixture();try{const plain=createNativeGpuMotion({actorId:'worker-900011',support:f.support}),worker=createNativeGpuMotion({actorId:'worker-900011',support:f.support,heightOffset:.025});try{assert.equal(worker.resolve(uniform(99),'Walk_Skip'),worker.walkPhaseNode);assert.equal(worker.resolve(uniform(99),'Run'),worker.runPhaseNode);assert.equal(worker.resolve(uniform(99),'Carry_Crate'),worker.carryPhaseNode);assert.throws(()=>worker.resolve(uniform(99),'Idle'),/clip duration/);assert(worker.resolve(uniform(99),'Idle',3.8).isNode);assert.equal(worker.resolve(uniform(99),'Idle',3.8),worker.resolve(uniform(0),'Idle',3.8));assert.throws(()=>worker.resolve(uniform(99),'Harvest',3.8),/Unsupported native animation/);assert.equal(worker.status().installed.start.y,plain.status().installed.start.y+.025);const at=f.support.presentation.startTime+.5;assert.equal(worker.sample(at).y,plain.sample(at).y+.025);assert.equal(worker.sample(at).dy,plain.sample(at).dy);assert.equal(worker.clockNode.value,0);}finally{plain.dispose();worker.dispose();}}finally{f.close();}
});

test('the graphical entity must match the native assignment instead of borrowing another actor clock',()=>{
 const f=fixture();try{assert.throws(()=>createNativeGpuMotion({actorId:'worker-900012',support:f.support}),/identity mismatch/);assert.throws(()=>createNativeGpuMotion({actorId:'invalid',support:f.support}),/Unsupported native intent ID/);const position={x:Math.fround(f.point(-6,0).x),z:Math.fround(f.point(-6,0).z)},handle=f.worker(1,position,position),packet=f.bridge.captureNativeRoutePresentation(handle),support=f.terrain.prepareNativeRoute(packet,{terrainManifest:f.manifest}),motion=createNativeGpuMotion({actorId:'worker-900011',support});try{assert.equal(motion.status().rows,1);assert.equal(motion.status().installed.start.at,motion.status().installed.end.at);assert(Number.isFinite(motion.sample(packet.startTime).y));}finally{motion.dispose();}}finally{f.close();}
});


test('route counts, packed columns, durations and anchor yaw remain data in a structurally identical GPU program',()=>{
 const f=fixture(),gpu=new WebGPURenderer({canvas:{width:1,height:1,style:{},addEventListener(){},removeEventListener(){},getContext(){return null;}}}),geometry=new THREE.BoxGeometry(),camera=new THREE.PerspectiveCamera();gpu.hasFeature=()=>true;
 const generated=[],motions=[],materials=[];function shader(support,yaw){const motion=createNativeGpuMotion({actorId:'worker-900011',support,anchorYaw:yaw}),material=new MeshBasicNodeMaterial(),mesh=new THREE.Mesh(geometry,material);motions.push(motion);materials.push(material);motion.bind(material);const builder=gpu.backend.createNodeBuilder(mesh,gpu);builder.scene=f.scene;builder.camera=camera;builder.build();return builder.vertexShader;}
 try{generated.push(shader(f.support,.17));const start=f.point(-6,0),end=f.point(-5,0),handle=f.worker(1,start,end),packet=f.bridge.captureNativeRoutePresentation(handle),support=f.terrain.prepareNativeRoute(packet,{terrainManifest:f.manifest});assert(support);const a=prepareNativeRouteGpuTable(f.support),b=prepareNativeRouteGpuTable(support);assert.notEqual(a.count,b.count);assert.notEqual(a.columns,b.columns);assert.notEqual(a.duration,b.duration);generated.push(shader(support,-2.31));assert.equal(generated[0],generated[1]);}finally{for(const motion of motions)motion.dispose();for(const material of materials)material.dispose();geometry.dispose();f.close();}
});


test('native Idle picking preserves workerPose timing and stops at the finite route endpoint',()=>{
 const f=fixture(),duration=3.799999952316284;try{const motion=createNativeGpuMotion({actorId:'worker-900011',support:f.support});try{for(const relative of [0,.1,.5,2,1000]){const at=f.support.presentation.startTime+relative,pose=motion.sample(at),expected=workerPose({...f.state.workers[0],status:'returning',gateWaiting:true,running:false},null,Math.min(at,f.support.presentation.endTime),{actions:{Idle:{duration,loop:true}}}).time,actual=motion.sampleForClip(at,'Idle',duration)%duration,difference=Math.abs(actual-expected);assert(Math.min(difference,duration-difference)<.00003);assert.equal(motion.sampleForClip(at,'Run'),pose.runPhase);assert.equal(motion.sampleForClip(at,'Walk_Skip'),pose.walkPhase);assert.equal(motion.sampleForClip(at,'Carry_Crate'),pose.carryPhase);}assert.throws(()=>motion.sampleForClip(10,'Idle',0),/clip duration/);assert.throws(()=>motion.sampleForClip(10,'Harvest',duration),/Unsupported native animation/);}finally{motion.dispose();}}finally{f.close();}
});
