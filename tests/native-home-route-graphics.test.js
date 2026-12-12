import {Scene,PerspectiveCamera,Vector3} from 'three';
import {WebGPURenderer,NodeMaterial} from 'three/webgpu';
import {vec4} from 'three/tsl';
import Renderer from '../node_modules/three/src/renderers/common/Renderer.js';
import {createWebGpuPicker} from '../src/rendering/webgpu-picker.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {nativeHomeRouteGraphicsFixture} from './helpers/native-home-route-graphics.js';
import {createNativeHomeRouteGpuMotion,createRecoveredWorkerRouteGpuMotion} from '../src/rendering/native-gpu-motion.js';
import {prepareNativeHomeRouteGpuTable,sampleNativeRouteGpuTableRelative} from '../src/rendering/native-route-gpu-table.js';
import {installRemoteClockBindings} from '../src/rendering/remote-clock-bindings.js';

function meshes(root){const result=[];root.traverse(mesh=>{if(mesh.isMesh&&!mesh.userData.wgCpuPickProxy)result.push({mesh,geometry:mesh.geometry,index:mesh.geometry.index,material:mesh.material,visible:mesh.visible});});return result;}

for(const late of [false,true])test(`genuine Home preparation retains its original actor, geometry and indices (${late?'late origin':'exact origin'})`,async()=>{
 const f=await nativeHomeRouteGraphicsFixture();let part;try{const actor=f.roster.get(f.actor),root=actor.root,anchor=root.position.clone(),before=meshes(root),body=f.body(1);part=await f.roster.prepareNativeHomeRouteProposal(f.support,{getPickTime:f.getPickTime});assert(part.valid());assert.equal(f.roster.get(f.actor),actor);assert.equal(f.acquires,1);assert(part.request.options.include.every(mesh=>before.some(v=>v.mesh===mesh)));assert.deepEqual(f.body(1),body);part.activate();part.rollback();assert(part.valid());for(const v of before){assert.equal(v.mesh.material,v.material);assert.equal(v.mesh.visible,v.visible);}let actual=f.proposal;
  if(late){f.advance(.3);const next=f.planner.revalidateNativeHomeRouteProposal(f.proposal.ticket);assert.equal(next.status,'revalidated');assert(next.timeTranslation.sameFloat32Motion);actual=next.proposal;}
  part.activate();const data=f.commitHome(actual,f.proposal);part.finalize(data);f.sync();f.flush();assert.equal(f.roster.get(f.actor),actor);assert.equal(actor.root,root);assert(root.position.equals(anchor));for(const v of before){assert.equal(v.mesh.geometry,v.geometry);assert.equal(v.mesh.geometry.index,v.index);if(v.mesh._wgWalkAttachmentIndex!==undefined)assert.equal(v.mesh.visible,false);}assert.deepEqual(f.body(1),body);assert.equal(f.registry.status().owned.filter(r=>r.namespace==='native-gpu-motion').length,1);assert.equal(f.roster.releaseNativeTaskSettlement(f.actor,{...data.nativeHomeRouteBinding.reference.sourceSettlement}),false);f.advance(.2);f.setPickTime(f.proposal.startTime+.2);const restore=actor.preparePick();restore();assert.notDeepEqual(f.body(1),body);assert.deepEqual(f.errors,[]);
 }finally{part?.cancel();f.close();}
});

test('Home cancellation restores its existing stationary materials and removal retires both owners',async()=>{
 for(const remove of [false,true]){const f=await nativeHomeRouteGraphicsFixture();let part;try{const actor=f.roster.get(f.actor),before=meshes(actor.root),owned=f.registry.status().owned.length,body=f.body(1);part=await f.roster.prepareNativeHomeRouteProposal(f.support,{getPickTime:f.getPickTime});part.activate();if(remove){f.state.workers=[];f.roster.sync();assert.equal(part.valid(),false);assert.equal(part.cancel(),false);f.flush();assert.equal(f.registry.status().owned.length,0);}else{assert(part.cancel());f.flush();assert.equal(f.registry.status().owned.length,owned);for(const v of before){assert.equal(v.mesh.material,v.material);assert.equal(v.mesh.visible,v.visible);assert.equal(v.mesh.geometry,v.geometry);}}assert.deepEqual(f.body(1),body);assert.deepEqual(f.planner.nativeTaskSettlementBinding(f.actor),f.held);assert.equal(f.planner.nativeHomeRouteBinding(f.actor),null);assert.deepEqual(f.errors,[]);
  }finally{part?.cancel();f.close();}}
});

