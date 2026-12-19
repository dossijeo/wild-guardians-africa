import test from 'node:test';
import assert from 'node:assert/strict';
import {Scene,MeshBasicMaterial,DoubleSide,BoxGeometry,Mesh,PerspectiveCamera} from 'three';
import {MeshBasicNodeMaterial,WebGPURenderer} from 'three/webgpu';
import NodeUniform from 'three/src/nodes/core/NodeUniform.js';
import NodeUniformsGroup from 'three/src/renderers/common/nodes/NodeUniformsGroup.js';
import {NumberNodeUniform} from 'three/src/renderers/common/nodes/NodeUniform.js';
import {nativeFarmArrivalRouteFixture as fixture} from './helpers/native-farm-arrival-route.js';
import {nativeHomeRouteFixture} from './helpers/native-home-route.js';
import {PROFILES} from '../src/simulation/workforce.js';
import {createWebGpuTerrainResidency} from '../src/rendering/webgpu-terrain-residency.js';
import {createConfirmedTerrainSupport} from '../src/rendering/confirmed-terrain-support.js';
import {createNativeFarmArrivalGpuMotion,createNativeHomeRouteGpuMotion,createRecoveredWorkerRouteGpuMotion} from '../src/rendering/native-gpu-motion.js';
import {prepareNativeFarmArrivalGpuTable,sampleNativeRouteGpuTableRelative} from '../src/rendering/native-route-gpu-table.js';
import {installRemoteClockBindings} from '../src/rendering/remote-clock-bindings.js';
import {createWebGpuResourceRegistry} from '../src/rendering/webgpu-resource-registry.js';
import {createThreadedSpatialWorld} from '../src/world/wild-engine/spatial-thread-runtime.js';

function terrain(f){const scene=new Scene(),material=new MeshBasicMaterial({side:DoubleSide}),residency=createWebGpuTerrainResidency({scene,material}),chunks=[];for(let z=-1;z<=1;z++)for(let x=-1;x<=1;x++){f.session.core.selectChunk(x,z);residency.replace(f.session.core.chunkPayload(),1,'farm-motion');chunks.push({cx:x,cz:z,revision:1});}const support=createConfirmedTerrainSupport({residency});return {scene,support,residency,manifest:{epoch:'farm-motion',chunks},prepare:p=>support.prepareNativeFarmArrivalProposal(p,{terrainManifest:{epoch:'farm-motion',chunks}}),close(){support.dispose();residency.dispose();material.dispose();}};}
const close=(a,b,epsilon=3e-5)=>assert(Math.abs(a-b)<epsilon,`${a} != ${b}`);
const prepare=(f,urgent=false)=>{const p=f.planner.prepareNativeFarmArrivalRouteProposal(f.requestSource,{urgent});assert.equal(p.status,'proposed');return p.proposal;};

for(const profile of PROFILES)for(const urgent of [false,true])test(`${profile.id} ${urgent?'running':'walking'} Farm GPU table samples the real native corridor and gait accumulators`,()=>{
 const f=fixture({profile:profile.id,peer:true}),t=terrain(f);let motion;try{const p=prepare(f,urgent),support=t.prepare(p),body=f.body(1);assert(support?.valid());motion=createNativeFarmArrivalGpuMotion({actorId:f.worker.id,support,anchorYaw:.3});const metadata=motion.clockNode[Symbol.for('wild-guardians.remote-clock')];assert.deepEqual(metadata.nativeFarmArrival,p.nativeFarmArrival);assert.equal(metadata.nativeHome,undefined);assert.equal(metadata.nativeRoute,undefined);assert.deepEqual(f.body(1),body);assert.equal(f.commit({ticket:p.ticket.ticket}),1);assert.equal(f.planner.nativeGameExecutionState(),1);for(let i=0;i<24;i++){const at=p.startTime+(p.endTime-p.startTime)*i/23;if(at>f.state.elapsed)f.move(at-f.state.elapsed);const native=f.planner.nativeFarmArrivalRouteExecution(f.actor),actual=motion.sample(at);for(const k of ['x','z','runPhase','walkPhase','carryPhase','runRemaining'])close(actual[k],native[k]);close(actual.y,t.residency.surface(actual.x,actual.z),3e-6);close(actual.yawDelta,native.yaw-.3,2e-6);}assert.equal(motion.status().installed.nativeFarmArrival.kind,'native-farm-arrival-route-reference');assert.equal(motion.texture.generateMipmaps,false);assert.equal(f.planner.nativeFarmArrivalRouteExecution(f.actor).arrived,true);assert.equal(f.planner.nativeFarmArrivalRouteExecution(f.actor).currentSpeed,0);assert.equal(f.planner.nativeGameExecutionState(),1);}finally{motion?.dispose();t.close();f.close();}
});

