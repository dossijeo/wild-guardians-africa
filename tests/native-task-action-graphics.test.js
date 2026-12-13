import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {webcrypto} from 'node:crypto';
import {setImmediate as nextTurn} from 'node:timers/promises';
import {Scene,MeshBasicMaterial,DoubleSide,PerspectiveCamera,Vector3} from 'three';
import {vec4} from 'three/tsl';
import {MeshStandardNodeMaterial,WebGPURenderer,NodeMaterial} from 'three/webgpu';
import Renderer from '../node_modules/three/src/renderers/common/Renderer.js';
import {clone} from 'three/addons/utils/SkeletonUtils.js';
import {createNativeTaskGameFixture} from './helpers/native-task-game-execution.js';
import {nativeActionSave,restoreNativeActionGame} from './helpers/native-task-action-restoration.js';
import {tick} from '../src/simulation/game.js';
import {nativeTaskActionReferenceFromProposal,copyNativeTaskActionReference} from '../src/world/native-task-action-presentation.js';
import {createWebGpuTerrainResidency} from '../src/rendering/webgpu-terrain-residency.js';
import {createConfirmedTerrainSupport} from '../src/rendering/confirmed-terrain-support.js';
import {createNativeTaskActionGpuMotion} from '../src/rendering/native-task-action-gpu-motion.js';
import {createWebGpuWorkerRoster} from '../src/rendering/webgpu-worker-roster.js';
import {createWebGpuConfirmedWorker} from '../src/rendering/webgpu-confirmed-worker.js';
import {PROFILES} from '../src/simulation/workforce.js';
import {createWebGpuResourceRegistry} from '../src/rendering/webgpu-resource-registry.js';
import {loadBakedWorkerWalkAsset} from '../src/rendering/baked-worker-walk-catalog.js';
import {actorAsset} from './helpers/actor-geometry.js';
import {prepareWorkerClips} from '../src/rendering/worker-clips.js';
import {installRemoteClockBindings} from '../src/rendering/remote-clock-bindings.js';
import {floorFloat32} from '../src/float32-time.js';
import {createWebGpuPicker} from '../src/rendering/webgpu-picker.js';