test('Home cannot consume another stationary provenance or a changed returning entity',async()=>{
 const f=await nativeHomeRouteGraphicsFixture();let part;try{const bad={...f.support,presentation:structuredClone(f.proposal)};bad.presentation.sourceSettlement.reference.pose.yaw+=.1;bad.presentation.sourceSettlement.preparedReference.pose.yaw+=.1;bad.presentation.nativeHome.sourceSettlement.reference.pose.yaw+=.1;bad.presentation.nativeHome.sourceSettlement.preparedReference.pose.yaw+=.1;await assert.rejects(f.roster.prepareNativeHomeRouteProposal(bad,{getPickTime:f.getPickTime}),/source worker/);part=await f.roster.prepareNativeHomeRouteProposal(f.support,{getPickTime:f.getPickTime});f.state.workers[0].villageId='village-999999';f.roster.sync();assert.equal(part.valid(),false);assert.throws(()=>part.activate(),/activation unavailable/);assert(part.cancel());f.flush();assert.equal(f.planner.nativeHomeRouteBinding(f.actor),null);
 }finally{part?.cancel();f.close();}
});

test('Home retags its prepared texture and scalar clocks without a second GPU motion owner',async()=>{
 const f=await nativeHomeRouteGraphicsFixture(),hook=installRemoteClockBindings({backend:{get:()=>({buffer:null}),updateBinding(){}}},{registerClockBinding(){throw Error('No compiled physical binding');}});let motion;
 try{const p=f.proposal,table=prepareNativeHomeRouteGpuTable(f.support),pose=f.held.reference.pose;assert.equal(table.nativeHome.actorId,p.actorId);motion=createNativeHomeRouteGpuMotion({actorId:f.actor,support:f.support,resourceRegistry:f.registry});const texture=motion.texture,metadata=Symbol.for('wild-guardians.remote-clock');assert.equal(motion.clockNode[metadata].nativeHome.actorId,p.actorId);assert.equal(motion.clockNode[metadata].nativeStart,undefined);for(const k of ['runPhase','walkPhase','carryPhase'])assert.equal(motion.sample(p.startTime)[k],Math.fround(pose[k]));const graphKey=motion.resolve(null,'Idle',2.5).getCacheKey();f.advance(.4);const next=f.planner.revalidateNativeHomeRouteProposal(p.ticket);assert.equal(next.status,'revalidated');assert(motion.retargetNativeHomeRoute(f.supportFor(next.proposal),{retagClock:hook.retagNativeHomeRoute}));assert.equal(motion.texture,texture);assert.equal(motion.resolve(null,'Idle',2.5).getCacheKey(),graphKey);assert.equal(f.registry.status().owned.filter(r=>r.namespace==='native-gpu-motion').length,1);assert.deepEqual(motion.clockNode[metadata].nativeHome,next.proposal.nativeHome);motion.setExecutionEpoch(next.proposal.startTime+.2);motion.seal();assert.throws(()=>motion.retargetNativeHomeRoute(f.supportFor(next.proposal),{retagClock:hook.retagNativeHomeRoute}),/already published/);
 }finally{motion?.dispose();hook.dispose();f.close();}
});