test('Farm distinguishes a zero-age submit from positive travel even inside the sampling margin, including recovery',()=>{
 const f=fixture({peer:true}),t=terrain(f);let recovered;
 try{
  const proposal=prepare(f),table=prepareNativeFarmArrivalGpuTable(t.prepare(proposal));
  assert.equal(f.commit({ticket:proposal.ticket.ticket}),1);
  const held=f.planner.nativeFarmArrivalRouteExecution(f.actor);
  assert.equal(held.yaw,proposal.sourceRequest.pose.yaw);
  const nativeRoute=held.nativeRoute,binding=held.binding,worldBoundary=binding.reference.worldBoundary;
  const presentation={...f.planner.captureNativeRoutePresentation(nativeRoute.routeHandle),worldBoundary};
  const support=t.support.prepareNativeRoute(presentation,{terrainManifest:t.manifest});
  recovered=createRecoveredWorkerRouteGpuMotion({actorId:f.worker.id,support,
   resources:{version:1,kind:23,phase:'committed',worldBoundary,nativeRoute,nativeFarmArrivalBinding:binding,presentation}});
  assert.equal(sampleNativeRouteGpuTableRelative(table,0).yaw,Math.fround(held.yaw));
  assert.equal(recovered.sample(proposal.startTime).yaw,Math.fround(held.yaw));
  const age=2**-22;f.move(age);
  const moving=f.planner.nativeFarmArrivalRouteExecution(f.actor),sample=sampleNativeRouteGpuTableRelative(table,age);
  assert.notEqual(moving.yaw,held.yaw);
  assert.equal(sample.relativeTime,0);
  assert.equal(sample.yaw,Math.fround(moving.yaw));
  assert.equal(recovered.sample(proposal.startTime+age).yaw,Math.fround(moving.yaw));
 }finally{recovered?.dispose();t.close();f.close();}
});

test('Farm revalidation retains the same texture/uniform/buffer/registry entry and unchanged relative data needs no upload',()=>{
 const f=fixture({peer:true}),t=terrain(f),registry=createWebGpuResourceRegistry();let motion,hook;try{const p=prepare(f,true);motion=createNativeFarmArrivalGpuMotion({actorId:f.worker.id,support:t.prepare(p),resourceRegistry:registry});motion.resolve(null,'Idle',2.5);const texture=motion.texture,version=texture.version,node=motion.clockNode,key=node.getCacheKey(true),owned=registry.status().owned[0],group=new NodeUniformsGroup('farm-time',node.groupNode);group.addUniform(new NumberNodeUniform(new NodeUniform('age','float',node)));void group.buffer;const calls=[],buffer={};let uploads=0;const backend={get:()=>({buffer}),updateBinding(){uploads++;}};hook=installRemoteClockBindings({backend},{registerClockBinding:(target,binding)=>calls.push({target,binding})});backend.updateBinding(group);f.move(.2);const next=f.planner.revalidateNativeFarmArrivalRouteProposal(p.ticket).proposal,result=motion.retargetNativeFarmArrival(t.prepare(next),{retagClock:hook.retagNativeFarmArrival});assert(result);assert.equal(result.changedData,false);assert.equal(motion.texture,texture);assert.equal(texture.version,version);assert.equal(motion.clockNode,node);assert.equal(node.getCacheKey(true),key);assert.equal(calls[1].target,buffer);assert.equal(uploads,1);assert.deepEqual(calls[1].binding.nativeFarmArrival,next.nativeFarmArrival);assert.equal(registry.status().owned.length,1);assert.deepEqual(registry.status().owned[0],owned);motion.seal();assert.throws(()=>motion.retargetNativeFarmArrival(t.prepare(next),{retagClock:hook.retagNativeFarmArrival}),/already published/);}finally{hook?.dispose();motion?.dispose();assert.equal(registry.status().owned.length,0);registry.dispose();t.close();f.close();}
});

test('zero Farm arrival uses one native knot, retains double source metadata and creates no synthetic segment',()=>{
 const f=fixture({inside:true}),t=terrain(f);let motion;try{const p=prepare(f,true),support=t.prepare(p);assert(support?.valid());assert.equal(p.points.length,0);assert.equal(support.actor.segments.length,0);const table=prepareNativeFarmArrivalGpuTable(support);assert.equal(table.count,1);assert.equal(table.duration,0);assert.equal(table.presentation.sourceRequest.pose.x,f.worker.x);motion=createNativeFarmArrivalGpuMotion({actorId:f.worker.id,support});const value=motion.sample(p.startTime);for(const k of ['x','z','runPhase','walkPhase','carryPhase','runRemaining'])close(value[k],p.sourceRequest.pose[k]);close(value.yaw,p.sourceRequest.pose.yaw,1e-6);assert.equal(value.running,0);assert.equal(value.currentSpeed,0);assert.equal(value.arrived,1);}finally{motion?.dispose();t.close();f.close();}
});