const fetcher=async url=>{const bytes=await readFile('public'+url);return {ok:true,json:async()=>JSON.parse(bytes),arrayBuffer:async()=>bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength)};};
async function fixture({bootstrap=false,onBake,taskKind}={}){
 const native=createNativeTaskGameFixture({taskKind}),actorId=native.state.workers[0].id,packet=native.planner.captureNativeRoutePresentation(native.proposals[0].expectedRouteHandle),scene=new Scene(),ground=new MeshBasicMaterial({side:DoubleSide}),residency=createWebGpuTerrainResidency({scene,material:ground}),chunks=[];
 for(let z=-1;z<=1;z++)for(let x=-1;x<=1;x++){native.session.core.selectChunk(x,z);residency.replace(native.session.core.chunkPayload(),1,'action-graphics');chunks.push({cx:x,cz:z,revision:1});}
 const terrain=createConfirmedTerrainSupport({residency}),manifest={epoch:'action-graphics',chunks};tick(native.state,.01,native.nav);
 const state=structuredClone(native.state);state.workers=state.workers.filter(w=>w.id===actorId);const profile=state.workers[0].profile,clips=['Walk_Skip','Run','Harvest','Plant','Water','Idle'],values=await Promise.all(clips.map(clip=>loadBakedWorkerWalkAsset(profile,{clip,fetcher,subtle:webcrypto.subtle}))),bakes=new Map(clips.map((c,i)=>[c,values[i]])),asset=await actorAsset(bakes.get('Walk_Skip').meta.source),library=JSON.parse(await readFile('public/content/worker-actions.json'))[profile],registry=createWebGpuResourceRegistry(),retired=[],errors=[];let acquires=0,pickAge=0,pickTime=state.elapsed;
 const renderer={backend:{isWebGPUBackend:true},library:{fromMaterial:()=>new MeshStandardNodeMaterial()}},admission={async prepare(){},async prepareAndPublish(_object,_options,publish){publish();},deferRelease(_root,release){retired.push(release);}},bank={async acquire(){acquires++;return {model:clone(asset.scene),clips:prepareWorkerClips(asset.animations),library,release(){}};},dispose(){}},get=clip=>({get:async()=>{await onBake?.(clip);return bakes.get(clip);}}),roster=createWebGpuWorkerRoster({scene,residency,state,assetBank:bank,renderer,resourceRegistry:registry,pipelineAdmission:admission,bakedWalkBank:get('Walk_Skip'),bakedRunBank:get('Run'),bakedHarvestBank:get('Harvest'),bakedPlantBank:get('Plant'),bakedWaterBank:get('Water'),bakedIdleBank:get('Idle'),onError:e=>errors.push(e),onBakedWalkError:(_p,e)=>errors.push(e)});
 roster.sync();if(!bootstrap)await roster.prepareNativeRoute(actorId,terrain.prepareNativeRoute(packet,{terrainManifest:manifest}),{getPickTime:()=>pickTime});
 tick(native.state,native.proposals[0].endTime-native.state.elapsed+.05,native.nav);state.workers[0]=structuredClone(native.state.workers[0]);state.tasks=structuredClone(native.state.tasks);state.elapsed=native.state.elapsed;roster.sync();pickTime=packet.endTime;
 const result=native.planner.prepareNativeTaskActionProposal(native.planner.nativeTaskActionRequest(actorId));assert.equal(result.status,'proposed');const proposal=result.proposal,reference=nativeTaskActionReferenceFromProposal(proposal),support=terrain.prepareNativeTaskAction(reference);
 return {...native,actorId,state,scene,residency,terrain,manifest,roster,registry,retired,errors,renderer,admission,bakes,reference,support,proposal,get acquires(){return acquires;},set pickAge(v){pickAge=v;},getPickAge:()=>pickAge,projectAction(age){
  this.advance(reference.startTime+age);
  const execution=native.planner.projectNativeTaskActionExecution(native.state,native.state.workers[0]);
  state.elapsed=native.state.elapsed;
  state.workers[0]=structuredClone(native.state.workers[0]);
  roster.sync();
  return {...execution,actorId:execution.binding.reference.request.nativeRoute.actorId,bodyId:execution.binding.reference.request.bodyId};
 },flush(){for(const release of retired.splice(0))release();},advance(at){native.state.elapsed=at;assert.equal(native.planner.advanceNativeRouteExecution(at).status,'advanced');native.planner.commitNativeCausalClock();},commit(prepared=proposal){assert.equal(native.w.nav_intent_barrier_proposal_ticket(),1);const t=Array.from(new Float64Array(native.w.memory.buffer,native.w.nav_intent_barrier_proposal_ticket_ptr(),6));assert.equal(native.w.nav_task_action_proposal_commit_bound(...t.slice(0,5),prepared.ticket.ticket),1);native.planner.commitNativeCausalClock();return native.planner.nativeTaskActionBinding(actorId);},close(){roster.dispose();for(const release of retired.splice(0))release();terrain.dispose();residency.dispose();ground.dispose();for(const b of values)b.dispose();registry.dispose();native.close();}};
}
function bodyMeshes(root){const result=[];root.traverse(node=>{if(node.isMesh&&!node.userData.wgCpuPickProxy&&node._wgWalkAttachmentIndex===undefined)result.push({mesh:node,geometry:node.geometry,index:node.geometry.index});});return result;}

for(const late of [false,true])test(`the existing roster prepares and adopts the real arrived action on its original body (${late?'late source':'exact source'})`,async()=>{
 const f=await fixture();let part;try{const actor=f.roster.get(f.actorId),anchor=actor.root.position.clone(),before=bodyMeshes(actor.root),materials=before.map(i=>i.mesh.material),body=f.body(1),count=f.acquires;part=await f.roster.prepareNativeTaskActionProposal(f.support,{getPickAge:f.getPickAge});assert(part.valid());assert(part.request.options.include.every(mesh=>before.some(item=>item.mesh===mesh&&mesh.visible)));assert.equal(f.acquires,count);assert.deepEqual(before.map(i=>i.mesh.material),materials);assert.equal(f.roster.nativeRouteCurrent(f.actorId,f.reference.request.nativeRoute),true);
  if(late){f.advance(f.state.elapsed+.3);assert.equal(f.planner.revalidateNativeTaskActionProposal(f.proposal.ticket).status,'revalidated');}
  part.activate();const proof=f.commit();assert(part.validateCommit({nativeTaskActionBinding:proof}));part.finalize({nativeTaskActionBinding:proof});assert.equal(f.roster.get(f.actorId),actor);assert.equal(f.roster.nativeRouteCurrent(f.actorId,f.reference.request.nativeRoute),false);assert(actor.root.position.equals(anchor));for(const item of before){assert.equal(item.mesh.geometry,item.geometry);assert.equal(item.geometry.index,item.index);}assert.deepEqual(f.body(1),body);assert.equal(f.acquires,count);f.flush();assert.equal(f.registry.status().owned.filter(r=>r.namespace==='native-gpu-motion').length,0,'the departed route table retires; action has no new trajectory texture');f.pickAge=floorFloat32(.35);const restore=actor.preparePick();restore();assert.equal(f.roster.releaseNativeRoute(f.actorId,f.reference.request.nativeRoute),false);assert.equal(f.roster.releaseNativeTaskAction(f.actorId,proof),true);assert.equal(f.roster.releaseNativeTaskAction(f.actorId,proof),false);assert.deepEqual(f.errors,[]);
 }finally{part?.cancel();f.close();}
});