test('original Home skinning keeps its typed clock in real color and shadow shader programs',async()=>{
 const f=await nativeHomeRouteGraphicsFixture(),gpu=new WebGPURenderer({canvas:{width:1,height:1,style:{},addEventListener(){},removeEventListener(){},getContext(){return null;}}});gpu.hasFeature=()=>true;let part;
 try{part=await f.roster.prepareNativeHomeRouteProposal(f.support,{getPickTime:f.getPickTime});let tags=0;for(const {mesh,material} of part.request.options.materialAlternatives){const previous=mesh.material;try{mesh.material=material;const builder=gpu.backend.createNodeBuilder(mesh,gpu);builder.scene=f.scene;builder.camera=new PerspectiveCamera();builder.build();assert.match(builder.vertexShader,/textureLoad/);for(const group of builder.getBindings())for(const b of group.bindings??[])for(const u of b.uniforms??[]){const tag=u.nodeUniform?.node?.[Symbol.for('wild-guardians.remote-clock')];if(tag?.nativeHome){tags++;assert.deepEqual(tag.nativeHome,f.proposal.nativeHome);assert.equal(tag.nativeStart,undefined);}}const scene=new Scene(),shadow=new NodeMaterial();shadow.isShadowPassMaterial=true;shadow.colorNode=vec4(0,0,0,1);scene.overrideMaterial=shadow;let seen=false;Renderer.prototype.renderObject.call({_handleObjectFunction(object,selected){seen=true;assert.equal(selected.positionNode,material.positionNode);const saved=object.material;try{object.material=selected;const pass=gpu.backend.createNodeBuilder(object,gpu);pass.scene=scene;pass.camera=new PerspectiveCamera();pass.build();assert.match(pass.vertexShader,/textureLoad/);}finally{object.material=saved;}}},mesh,scene,{},mesh.geometry,material,null,null);assert(seen);}finally{mesh.material=previous;}}assert(tags>0);assert.equal(f.planner.nativeHomeRouteBinding(f.actor),null);assert.deepEqual(f.errors,[]);
 }finally{part?.cancel();f.close();}
});
test('ordinary on-demand picking follows the original Home body at its submitted moving poses',async()=>{
 const f=await nativeHomeRouteGraphicsFixture();let part;try{part=await f.roster.prepareNativeHomeRouteProposal(f.support,{getPickTime:f.getPickTime});part.activate();const data=f.commitHome();part.finalize(data);f.sync();f.flush();const camera=new PerspectiveCamera(45,1,.1,100),picker=createWebGpuPicker({scene:f.scene,camera,state:f.state,animals:{get:()=>null},workers:f.roster,cropBounds:()=>[]});for(const age of [.1,1.6,3]){f.setPickTime(f.proposal.startTime+age);const pose=f.planner.sampleNativeRoute(data.nativeHomeRouteBinding.reference.expectedRouteHandle,f.proposal.startTime+age),y=f.residency.surface(pose.x,pose.z);camera.position.set(pose.x,y+3,pose.z+6);camera.lookAt(pose.x,y+.8,pose.z);camera.updateMatrixWorld(true);let hit=null;for(const height of [.7,1,1.3,.4,1.5]){const point=new Vector3(pose.x,y+height,pose.z).project(camera),result=picker.pick({x:point.x,y:point.y});if(result.entityId===f.actor){hit=result;break;}}assert(hit,'Home age '+age+' had no body hit');}assert.deepEqual(f.errors,[]);
 }finally{part?.cancel();f.close();}
});

test('Home draws its source heading at age zero and uses the corridor heading once time advances',async()=>{
 const f=await nativeHomeRouteGraphicsFixture();let replacement;
 try{
  const {proposal}=f,table=prepareNativeHomeRouteGpuTable(f.support);
  const age=Math.fround((proposal.rows[16]-proposal.startTime)/2);
  assert.notEqual(Math.fround(proposal.rows[5]),Math.fround(f.held.reference.pose.yaw));
  assert.equal(sampleNativeRouteGpuTableRelative(table,0).yaw,Math.fround(f.held.reference.pose.yaw));
  assert.equal(sampleNativeRouteGpuTableRelative(table,age).yaw,Math.fround(proposal.rows[5]));
  const {nativeHomeRouteBinding,resources:{presentation:nativeRows}}=f.commitHome();
  const {worldBoundary}=nativeHomeRouteBinding.reference,{nativeRoute}=nativeRows;
  const presentation={...nativeRows,worldBoundary};
  assert.equal(f.planner.nativeHomeRouteExecution(f.actor).yaw,f.held.reference.pose.yaw);
  const support=f.terrain.prepareNativeRoute(presentation,{terrainManifest:f.manifest});
  replacement=createRecoveredWorkerRouteGpuMotion({actorId:f.actor,support,resources:{version:1,kind:18,phase:'committed',
   worldBoundary,nativeRoute,nativeHomeRouteBinding,presentation},resourceRegistry:f.registry});
  assert.equal(replacement.sample(proposal.startTime).yaw,Math.fround(f.held.reference.pose.yaw));
  assert.equal(replacement.sample(proposal.startTime+age).yaw,Math.fround(proposal.rows[5]));
 }finally{replacement?.dispose();f.close();}
});