test('Farm metadata compiles the exact existing Home movement shader rather than a new motion program',()=>{
 const f=fixture(),h=nativeHomeRouteFixture(),t=terrain(f),u=terrain(h),renderer=new WebGPURenderer({canvas:{width:1,height:1,style:{},addEventListener(){},removeEventListener(){},getContext(){return null;}}}),geometry=new BoxGeometry(),camera=new PerspectiveCamera(),materials=[];let farm,home;renderer.hasFeature=()=>true;const shader=motion=>{const material=new MeshBasicNodeMaterial(),mesh=new Mesh(geometry,material);materials.push(material);motion.bind(material);const builder=renderer.backend.createNodeBuilder(mesh,renderer);builder.scene=t.scene;builder.camera=camera;builder.build();return builder.vertexShader;};try{const p=prepare(f),q=h.prepareHome().proposal;farm=createNativeFarmArrivalGpuMotion({actorId:f.worker.id,support:t.prepare(p)});home=createNativeHomeRouteGpuMotion({actorId:h.worker.id,support:u.support.prepareNativeHomeRouteProposal(q,{terrainManifest:u.manifest})});assert.equal(shader(farm),shader(home));}finally{farm?.dispose();home?.dispose();materials.forEach(m=>m.dispose());geometry.dispose();t.close();u.close();f.close();h.close();}
});

test('terrain/owner aliases and unsupported lifecycle cannot acquire or clone another motion resource',()=>{
 const f=fixture(),t=terrain(f);let motion;try{const p=prepare(f),support=t.prepare(p);assert.equal(t.support.prepareNativeHomeRouteProposal(p,{terrainManifest:t.manifest}),null);assert.throws(()=>createNativeHomeRouteGpuMotion({actorId:f.worker.id,support}),/Home requires/);assert.throws(()=>createNativeFarmArrivalGpuMotion({actorId:'worker-99999',support}),/identity/);assert.equal(t.support.prepareNativeFarmArrivalProposal({...p,sourceRequest:{...p.sourceRequest,centerId:9999}},{terrainManifest:t.manifest}),null);assert.equal(t.support.prepareNativeFarmArrivalProposal(p,{terrainManifest:{epoch:'other',chunks:[]}}),null);motion=createNativeFarmArrivalGpuMotion({actorId:f.worker.id,support});assert.throws(()=>motion.prepareSuspended(),/prepared lifecycle/);assert.throws(()=>motion.prepareStopped(),/selector/);assert.equal(motion.status().dataReferences,1);t.residency.remove(0,0,2);assert.equal(support.valid(),false);assert.equal(motion.valid(),false);}finally{motion?.dispose();t.close();f.close();}
});

test('pthread corridor produces the same native terrain/table/phase adapter',async()=>{
 const {default:factory}=await import('../public/wild-engine/spatial-threaded.mjs'),runtime=await createThreadedSpatialWorld(factory);let f,t,motion;try{f=fixture({core:runtime.core,peer:true});t=terrain(f);const p=prepare(f,true);motion=createNativeFarmArrivalGpuMotion({actorId:f.worker.id,support:t.prepare(p)});assert.equal(f.commit({ticket:p.ticket.ticket}),1);f.move(.2);const actual=f.planner.nativeFarmArrivalRouteExecution(f.actor),value=motion.sample(f.state.elapsed);close(value.x,actual.x);close(value.runPhase,actual.runPhase);}finally{motion?.dispose();t?.close();f?.close();await runtime.dispose();}
});

test('the native run-budget split changes GPU phases from Run to Walk without a second route',()=>{
 const f=fixture({peer:true,configureState(state){state.workers[0].runRemaining=1.25;}}),t=terrain(f);let motion;try{const p=prepare(f,true);assert(p.runDistance>0&&p.runDistance<p.distance);motion=createNativeFarmArrivalGpuMotion({actorId:f.worker.id,support:t.prepare(p)});const texture=motion.texture;assert.equal(f.commit({ticket:p.ticket.ticket}),1);let runs=0,walks=0;for(let i=1;i<40;i++){const at=p.startTime+(p.endTime-p.startTime)*i/40;f.move(at-f.state.elapsed);const native=f.planner.nativeFarmArrivalRouteExecution(f.actor),sample=motion.sample(at);for(const k of ['x','z','runPhase','walkPhase','runRemaining'])close(sample[k],native[k]);assert.equal(sample.running,Number(native.running));if(native.running)runs++;else walks++;assert.equal(motion.texture,texture);}assert(runs>0&&walks>0);}finally{motion?.dispose();t.close();f.close();}
});