test('an action candidate rolls back and cancels without replacing the original actor or route data',async()=>{
 const f=await fixture();let part;try{const actor=f.roster.get(f.actorId),before=bodyMeshes(actor.root),materials=before.map(i=>i.mesh.material),owned=f.registry.status().owned.filter(r=>r.namespace==='native-gpu-motion');part=await f.roster.prepareNativeTaskActionProposal(f.support,{getPickAge:f.getPickAge});part.activate();part.rollback();assert(part.valid());assert.deepEqual(before.map(i=>i.mesh.material),materials);assert.equal(f.roster.nativeRouteCurrent(f.actorId,f.reference.request.nativeRoute),true);part.activate();f.state.workers[0].taskId='task-999';f.roster.sync();assert.equal(part.valid(),false);assert.equal(part.cancel(),true);f.flush();assert.deepEqual(before.map(i=>i.mesh.material),materials);assert.deepEqual(f.registry.status().owned.filter(r=>r.namespace==='native-gpu-motion'),owned);assert.equal(f.acquires,1);assert.deepEqual(f.errors,[]);}finally{part?.cancel();f.close();}
});

test('a new consumer prepares a current native action from its real binding without fabricating a route',async()=>{
 const f=await fixture({bootstrap:true});let part;try{const proof=f.commit();assert.equal(f.planner.nativeRouteTiming(proof.reference.request.nativeRoute.routeHandle),null);part=await f.roster.prepareNativeTaskActionProposal(f.support,{getPickAge:f.getPickAge,nativeTaskActionBinding:proof});part.activate();part.finalize({nativeTaskActionBinding:proof});assert.equal(f.roster.status().native,1);assert.equal(f.registry.status().owned.filter(r=>r.namespace==='native-gpu-motion').length,0);assert.equal(f.acquires,1);f.pickAge=floorFloat32(.5);const restore=f.roster.get(f.actorId).preparePick();restore();assert.deepEqual(f.errors,[]);}finally{part?.cancel();f.close();}
});

test('removing an actor with an activated unpublished action retires both candidate and source owners',async()=>{
 const f=await fixture();let part;try{part=await f.roster.prepareNativeTaskActionProposal(f.support,{getPickAge:f.getPickAge});part.activate();f.state.workers=[];f.roster.sync();assert.equal(part.valid(),false);assert.equal(part.cancel(),false);f.flush();assert.equal(f.roster.status().count,0);assert.equal(f.registry.status().owned.length,0);assert.deepEqual(f.errors,[]);}finally{part?.cancel();f.close();}
});

test('a fresh action consumer can roll back to its original materials before admitting the action',async()=>{
 const f=await fixture({bootstrap:true});let part;try{const proof=f.commit();part=await f.roster.prepareNativeTaskActionProposal(f.support,{getPickAge:f.getPickAge,nativeTaskActionBinding:proof});part.activate();part.rollback();assert(part.valid());part.activate();part.cancel();f.flush();assert.equal(f.roster.status().native,0);assert.equal(f.roster.status().nativePreparing,0);assert.equal(f.acquires,1);assert.deepEqual(f.errors,[]);}finally{part?.cancel();f.close();}
});

test('a changed task or unrelated action receipt cannot finalize a graphical candidate',async()=>{
 const f=await fixture();let part;try{part=await f.roster.prepareNativeTaskActionProposal(f.support,{getPickAge:f.getPickAge});part.activate();const proof=f.commit(),foreign=structuredClone(proof);foreign.reference.request.bodyId++;foreign.preparedReference.request.bodyId++;assert.throws(()=>part.validateCommit({nativeTaskActionBinding:foreign}),/issued source/);assert(part.valid());part.finalize({nativeTaskActionBinding:proof});assert.equal(f.roster.releaseNativeTaskAction(f.actorId,{...proof,actionSequence:proof.actionSequence+1}),false);assert.equal(f.roster.status().native,1);assert.deepEqual(f.errors,[]);}finally{part?.cancel();f.close();}
});

test('normal on-demand picking follows the stationary action transform and animated body at submitted ages',async()=>{
 const f=await fixture();let part;try{part=await f.roster.prepareNativeTaskActionProposal(f.support,{getPickAge:f.getPickAge});part.activate();const proof=f.commit();part.finalize({nativeTaskActionBinding:proof});f.flush();const camera=new PerspectiveCamera(45,1,.1,100),{x,z}=proof.reference.origin,y=f.residency.surface(x,z);camera.position.set(x,y+3,z+6);camera.lookAt(x,y+.8,z);camera.updateMatrixWorld(true);const picker=createWebGpuPicker({scene:f.scene,camera,state:f.state,animals:{get:()=>null},workers:f.roster,cropBounds:()=>[]});
  for(const age of [.1,.8,1.6]){f.pickAge=floorFloat32(age);let hit=null;for(const height of [.7,1,1.3,.4,1.5]){const point=new Vector3(x,y+height,z).project(camera),result=picker.pick({x:point.x,y:point.y});if(result.entityId===f.actorId){hit=result;break;}}assert(hit,'action age '+age+' had no body hit');assert.equal(hit.entityId,f.actorId);}assert.deepEqual(f.errors,[]);
 }finally{part?.cancel();f.close();}
});

test('an instantaneous graphical declaration keeps its typed physical clock in the actual shader binding',async()=>{
 const f=await fixture();let motion,variant;const gpu=new WebGPURenderer({canvas:{width:1,height:1,style:{},addEventListener(){},removeEventListener(){},getContext(){return null;}}});gpu.hasFeature=()=>true;
 try{const reference=copyNativeTaskActionReference({...f.reference,request:{...f.reference.request,actionKind:'repair',duration:0},endTime:f.reference.startTime});motion=createNativeTaskActionGpuMotion({actorId:f.actorId,support:f.terrain.prepareNativeTaskAction(reference)});const actor=f.roster.get(f.actorId),phases={clipNames:motion.clipNames,clipNode:motion.clipNode,resolve:motion.resolve,sampleClip:()=>motion.sampleClip(0),sampleForClip:(clip,duration)=>motion.sampleForClip(0,clip,duration)};variant=actor.prepareNativeMotionVariant(phases,{clipBakes:[f.bakes.get('Idle')],clip:actor.isBakedRunning()?'Run':'Walk_Skip'});const {mesh,material}=variant.materialAlternatives[0],saved=mesh.material;try{mesh.material=material;const builder=gpu.backend.createNodeBuilder(mesh,gpu);builder.scene=f.scene;builder.camera=new PerspectiveCamera();builder.build();const tags=builder.getBindings().flatMap(g=>g.bindings??[]).flatMap(b=>b.uniforms??[]).map(u=>u.nodeUniform?.node?.[Symbol.for('wild-guardians.remote-clock')]).filter(t=>t?.nativeAction);assert(tags.length>0);assert(tags.every(t=>t.nativeAction.request.duration===0));assert.match(builder.vertexShader,/clamp/);assert.equal(motion.sampleForClip(0,'Idle',f.bakes.get('Idle').meta.duration),0);}finally{mesh.material=saved;}assert.equal(f.planner.nativeTaskActionBinding(f.actorId),null);}finally{variant?.dispose();motion?.dispose();f.close();}
});

test('stationary action terrain depends on its current foot and rejects changed triangles',async()=>{
 const f=await fixture();try{assert(f.support.valid());assert.equal(f.terrain.prepareNativeRoute(f.proposal,{terrainManifest:f.manifest}),null);const {x,z}=f.reference.origin,cx=Math.floor((x+24)/48),cz=Math.floor((z+24)/48),key=`${cx},${cz}`;assert(f.support.unchangedBy({changedKeys:new Set(['4,4'])}));assert.equal(f.support.unchangedBy({changedKeys:new Set([key]),get:()=>null}),false);f.residency.get(cx,cz).geometry.attributes.position.needsUpdate=true;assert.equal(f.support.valid(),false);assert.throws(()=>createNativeTaskActionGpuMotion({actorId:f.actorId,support:f.support}),/support/);}finally{f.close();}
});

test('an unpublished action retargets the same graph and clock without allocating a texture or material',async()=>{
 const f=await fixture(),hook=installRemoteClockBindings({backend:{get:()=>({buffer:null}),updateBinding(){}}},{registerClockBinding(){throw Error('No compiled uniform');}});let motion;try{motion=createNativeTaskActionGpuMotion({actorId:f.actorId,support:f.support});const node=motion.clockNode,clip=motion.clipNode,key=node.getCacheKey(),owned=f.registry.status().owned.length;f.advance(f.state.elapsed+.3);const next=f.planner.revalidateNativeTaskActionProposal(f.proposal.ticket);assert.equal(next.status,'revalidated');const ref=nativeTaskActionReferenceFromProposal(next.proposal),support=f.terrain.prepareNativeTaskAction(ref);assert.equal(motion.retargetNativeTaskAction(support,{retagClock:hook.retagNativeTaskAction}).changedData,false);assert.equal(motion.clockNode,node);assert.equal(motion.clipNode,clip);assert.equal(node.getCacheKey(),key);assert.equal(f.registry.status().owned.length,owned);assert.deepEqual(node[Symbol.for('wild-guardians.remote-clock')].nativeAction,ref);motion.seal();assert.throws(()=>motion.retargetNativeTaskAction(support,{retagClock:hook.retagNativeTaskAction}),/published/);}finally{motion?.dispose();hook.dispose();f.close();}
});

// These five declarations exercise graphical math, not ordinary task admission.
for(const [kind,logical] of [['initial',7.2],['water',3.4],['harvest',3.6],['crate',1],['repair',0]])test(`${kind}: finite graphical phases follow the authored worker timing without a JS timer`,async()=>{
 const f=await fixture();let motion;try{const duration=logical/1.5,reference=copyNativeTaskActionReference({...f.reference,request:{...f.reference.request,actionKind:kind,duration},endTime:f.reference.startTime+duration}),support=f.terrain.prepareNativeTaskAction(reference);motion=createNativeTaskActionGpuMotion({actorId:f.actorId,support,anchorPosition:{x:2,y:3,z:4},anchorYaw:.2,heightOffset:.025});assert.deepEqual(motion.clockNode[Symbol.for('wild-guardians.remote-clock')].nativeAction,reference);assert.equal(motion.clockNode.value,0);for(const u of [0,.2,.53,.8,1]){const age=floorFloat32(duration*u),selected=motion.sampleClip(age),clipTime=motion.sampleForClip(age,selected,f.bakes.get(selected).meta.duration),progress=logical*u;assert.equal(selected,kind==='initial'?(progress<3.8?'Plant':'Water'):kind==='water'?'Water':kind==='repair'?'Idle':'Harvest');const expected=kind==='repair'?0:kind==='initial'?(selected==='Plant'?progress:progress-3.8):f.bakes.get(selected).meta.duration*u;assert(Math.abs(clipTime-expected)<.000002,`${clipTime} != ${expected}`);assert(motion.resolve(null,selected,f.bakes.get(selected).meta.duration).isNode);assert.equal(motion.sample(age).currentSpeed,0);}assert.throws(()=>motion.sampleForClip(.1,'Unknown',1));assert.equal(motion.clockNode.value,0);assert.equal(f.planner.nativeTaskActionBinding(f.actorId),null);}finally{motion?.dispose();f.close();}
});

test('a genuinely restored Initial action samples saved Water progress in its compiled actor graph',async()=>{
 const source=restoreNativeActionGame(nativeActionSave({kind:'initial',progress:3}).saved,{admitPeer:false}),f=await fixture();let motion,variant;
 const gpu=new WebGPURenderer({canvas:{width:1,height:1,style:{},addEventListener(){},removeEventListener(){},getContext(){return null;}}});gpu.hasFeature=()=>true;
 try{const request=source.planner.nativeTaskActionRequest(source.actor),candidate=source.planner.prepareNativeTaskActionProposal(request);assert.equal(candidate.status,'proposed');const reference=nativeTaskActionReferenceFromProposal(candidate.proposal);
  // Same generated terrain, but an actual fresh native declaration: no invented
  // route handle, action receipt, or restarted authored animation.
  motion=createNativeTaskActionGpuMotion({actorId:source.actor,support:f.terrain.prepareNativeTaskAction(reference)});assert.equal(motion.sampleClip(0),'Water');assert(Math.abs(motion.sampleForClip(0,'Water',f.bakes.get('Water').meta.duration)-.7)<.000002);
  const remaining=request.duration-request.initialElapsed;assert.equal(motion.sampleClip(floorFloat32(remaining)),'Water');assert(Math.abs(motion.sampleForClip(floorFloat32(remaining),'Water',f.bakes.get('Water').meta.duration)-3.4)<.000003);assert.throws(()=>motion.sample(Math.fround(request.duration)),/submitted relative float/);
  const actor=f.roster.get(f.actorId),phases={clipNames:motion.clipNames,clipNode:motion.clipNode,resolve:motion.resolve,sampleClip:()=>motion.sampleClip(0),sampleForClip:(clip,duration)=>motion.sampleForClip(0,clip,duration)};variant=actor.prepareNativeMotionVariant(phases,{clipBakes:motion.clipNames.map(c=>f.bakes.get(c)),clip:actor.isBakedRunning()?'Run':'Walk_Skip'});
  let clocks=0;for(const {mesh,material} of variant.materialAlternatives){const saved=mesh.material;try{mesh.material=material;const builder=gpu.backend.createNodeBuilder(mesh,gpu);builder.scene=f.scene;builder.camera=new PerspectiveCamera();builder.build();assert.match(builder.vertexShader,/clamp/);for(const group of builder.getBindings())for(const binding of group.bindings??[])for(const u of binding.uniforms??[]){const tag=u.nodeUniform?.node?.[Symbol.for('wild-guardians.remote-clock')];if(tag?.nativeAction){clocks++;assert.deepEqual(tag.nativeAction,reference);assert.equal(tag.nativeAction.request.initialElapsed,request.initialElapsed);assert.equal(tag.nativeAction.request.nativeRoute,undefined);}}}finally{mesh.material=saved;}}
  assert(clocks>0);assert.equal(source.planner.nativeTaskActionBinding(source.actor),null);assert.deepEqual(f.errors,[]);
 }finally{variant?.dispose();motion?.dispose();f.close();source.close();}
});

test('the real action binding compiles its typed clock and fixed transform for color and original shadow',async()=>{
 const f=await fixture();let part;const gpu=new WebGPURenderer({canvas:{width:1,height:1,style:{},addEventListener(){},removeEventListener(){},getContext(){return null;}}});gpu.hasFeature=()=>true;
 try{part=await f.roster.prepareNativeTaskActionProposal(f.support,{getPickAge:f.getPickAge});const actor=f.roster.get(f.actorId),camera=new PerspectiveCamera();let tags=0;for(const {mesh,material} of part.request.options.materialAlternatives){const selected=Array.isArray(material)?material[0]:material,body=mesh.material;mesh.material=selected;try{const builder=gpu.backend.createNodeBuilder(mesh,gpu);builder.scene=f.scene;builder.camera=camera;builder.build();assert.match(builder.vertexShader,/textureLoad/);for(const group of builder.getBindings())for(const binding of group.bindings??[])for(const uniform of binding.uniforms??[]){const tag=uniform.nodeUniform?.node?.[Symbol.for('wild-guardians.remote-clock')];if(tag?.nativeAction){tags++;assert.deepEqual(tag.nativeAction,f.reference);assert.equal(tag.nativeRoute,undefined);}}
   const shadowScene=new Scene(),shadow=new NodeMaterial();shadow.isShadowPassMaterial=true;shadow.colorNode=vec4(0,0,0,1);shadowScene.overrideMaterial=shadow;let seen=false;Renderer.prototype.renderObject.call({_handleObjectFunction(object,material){seen=true;assert.equal(material.positionNode,selected.positionNode);const saved=object.material;try{object.material=material;const pass=gpu.backend.createNodeBuilder(object,gpu);pass.scene=shadowScene;pass.camera=camera;pass.build();assert.match(pass.vertexShader,/textureLoad/);}finally{object.material=saved;}}},mesh,shadowScene,{},mesh.geometry,selected,null,null);assert(seen);
  }finally{mesh.material=body;}}assert(tags>0);assert.equal(f.roster.get(f.actorId),actor);assert.deepEqual(f.errors,[]);}finally{part?.cancel();f.close();}
});

for(const profile of PROFILES)test(`${profile.id}: relative action phases select original Plant/Water poses and tools on the resident body`,async()=>{
 const f=await fixture(),clips=['Walk_Skip','Plant','Water'],values=await Promise.all(clips.map(clip=>loadBakedWorkerWalkAsset(profile.id,{clip,fetcher,subtle:webcrypto.subtle}))),bakes=new Map(clips.map((c,i)=>[c,values[i]])),asset=await actorAsset(bakes.get('Walk_Skip').meta.source),library=JSON.parse(await readFile('public/content/worker-actions.json'))[profile.id],duration=7.2/profile.speed,ref=copyNativeTaskActionReference({...f.reference,request:{...f.reference.request,actionKind:'initial',duration},endTime:f.reference.startTime+duration}),motion=createNativeTaskActionGpuMotion({actorId:f.actorId,support:f.terrain.prepareNativeTaskAction(ref)});let gpuActor,cpuActor,variant,age=0;
 const make=async()=>{const entity={id:f.actorId,profile:profile.id,status:'walking',running:false,walkPhase:0,x:0,z:0,taskId:'task-1'},state={workers:[entity],tasks:[{id:'task-1',kind:'initial'}],elapsed:0},model=clone(asset.scene),actor=await createWebGpuConfirmedWorker({scene:new Scene(),residency:{get:()=>null},state,actorId:f.actorId,presentationWorkerHeadings:new Map([[f.actorId,0]]),renderer:f.renderer,assetBank:{async acquire(){return {model,clips:prepareWorkerClips(asset.animations),library,release(){}};}}});actor.root.visible=true;return {actor,entity,state,model};};
 try{const gpu=await make(),cpu=await make();gpuActor=gpu.actor;cpuActor=cpu.actor;await gpu.actor.installBakedWalk(bakes.get('Walk_Skip'),{pipelineAdmission:{async prepare(){},async prepareAndPublish(_r,_o,publish){publish();}}});gpu.actor.root.visible=true;const before=bodyMeshes(gpu.actor.root),phases={clipNames:motion.clipNames,clipNode:motion.clipNode,resolve:motion.resolve,sampleClip:()=>motion.sampleClip(age),sampleForClip:(clip,d)=>motion.sampleForClip(age,clip,d)};variant=gpu.actor.prepareNativeMotionVariant(phases,{clipBakes:[bakes.get('Plant'),bakes.get('Water')]});variant.activate();const tools=variant.materialAlternatives.filter(i=>i.mesh._wgWalkAttachmentIndex!==undefined);assert.equal(tools.length,6);
  for(const u of [.07,.3,.7,.9]){age=floorFloat32(duration*u);cpu.entity.status='acting';cpu.entity.actionRemaining=duration-age;cpu.actor.update();cpu.actor.root.updateMatrixWorld(true);gpu.actor.root.updateMatrixWorld(true);const selected=motion.sampleClip(age),restore=variant.preparePick(),proxies=[];gpu.actor.root.traverse(n=>{if(n.isMesh&&n.visible&&n.userData.wgCpuPickProxy)proxies.push(n);});let error=0;
   try{cpu.model.traverse(source=>{if(!source.isSkinnedMesh)return;const original=gpu.model.getObjectByName(source.name),proxy=proxies.find(n=>n.geometry.index===original.geometry.index);assert(proxy);for(let i=0;i<source.geometry.attributes.position.count;i+=Math.max(1,Math.floor(source.geometry.attributes.position.count/40))){const a=source.getVertexPosition(i,new Vector3()).applyMatrix4(source.matrixWorld),b=proxy.getVertexPosition(i,new Vector3()).applyMatrix4(proxy.matrixWorld);error=Math.max(error,a.distanceTo(b));}});
    for(const {mesh} of tools){const proxy=proxies.find(n=>n.geometry===mesh.geometry);if(selected==='Plant'){assert.equal(proxy,undefined);continue;}assert(proxy);const original=cpu.model.getObjectByName(bakes.get('Water').meta.attachments[mesh._wgWalkAttachmentIndex].name);for(let i=0;i<mesh.geometry.attributes.position.count;i+=Math.max(1,Math.floor(mesh.geometry.attributes.position.count/10))){const a=original.getVertexPosition(i,new Vector3()).applyMatrix4(original.matrixWorld),b=proxy.getVertexPosition(i,new Vector3()).applyMatrix4(proxy.matrixWorld);error=Math.max(error,a.distanceTo(b));}}
    assert(error<.02,`${selected} pose error ${error}`);
   }finally{restore();}
  }
  for(const {mesh,geometry,index} of before){assert.equal(mesh.geometry,geometry);assert.equal(geometry.index,index);}assert.equal(motion.clockNode.value,0);assert.equal(f.planner.nativeTaskActionBinding(f.actorId),null);
 }finally{variant?.dispose();motion.dispose();gpuActor?.dispose();cpuActor?.dispose();for(const b of values)b.dispose();f.close();}
});

for(const resident of [false,true])test(`the acquired action owns the same rig with an ordinary Water bake ${resident?'already selected':'finishing during replacement admission'}`,{timeout:15000},async()=>{
 let releaseWater,requestWater;
 const waterRequested=new Promise(resolve=>requestWater=resolve),waterHeld=new Promise(resolve=>releaseWater=resolve);
 let firstWater=true;
 const f=await fixture({bootstrap:true,taskKind:'initial',onBake(clip){
  if(clip==='Water'&&firstWater){firstWater=false;requestWater();return waterHeld;}
 }});
 try{
  for(let i=0;i<100&&!f.roster.get(f.actorId)?.hasBakedWalking();i++)await nextTurn();
  assert(f.roster.get(f.actorId)?.hasBakedWalking());
  const proof=f.commit(),ref=proof.reference,execution=f.projectAction(ref.request.duration*.7);
  await waterRequested;
  const actor=f.roster.get(f.actorId),before=bodyMeshes(actor.root),root=actor.root;
  assert(!actor.isBakedWatering());
  if(resident){
   releaseWater();
   for(let i=0;i<100&&!actor.isBakedWatering();i++)await nextTurn();
   assert(actor.isBakedWatering());
  }else{
   const publish=f.admission.prepareAndPublish.bind(f.admission);
   f.admission.prepareAndPublish=async function(object,options,commit){
    f.admission.prepareAndPublish=publish;
    releaseWater();
    await nextTurn();
    return publish(object,options,commit);
   };
  }
  const resources={version:1,kind:15,phase:'committed',worldBoundary:ref.worldBoundary,nativeTaskActionBinding:proof};
  const support=f.terrain.prepareNativeTaskAction(ref,{terrainManifest:f.manifest});
  f.pickAge=floorFloat32(execution.executedThrough-ref.startTime);
  await f.roster.prepareRecoveredTaskAction({execution,resources},support,{isCurrent:()=>true,getPickAge:f.getPickAge});
  assert(f.roster.recoveredTaskActionCurrent(f.actorId,ref));
  assert.equal(f.roster.get(f.actorId),actor);
  assert.equal(actor.root,root);
  assert(before.every(item=>item.geometry===item.mesh.geometry));
  assert.equal(f.roster.status().nativePreparing,0);
  assert(!actor.isBakedWatering());
  assert.deepEqual(f.errors,[]);
 }finally{releaseWater();f.close();}
});

test('a retired cold program releases the rig before the clip download settles',async()=>{
 const {stationaryWorkerProgram}=await import('../src/world/native-worker-stationary-program.js');
 let hold=false,release,started;
 const held=new Promise(resolve=>release=resolve),requested=new Promise(resolve=>started=resolve);
 const f=await fixture({bootstrap:true,taskKind:'initial',onBake(clip){
  if(hold&&clip==='Water'){hold=false;started();return held;}
 }});
 const first=new AbortController(),second=new AbortController();
 try{
  for(let i=0;i<100&&!f.roster.get(f.actorId)?.hasBakedWalking();i++)await nextTurn();
  const proof=f.commit(),ref=proof.reference,program=stationaryWorkerProgram(proof);
  const pose={id:f.actorId,profile:f.state.workers[0].profile};
  const load=signal=>f.roster.prepareObservedWorker(program,signal,pose,()=>ref.startTime,
   {prepareTerrain:()=>f.terrain.prepareNativeTaskAction(ref,{terrainManifest:f.manifest})});
  hold=true;
  const prior=load(first.signal);
  await requested;
  assert.equal(f.roster.status().nativePreparing,1);
  first.abort();
  assert.equal(f.roster.status().nativePreparing,0);
  const next=await load(second.signal);
  assert(next.valid());
  release();
  await assert.rejects(prior,{name:'AbortError'});
  assert(next.valid());
  assert.equal(f.roster.status().native,1);
  next.dispose();
  assert.equal(f.roster.status().native,0);
  assert.deepEqual(f.errors,[]);
 }finally{release();first.abort();second.abort();f.close();}
});
