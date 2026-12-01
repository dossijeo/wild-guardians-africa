import assert from 'node:assert/strict';
import test from 'node:test';
import {nativeTaskRequestFixture} from './helpers/native-task-resource-requests.js';
import {createSpatialGateIntents} from '../src/world/wild-engine/spatial-gate-intents.js';
import {createThreadedSpatialWorld} from '../src/world/wild-engine/spatial-thread-runtime.js';
import {createPlant} from '../src/simulation/crops.js';
import {createNativeIntentProduction} from '../src/simulation/native-intent-production.js';
import {nativeIdleCycleGameFixture} from './helpers/native-idle-cycle-game.js';
import {nativeInitialIdleGameFixture} from './helpers/native-initial-idle-game.js';
import {nativeProductionAuthority,untilProduction} from './helpers/native-production-authority.js';
import {prepareWorkerCheckpoint} from '../src/persistence/prepare-worker-checkpoint.js';
import {serialize} from '../src/persistence/snapshots.js';
import {savedNativeAuthorityOptions} from '../src/simulation/native-authority-checkpoint.js';
import {WILD_ENGINE_WORLD_VERSION} from '../src/world/wild-engine/world-version.js';
import {copyNativeTaskStartAttestation} from '../src/world/native-task-start-attestation.js';
import {copyNativeRecoveryGroup,nativeWorkerRouteRecoveryProfile} from '../src/world/native-worker-route-recovery.js';
import {nativeSettledIdleSourceMatches} from '../src/world/native-idle-cycle-body-source.js';
import {nativeTaskSettlementProjectionMatches} from '../src/world/native-task-settlement.js';
import {captureNativeRoutePickFrame} from '../src/rendering/native-route-pick-frame.js';
import {floorFloat32} from '../src/rendering/float32-time.js';
import {fixture as drawFixture,flush} from './helpers/remote-webgpu-fixture.js';

function assertBodyClearance(origin,points,blocker,radius){
 let {x,z}=origin;
 for(let i=0;i<points.length;i+=2){
  const dx=points[i]-x,dz=points[i+1]-z;
  const t=Math.max(0,Math.min(1,((blocker.x-x)*dx+(blocker.z-z)*dz)/(dx*dx+dz*dz||1)));
  assert(Math.hypot(x+t*dx-blocker.x,z+t*dz-blocker.z)>radius+blocker.radius);
  x=points[i];z=points[i+1];
 }
}

test('Task14 production leaves a witnessed endpoint alone until the blocker changes',async()=>{
 const workers=[1,2].map(n=>({id:'worker-'+n,profile:'youngMale',status:'waiting-task',taskId:'task-'+n,
  nativeRouteAdmission:n===1?'pending-resources':undefined}));
 const state={workers,tasks:[],time:1,pauses:[]};
 const requests=new Map(workers.map((worker,i)=>[worker.id,{requestHandle:{slot:i},requestSequence:i+1}]));
 const attempts=[];
 let parked=false,sequence=1;
 const planner={
  pendingTaskRoute:actor=>requests.get(actor),
  nativeTaskStartEndpointWaiting:(actor,body)=>actor===workers[0].id&&body===1&&parked,
  async startNativeTaskRouteAfterGpuQuiescence({actorId,request}){
   attempts.push({actorId,request,sequence});
   if(actorId===workers[0].id&&sequence===1){parked=true;return {status:'blocked'};}
   return {status:'committed'};
  }
 };
 const production=createNativeIntentProduction({state,planner,bodyId:actor=>Number(actor.slice(7)),
  getPublication:()=>({status:()=>({coherent:true})}),getResources:()=>({status:()=>({phase:'running'})}),
  publicationSequence:()=>sequence,terrainManifest:()=>({})});
 try{
  assert.equal((await production.wake()).status,'blocked');
  sequence=2;
  assert.equal(await production.wake(),null);
  workers[1].nativeRouteAdmission='pending-resources';
  sequence=3;
  assert.equal((await production.wake()).status,'committed');
  workers[1].nativeRouteAdmission=undefined;
  sequence=4;
  assert.equal(await production.wake(),null);
  parked=false;
  sequence=5;
  assert.equal((await production.wake()).status,'committed');
  assert.deepEqual(attempts.map(({actorId,sequence})=>[actorId,sequence]),[['worker-1',1],['worker-2',3],['worker-1',5]]);
  assert.equal(attempts[2].request,attempts[0].request);
 }finally{production.dispose();}
});

for(const threaded of [false,true])test(`Task14 bypasses a parked worker before the same gate (${threaded?'pthread':'standalone'})`,async()=>{
 let runtime,f;
 try{
  if(threaded){
   const {default:factory}=await import('../public/wild-engine/spatial-threaded.mjs');
   runtime=await createThreadedSpatialWorld(factory);
  }
  f=nativeTaskRequestFixture({core:runtime?.core,bindBodies:true,independentHome:false,configureState(state){
   state.structures=state.structures.filter(s=>!s.gate);
  }});
  f.claim();
  const {w,planner,state}=f,worker=state.workers[0];
  const plateau=f.point(0,0);
  f.session.core.setSettlement(plateau.x,plateau.z,24,24);
  const gate={id:'structure-990001',gate:true,status:'intact',material:'zarzas',...f.point(3,0),z:.05,gateOpen:0,yaw:Math.PI/2};
  const service=createSpatialGateIntents(f.session,state);
  assert(service.register(gate));
  assert.equal(service.installMechanism(gate.id,gate.material).status,'installed');

  const request=planner.pendingTaskRoute(worker.id);
  const policy={bodyId:1,radius:.28,urgent:false,walkPhase:12.25,carryPhase:6.5};
  const direct=planner.prepareNativeTaskStartProposal(request,policy);
  assert.equal(direct.status,'proposed');
  assert.deepEqual(direct.proposal.gates.map(g=>g.gateId),[990001]);
  assert(planner.cancelNativeTaskStartProposal(direct.proposal.ticket));
  const destination=request.points.slice(-2);
  assert.equal(planner.nativeTaskStartEndpointWaiting(worker.id,1),false);
  const x=(request.origin.x+destination[0])/2,z=(request.origin.z+destination[1])/2;
  assert.equal(w.spatial_body_upsert(4,x,z,.28,0,1),1);
  const body=f.body(1),blocker=f.body(4);
  const bypass=planner.prepareNativeTaskStartProposal(request,policy);
  assert.equal(bypass.status,'proposed');
  assert.notDeepEqual(bypass.proposal.points,direct.proposal.points);
  assert.deepEqual(bypass.proposal.points.slice(-2),destination);
  assert.deepEqual(bypass.proposal.gates.map(g=>g.gateId),[990001]);
  assert.equal(bypass.proposal.taskId,request.taskId);
  assert.equal(bypass.proposal.targetId,request.targetId);
  assertBodyClearance(request.origin,bypass.proposal.points,blocker,policy.radius);
  assert.deepEqual(f.body(1),body);
  assert.deepEqual(f.body(4),blocker);
  assert.equal(service.read(gate.id).opening,0);
  assert.equal(planner.nativeTaskStartBinding(worker.id),null);
  assert.equal(planner.nativeTaskStartEndpointWaiting(worker.id,1),false);

  f.advance(state.elapsed+.05);
  const refreshed=planner.revalidateNativeTaskStartProposal(bypass.proposal.ticket);
  assert.equal(refreshed.status,'revalidated');
  assert.deepEqual(refreshed.proposal.points,bypass.proposal.points);
  assert.equal(refreshed.timeTranslation.sameFloat32Motion,true);
  // A body that moves to the exact crop before GO invalidates both proposals.
  assert.equal(w.spatial_body_upsert(4,...destination,.28,0,1),1);
  assert.equal(planner.revalidateNativeTaskStartProposal(refreshed.proposal.ticket).status,'conflict');
  assert.equal(w.nav_intent_barrier_proposal_ticket(),0);
  assert.equal(planner.nativeTaskStartBinding(worker.id),null);
  assert.deepEqual(f.body(1),body);
  assert.equal(service.read(gate.id).opening,0);
  assert.deepEqual(planner.pendingTaskRoute(worker.id),request);
  assert.equal(planner.nativeTaskStartEndpointWaiting(worker.id,1),true);
  assert.equal(planner.nativeTaskStartEndpointWaiting(worker.id,4),false);
  assert.equal(planner.nativeTaskStartEndpointWaiting('worker-999999',1),false);
  f.advance(state.elapsed+.05);
  assert.equal(planner.nativeTaskStartEndpointWaiting(worker.id,1),true);

  assert.equal(w.spatial_body_upsert(4,x,z,.28,0,1),1);
  assert.equal(planner.nativeTaskStartEndpointWaiting(worker.id,1),false);
  const retry=planner.prepareNativeTaskStartProposal(request,policy);
  assert.equal(retry.status,'proposed');
  const tuple=new Float64Array(w.memory.buffer,w.nav_intent_barrier_proposal_ticket_ptr(),6).slice();
  assert.equal(w.nav_task_start_proposal_commit_bound(...tuple.slice(0,5),retry.proposal.ticket.ticket),1);
  assert.equal(planner.beginNativeRouteExecution().status,'started');
  assert.equal(planner.commitNativeCausalClock().status,'committed');
  const acquired=planner.nativeTaskStartBinding(worker.id);
  assert.equal(planner.nativeTaskStartEndpointWaiting(worker.id,1),false);
  assert.equal(acquired.reference.bodyId,1);
  assert.equal(acquired.reference.requestSequence,request.requestSequence);
  assert.deepEqual(acquired.gateIds,[990001]);
  state.elapsed=retry.proposal.endTime+.05;
  assert.equal(planner.advanceNativeRouteExecution(state.elapsed).status,'advanced');
  assert.equal(planner.commitNativeCausalClock().status,'committed');
  assert.deepEqual([f.body(1).x,f.body(1).z],Array.from(destination));
  assert.deepEqual(f.body(4),blocker);
  assert.equal(service.read(gate.id).opening,1);
 }finally{f?.close();await runtime?.dispose();}
});

function gatedHarvestWithParkedPeer({parkedZ=5.1,watch=false}={}){
 const idle=nativeIdleCycleGameFixture({peer:false,remaining:5});
 const state=structuredClone(idle.state);
 idle.close();
 const [worker]=state.workers,center=state.structures.find(s=>s.id===worker.centerId);
 state.nextId=1000001;
 Object.assign(worker,{x:-14,z:3.2});
 Object.assign(center,{x:-14,z:-1.6});
 Object.assign(state.plants.find(s=>s.id==='plant-900098'),{x:worker.x,z:worker.z});
 const gate={id:'structure-1000000',created:29207,kind:'wall',material:'zarzas',gate:true,
  x:-14,z:8.2,yaw:0,hp:60,maxHp:60,status:'intact',villageId:worker.villageId,cost:10,collapseRemaining:0};
 state.structures.push(gate);
 const peerCenter={...center,id:'structure-'+state.nextId++,x:-30,z:4};
 state.structures.push(peerCenter);
 const person={...state.people.find(p=>p.id===worker.personId),id:'person-991001'};
 state.people.push(person);
 const peer={...structuredClone(worker),id:'worker-900012',personId:person.id,centerId:peerCenter.id,z:parkedZ};
 const anchor=createPlant('plant-'+state.nextId++,'mijo',peer.x,peer.z,peer.centerId);
 anchor.water[0].status='manual';
 peer.idleState.anchorId='farm-'+anchor.id;
 if(watch)Object.assign(peer.idleState,{mode:'watch',elapsed:0,remaining:1.6,rng:0x12345678,approachRetry:0});
 state.workers.push(peer);
 const crop=createPlant('plant-'+state.nextId++,'mijo',-14,11.8,center.id);
 crop.growth=999999;
 for(const slot of crop.water)slot.status='manual';
 state.plants.push(anchor,crop);

 const chunkKeys=[...Array.from({length:9},(_,i)=>`${i%3-1},${Math.floor(i/3)-1}`),'2,-1','2,0','2,1'];
 return {state,worker,peer,gate,crop,chunkKeys};
}

test('a proved leaf obstruction can leave a closed gate without acquiring its motor',()=>{
 const f=nativeInitialIdleGameFixture({peer:true,admitPeer:false,mode:'watch',configureState(state,{point}){
  const [idle,waiting]=state.workers,center=state.structures.find(s=>s.id===idle.centerId);
  idle.centerId='structure-1000002';
  state.structures.push({...center,id:idle.centerId,x:-32,z:-22});
  Object.assign(idle,point(3.9,0),{z:.05});
  Object.assign(waiting,point(-6,0));
  Object.assign(state.plants[0],point(6,0));
  const anchor=createPlant('plant-900098','mijo',idle.x,idle.z,idle.centerId);
  anchor.water[0].status='manual';
  state.plants.push(anchor);
  idle.idleState={anchorId:'farm-'+anchor.id,mode:'watch',elapsed:0,remaining:1.6,rng:0x12345678,approachRetry:0};
 }});
 try{
  const {w,state,planner,point}=f,[idle,waiting]=state.workers;
  assert(planner.cancelNativeTaskStartProposal(f.peerProposal.ticket));
  const plateau=point(0,0);
  f.session.core.setSettlement(plateau.x,plateau.z,24,24);
  const gate={id:'structure-990001',gate:true,status:'intact',material:'zarzas',...point(3,0),z:.05,gateOpen:0,yaw:Math.PI/2};
  const service=createSpatialGateIntents(f.session,state);
  assert(service.register(gate));
  assert.equal(service.installMechanism(gate.id,gate.material).status,'installed');
  const commit=({status,proposal},apply,startsMotion=false)=>{
   assert.equal(status,'proposed');
   const tuple=Array.from(new Float64Array(w.memory.buffer,w.nav_intent_barrier_proposal_ticket_ptr(),6));
   assert.equal(apply(...tuple.slice(0,5),proposal.ticket.ticket),1);
   if(startsMotion)assert.equal(planner.beginNativeRouteExecution().status,'started');
   assert.equal(planner.commitNativeCausalClock().status,'committed');
   return proposal;
  };
  commit(planner.prepareNativeInitialIdleBodyProposal(planner.nativeInitialIdleRequestReference(f.actor)),w.nav_initial_idle_body_proposal_commit_bound);
  planner.projectNativeInitialIdleBody(state,idle);
  commit(planner.prepareNativeIdleCycleProposal(f.actor),w.nav_idle_cycle_proposal_commit_bound);
  planner.projectNativeIdleCycle(state,idle);

  const request=planner.pendingTaskRoute(waiting.id),policy={bodyId:3,radius:.28,urgent:false,
   runRemaining:waiting.runRemaining,runPhase:waiting.runPhase,walkPhase:waiting.walkPhase,carryPhase:waiting.carryPhase};
  const attempt=()=>planner.prepareNativeTaskStartProposal(request,policy);
  assert.equal(attempt().status,'unsupported');
  const sweep=new Float64Array(w.memory.buffer,w.nav_gate_sweep_result_ptr(),6);
  assert.deepEqual([sweep[0],sweep[1],sweep[4]],[990001,1,1]);
  assert.equal(w.nav_intent_barrier_proposal_ticket(),0);
  const closed=service.read(gate.id);
  assert.equal(closed.opening,0);

  f.advance(1.65);
  planner.projectNativeIdleCycle(state,idle);
  assert.equal(planner.nativeIdleCycleNextRequest(f.actor).idleState.mode,'walk');
  const egress=commit(planner.prepareNativeIdleStrollProposal(f.actor),w.nav_idle_stroll_proposal_commit_bound,true);
  assert.deepEqual(egress.gates,[]);
  assert(egress.points.every((v,i)=>i%2!==0||v>gate.x+.28));
  f.advance(egress.endTime-state.elapsed+.05);
  const after=service.read(gate.id);
  assert.deepEqual([after.opening,after.from,after.target,after.at],[closed.opening,closed.from,closed.target,closed.at]);
  const start=attempt();
  assert.equal(start.status,'proposed');
  assert.deepEqual(start.proposal.gates.map(g=>g.gateId),[990001]);
  assert.equal(start.proposal.taskId,request.taskId);
  assert.equal(service.read(gate.id).opening,0);
  assert(planner.cancelNativeTaskStartProposal(start.proposal.ticket));
 }finally{f.close();}
});

test('ordinary Harvest bypasses a parked worker and uses the same gate for Task14 and Carry16',async()=>{
 const {state,worker,peer,crop,chunkKeys}=gatedHarvestWithParkedPeer();
 const commits=new Map(),shownGates=new Set();
 const f=await nativeProductionAuthority(state,{chunkKeys,nativeWorkerLifecycle:true,
  onCommit(record,receipt){commits.set(record.kind,{receipt,record});}});
 try{
  await untilProduction(f,()=>f.records.filter(r=>r.kind==='initial-idle-body'&&r.committed).length===2);
  assert.equal(f.command({kind:'harvest',id:'task14-detour-regression',targetId:crop.id}).value,true);
  let final,delivery,arrived=false;
  for(let i=0;i<350&&!delivery;i++){
   final=f.advance(.05);
   await f.present();
   assert.deepEqual(f.faults,[]);
   if(!arrived){
    const [active,blocker]=final.workers;
    assert.deepEqual([blocker.x,blocker.z,blocker.heading,blocker.walkPhase],[peer.x,peer.z,peer.heading,peer.walkPhase],
     'Harvest must approach while the other worker stays parked');
    arrived=active.nativeRouteAdmission==='native-action';
   }
   const frame=f.host.inspect().nativeRouteFrame;
   if(frame?.bindings.some(binding=>binding.nativeGate?.gateId===1000000)){
    const ticket=frame.worldBoundary?.ticket;
    for(const kind of ['task-start','task-consequence']){
     if(ticket===commits.get(kind)?.receipt.worldBoundary.ticket)shownGates.add(kind);
    }
   }
   delivery=final.events.find(event=>event.type==='CrateDelivered');
  }
  assert(arrived&&delivery);
  const {receipt:start,record}=commits.get('task-start');
  const action=commits.get('task-action').receipt.nativeTaskActionBinding.reference.request;
  const carry=commits.get('task-consequence').receipt.nativeTaskConsequenceBinding;
  const settlement=commits.get('task-settlement').receipt.nativeTaskSettlementBinding.reference;
  assertBodyClearance(record.resources.origin,record.resources.points,{x:peer.x,z:peer.z,radius:.28},.28);
  assert.deepEqual(start.nativeTaskStartBinding.gateIds,carry.gateIds);
  assert.deepEqual(carry.gateIds,[1000000]);
  assert.deepEqual([...shownGates],['task-start','task-consequence']);
  assert.deepEqual([start.nativeTaskStartBinding.reference.bodyId,action.bodyId,carry.reference.bodyId,settlement.bodyId],[1,1,1,1]);
  assert.equal(action.targetId,Number(crop.id.slice(6)));
  assert.equal(delivery.workerId,worker.id);
  assert.equal(final.events.filter(event=>event.type==='CropPicked'&&event.targetId===crop.id).length,1);
  assert.equal(final.events.filter(event=>event.type==='CrateDelivered').length,1);
  assert(Object.hasOwn(final.ledger.entries,'deliver:'+delivery.targetId));
  assert.deepEqual(f.host.inspect().errors,[]);
 }finally{await f.close();}
});

test('gated Harvest recovers paid Settlement17 and its Idle21 peer before the next cycle',async t=>{
 const {state,worker,peer,gate,crop,chunkKeys}=gatedHarvestWithParkedPeer({parkedZ:9.1,watch:true});
 let settlement,held,next;
 const f=await nativeProductionAuthority(state,{chunkKeys,nativeWorkerLifecycle:true,drawFarmGate:true,
  onReady(record,{signal}){
   if(held||!settlement||record.kind!=='idle-cycle'||record.resources.nativeIdleCycle.actorId!==settlement.reference.actorId)return;
   held=record;
   return new Promise((_,reject)=>signal.addEventListener('abort',()=>reject(new DOMException('Draw lost','AbortError')),{once:true}));
  },onCommit(record,value){
   if(record.kind==='task-settlement')settlement=value.nativeTaskSettlementBinding;
   if(held&&value.nativeIdleCycleBinding?.reference.actorId===settlement.reference.actorId)
    next=value.nativeIdleCycleBinding;
  }});
 const ports=new MessageChannel();
 let replacement,attached=false;
 try{
  await untilProduction(f,()=>f.records.filter(r=>r.kind==='initial-idle-body'&&r.committed).length===2);
  assert(f.command({kind:'harvest',id:'egress-paid-settlement-recovery',targetId:crop.id}).value);
  f.command({kind:'setNavigationView',view:{bounds:[-36,-24,36,42],eye:{x:-14,z:36},target:{x:-14,z:13}}});
  for(let i=0;i<500&&!held;i++){
   f.advance(.05);await f.present();assert.deepEqual(f.faults,[]);
  }
  assert(settlement&&held&&!held.committed);
  const cut=f.snapshot(),at=cut.elapsed,crateId='crate-'+settlement.reference.crateId;
  const paid=cut.events.filter(event=>event.type==='CrateDelivered');
  assert.deepEqual(paid.map(event=>[event.workerId,event.targetId]),[[worker.id,crateId]]);
  assert.deepEqual(settlement.reference.sourceCarry.gateIds,[+gate.id.slice(10)]);
  assert.equal(cut.structures.find(row=>row.id===gate.id).gateOpen,1);
  assert(cut.ledger.entries[`deliver:${crateId}`]);

  f.gpu.device.destroy();f.retireResourceEndpoint();
  await untilProduction(f,()=>f.authority.nativeIntentControlStatus().current?.drained,{publish:false});
  const hold=await f.authority.quiesceNativeIntentProduction({forLostDraw:true,lossHoldId:40});
  const retired=await f.authority.flushNativeResourcePreparation({allowRetired:true,forLostDraw:true,lossHoldId:40});
  assert(retired.terminal&&retired.callbacksSettled);
  assert.equal(f.authority.nativeIntentProductionStatus().last.status,'cancelled');
  const route=await f.authority.terminalWorkerRoute();
  assert.deepEqual(route.members,[{kind:17,actorId:+worker.id.slice(7)},{kind:21,actorId:+peer.id.slice(7)}]);
  assert.deepEqual(route.idleCyclePhases.map(row=>row.actorId),[+peer.id.slice(7)]);
  replacement=await drawFixture({capabilities:{nativeTaskSettlementVersion:1,nativeIdleCycleVersion:1,nativeIdleCycleIdlePhaseVersion:1}},
   {intentControl:{port:ports.port2,session:'production-control',recoveryHold:40}});
  const {recoveredWorkerRoute:source}=await f.authority.attachHeldWorkerRoute(ports.port1,'production-control',40,hold,route);
  const [delivered,cycle]=source.members,{reference:ref}=settlement;
  assert.deepEqual(delivered.execution.binding,settlement);
  assert.equal(delivered.execution.executedThrough,at);
  assert.notEqual(cycle.execution.bodyId,ref.bodyId);
  assert(nativeTaskSettlementProjectionMatches(delivered.execution,cut.workers[0],cut.crates.find(row=>row.id===crateId),
   cut.structures.find(row=>row.id===worker.centerId),at));
  assert.deepEqual(cycle.execution.idleState,cut.workers[1].idleState);
  const proofs=source.members.map(({execution,resources})=>({kind:resources.kind,proof:execution.binding}));
  assert.throws(()=>copyNativeRecoveryGroup({version:2,members:proofs.slice(0,1)},source.worldBoundary),/Invalid mixed recovery membership/);

  const {client,host,gpu}=replacement;
  const groups=source.members.map(({execution,resources})=>{
   const current=execution.binding.reference,epoch=current.worldBoundary.effectiveTime;
   const buffer=client.device.createBuffer({size:16,usage:72}),field=nativeWorkerRouteRecoveryProfile(resources.kind).clockField;
   client.registerClockBinding(buffer,{byteOffset:0,semantic:'relative',epoch,[field]:current});
   if(resources.kind===21)client.registerClockBinding(buffer,{byteOffset:4,semantic:'idle-offset',epoch,period:3.8,[field]:current});
   return client.device.createBindGroup({entries:[{binding:0,resource:{buffer}}]});
  });
  const frame=bindings=>replacement.frame(0,{nativeWorldBoundary:source.worldBoundary,
   clock:{...f.clock,elapsed:at,safeUntil:at,paused:true,segments:[]}},bindings);
  for(const group of groups)await assert.rejects(frame([group]),/Replacement requires its bound worker clock/);
  assert.equal(gpu.canvasSubmissions.length,0);
  const first=frame(groups);
  first.catch(()=>{});
  await flush();await host.idle();
  await assert.rejects(f.authority.checkHeldDraw(40,hold,route),/Missing submitted worker route/);
  host.present();await first;
  const witness=await f.authority.checkHeldDraw(40,hold,route),age=floorFloat32(at-ref.worldBoundary.effectiveTime);
  assert.equal(witness.members[0].relativeTime,age);
  assert.equal(captureNativeRoutePickFrame(host.inspect()).getSettlementElapsed(ref),age);
  await f.attachRecoveredResources(replacement);attached=true;
  assert(f.authority.resumeNativeIntentProduction(hold));
  await untilProduction(f,()=>next);
  assert(nativeSettledIdleSourceMatches(next.reference.sourceBody,settlement));
  assert(next.reference.worldBoundary.ticket>held.resources.worldBoundary.ticket);
  assert.equal(held.committed,false);
  f.advance(.05);await f.present();
  const after=f.snapshot();
  assert(after.elapsed>at);
  assert.equal(after.workers[0].nativeRouteAdmission,'native-idle');
  assert.deepEqual(after.ledger,cut.ledger);
  assert.deepEqual(after.crates,cut.crates);
  assert.deepEqual(after.events.filter(event=>event.type==='CrateDelivered'),paid);
  assert.deepEqual(f.faults,[]);
  t.diagnostic(JSON.stringify({at,actors:route.members,settlement:ref.worldBoundary.ticket,
   abandoned:held.resources.worldBoundary.ticket,successor:next.reference.worldBoundary.ticket,crateId}));
 }finally{
  if(replacement&&!attached){replacement.client.dispose();await replacement.host.dispose();}
  ports.port1.close();ports.port2.close();await f.close();
 }
});

for(const [successor,marker] of [
 ['idle-cycle','pending-idle-resources'],['idle-stroll','pending-stroll-resources'],['home-route','pending-home-resources']
]) test(`a public checkpoint after paid Settlement17 restores ${successor} in a fresh epoch`,async t=>{
 const {state,worker,peer,gate,crop,chunkKeys}=gatedHarvestWithParkedPeer({parkedZ:9.1,watch:true});
 state.wildEngineWorldVersion=WILD_ENGINE_WORLD_VERSION;
 if(successor==='idle-stroll')state.plants.find(row=>row.id==='plant-900098').z=5.2;
 if(successor==='home-route'){
  state.time=235;
  for(const [actor,profile] of [[worker,'youngMale'],[peer,'youngFemale']]){
   actor.profile=profile;
   state.people.find(person=>person.id===actor.personId).profile=profile;
  }
 }
 const actorId=Number(worker.id.slice(7)),peerId=Number(peer.id.slice(7));
 const pose=w=>[w.x,w.z,w.heading,w.runPhase,w.walkPhase,w.carryPhase,w.runRemaining];
 const opening=view=>view.structures.find(row=>row.id===gate.id).gateOpen;
 let settlement,held,cut,disk;
 const original=await nativeProductionAuthority(state,{chunkKeys,nativeWorkerLifecycle:true,drawFarmGate:true,
  onCommit(record,receipt){if(record.kind==='task-settlement')settlement=receipt.nativeTaskSettlementBinding;},
  onReady(record,{signal}){
   if(!settlement||held||record.kind!==successor||(record.resources.nativeIdleCycle?.actorId??record.resources.actorId)!==actorId)return;
   held=record;
   return new Promise((_,reject)=>signal.addEventListener('abort',()=>reject(signal.reason),{once:true}));
  }});
 try{
  await untilProduction(original,()=>original.records.filter(r=>r.kind==='initial-idle-body'&&r.committed).length===2);
  assert(original.command({kind:'harvest',id:'egress-harvest-disk-settlement',targetId:crop.id}).value);
  original.command({kind:'setNavigationView',view:{bounds:[-36,-24,36,42],eye:{x:-14,z:36},target:{x:-14,z:13}}});
  for(let i=0;i<500&&!held;i++){
   original.advance(.05);await original.present();assert.deepEqual(original.faults,[]);
  }
  assert(settlement&&held&&!held.committed);
  if(successor==='idle-cycle')original.command({kind:'pause',reason:'menu'});
  const packet=original.command({kind:'snapshot',nativeAuthorityCheckpoint:true});
  const result=prepareWorkerCheckpoint(packet,{slotId:state.slotId,policy:{nativeAuthority:true},savedAt:0});
  assert(result.saved);
  disk=result.state;
  assert.equal(disk.workerNativeAuthorityCheckpoint.workerLifecycle,1);
  cut=JSON.parse(packet.liveSnapshot);
  assert(cut.workers[0].nativeRouteAdmission===undefined);
  assert.equal(opening(cut),1);
  assert.equal(disk.workers[0].nativeRouteAdmission,marker);
  assert.deepEqual(disk.workers.map(pose),cut.workers.map(pose));
  assert.deepEqual(disk.workers[1],cut.workers[1]);
  assert.deepEqual(disk.ledger,cut.ledger);
  assert.deepEqual(disk.crates,cut.crates);
  if(successor==='idle-cycle')assert.deepEqual(disk.workers[0].idleState,held.resources.nativeIdleCycle.sourceBody.idleState);
  if(successor==='idle-stroll'){
   const idle=disk.workers[0].idleState,ref=held.resources.nativeIdleStroll;
   assert.deepEqual([idle.destination.x,idle.destination.z,idle.rng,idle.approachRetry,idle.remaining],
    [ref.destination.x,ref.destination.z,ref.walkRng,ref.approachRetry,ref.sourceSettlement.idleState.remaining]);
  }
 }finally{await original.close();}

 const coldBindings=new Map(),restoredKind=successor==='idle-cycle'?'initial-idle-body':successor;
 const cold=await nativeProductionAuthority(disk,{...savedNativeAuthorityOptions(serialize(disk)),
  onCommit(record,receipt){
   const binding=receipt.nativeInitialIdleBodyBinding??receipt.nativeIdleStrollBinding??receipt.nativeHomeRouteBinding;
   if(binding&&record.kind===(binding.reference.actorId===actorId?restoredKind:'initial-idle-body'))
    coldBindings.set(binding.reference.actorId,{binding,record});
  }});
 try{
  assert.equal(cold.snapshot().elapsed,disk.elapsed);
  if(successor==='idle-cycle')cold.command({kind:'resume',reason:'menu'});
  await untilProduction(cold,()=>coldBindings.has(actorId)&&coldBindings.has(peerId));
  for(const [index,id] of [actorId,peerId].entries()){
   const {binding,record}=coldBindings.get(id),ref=binding.reference,origin=ref.pose??ref.sourceRequest.pose;
   assert.notEqual(ref.worldBoundary.authorityEpoch,settlement.reference.worldBoundary.authorityEpoch);
   assert.equal(ref.worldBoundary.effectiveTime,disk.elapsed);
   assert.deepEqual(pose({...origin,heading:origin.yaw}),pose(cut.workers[index]));
   assert.equal(ref.sourceSettlement,undefined);
   await cold.present();await record.packet.presented;
  }
  assert.equal(opening(cold.snapshot()),1);
  const topology=cold.command({kind:'snapshot',nativeAuthorityCheckpoint:true}).nativeAuthorityCheckpoint;
  assert.deepEqual(topology.spatialState,disk.workerNativeAuthorityCheckpoint.spatialState);
  assert.deepEqual(topology.wallOwners,disk.workerNativeAuthorityCheckpoint.wallOwners);
  cold.advance(.05);await cold.present();
  const after=cold.snapshot(),paid=cut.events.filter(row=>row.type==='CrateDelivered');
  assert(after.elapsed>disk.elapsed);
  assert.equal(paid.length,1);
  assert.deepEqual(after.events.filter(row=>row.type==='CrateDelivered'),paid);
  assert.deepEqual(after.ledger,cut.ledger);
  assert.deepEqual(after.crates,cut.crates);
  assert.equal(opening(after),1);
  assert(!cold.records.some(row=>['task-consequence','task-settlement'].includes(row.kind)));
  assert.deepEqual(cold.faults,[]);
  t.diagnostic(JSON.stringify({at:disk.elapsed,crate:paid[0].targetId,successor,body:coldBindings.get(actorId).binding.reference.bodyId}));
 }finally{await cold.close();}
});

test('a late native Harvest changes night speed during its gated Carry and settles once',async t=>{
 const {state,worker,crop,gate,chunkKeys}=gatedHarvestWithParkedPeer({parkedZ:9.1,watch:true});
 state.time=285;
 for(const actor of state.workers){
  actor.profile='youngFemale';
  state.people.find(person=>person.id===actor.personId).profile=actor.profile;
 }
 const commits=new Map();
 let releaseHome;
 const holdHome=new Promise(resolve=>releaseHome=resolve);
 const f=await nativeProductionAuthority(state,{chunkKeys,nativeWorkerLifecycle:true,drawFarmGate:true,
  // Keep the worker's gate replay visible while the neighbour prepares Home.
  onReady(record){if(record.kind==='home-route')return holdHome;},
  onCommit(record,receipt){commits.set(record.kind,receipt);}});
 const aperture=view=>view.structures.find(row=>row.id===gate.id).gateOpen;
 async function step(nightFastForward,seconds=.05){
  const packet=await f.command({kind:'advance',seconds,steps:1,nightFastForward,captureClockSegments:true});
  await f.present();
  assert.deepEqual(f.faults,[]);
  return {view:JSON.parse(packet.snapshot),segments:packet.clockSegments.segments,...f.host.inspect()};
 }
 function carryAndMotor(sample){
  const bindings=sample.nativeRouteFrame?.bindings;
  const carry=bindings?.find(row=>row.nativeConsequence&&row.semantic==='relative');
  const motor=bindings?.find(row=>row.nativeGate?.gateId===1000000&&row.semantic==='relative');
  assert(carry&&motor,'The presentation must contain both Carry16 and its gate motor');
  assert.equal(carry.elapsed,motor.elapsed);
  assert(carry.elapsed<=sample.nativeCausalClock.committedThrough);
  return {carry,motor};
 }
 try{
  await untilProduction(f,()=>f.records.filter(r=>r.kind==='initial-idle-body'&&r.committed).length===2);
  assert(f.command({kind:'harvest',id:'egress-harvest-at-dusk',targetId:crop.id}).value);
  f.command({kind:'setNavigationView',view:{bounds:[-36,-24,36,42],eye:{x:-14,z:36},target:{x:-14,z:13}}});
  let base;
  for(let i=0;i<470;i++){
   base=await step(false);
   if(base.view.time>=300)break;
  }
  assert(base.view.time>=300&&!base.view.raid);
  assert.equal(base.view.workers[0].nativeRouteAdmission,'native-delivery');
  assert.equal(base.view.workers[1].nativeRouteAdmission,'pending-home-resources');
  const first=carryAndMotor(base),crate=base.view.crates.find(row=>row.id===base.view.workers[0].crateId);
  assert.equal(crate.sourcePlantId,crop.id);
  assert.equal(base.nativeCausalClock.rate,1);
  assert.deepEqual(base.view.ledger,state.ledger);
  let previous=base;
  const ages=[first.carry.relativeTime];
  for(const [rate,seconds] of [[5,.08],[1,.08]]){
   const next=await step(rate===5,seconds),sample=carryAndMotor(next);
   assert.equal(next.nativeCausalClock.rate,rate);
   assert.equal(next.nativeCausalClock.anchorLogicalTime,previous.view.elapsed);
   assert.deepEqual([...new Set(next.segments.map(part=>part.rate))],[rate]);
   assert(Math.abs(next.view.elapsed-previous.view.elapsed-rate*seconds)<1e-9);
   assert(Math.abs(sample.carry.relativeTime-ages.at(-1)-rate*seconds)<1e-5);
   assert.deepEqual(sample.carry.nativeConsequence,first.carry.nativeConsequence);
   assert.deepEqual(sample.motor.nativeGate,first.motor.nativeGate);
   assert.equal(next.view.workers[0].crateId,crate.id);
   assert.deepEqual(next.view.ledger,state.ledger);
   ages.push(sample.carry.relativeTime);
   previous=next;
  }
  releaseHome();
  let delivery;
  for(let i=0;i<160&&!delivery;i++){
   previous=await step(true);
   delivery=previous.view.events.find(row=>row.type==='CrateDelivered');
  }
  assert.equal(delivery?.targetId,crate.id);
  assert.equal(delivery.workerId,worker.id);
  assert.equal(previous.view.events.filter(row=>row.type==='CrateDelivered').length,1);
  assert.equal(previous.view.events.filter(row=>row.type==='CropPicked'&&row.targetId===crop.id).length,1);
  assert.deepEqual(previous.view.ledger.entries,{...state.ledger.entries,['deliver:'+crate.id]:crate.value});
  const carry=commits.get('task-consequence').nativeTaskConsequenceBinding;
  const settlement=commits.get('task-settlement').nativeTaskSettlementBinding.reference;
  assert.equal(carry.reference.bodyId,settlement.bodyId);
  assert.equal(f.records.filter(row=>row.kind==='task-consequence'&&row.committed).length,1);
  assert.deepEqual(previous.errors,[]);
  t.diagnostic(JSON.stringify({dusk:base.view.elapsed,opening:aperture(base.view),ages,crate:crate.id,body:settlement.bodyId,deliveredAt:delivery.simulationTime}));
 }finally{releaseHome();await f.close();}
});

test('ordinary Harvest waits for Idle22 to clear the occupied gate exit at its first WATCH',async t=>{
 const {state,worker,peer,gate,crop,chunkKeys}=gatedHarvestWithParkedPeer({parkedZ:9.1,watch:true});
 const gateId=Number(gate.id.slice(10)),peerId=Number(peer.id.slice(7));
 const pose=w=>[w.x,w.z,w.heading,w.walkPhase,w.runPhase,w.carryPhase,w.runRemaining];
 const commits=new Map(),shownGates=new Set();
 let ready,holdAt,watchEnd,waiting,released=false,delivery,final;
 const f=await nativeProductionAuthority(state,{chunkKeys,nativeWorkerLifecycle:true,drawFarmGate:true,onCommit(record,receipt){
  if(record.kind==='idle-cycle'&&receipt.nativeIdleCycleBinding.reference.actorId===peerId)
   watchEnd??=receipt.nativeIdleCycleBinding.reference.worldBoundary.effectiveTime+1.6;
  if(record.kind==='idle-stroll'&&receipt.nativeIdleStrollBinding.reference.actorId!==peerId)return;
  commits.set(record.kind,{record,receipt});
 }});
 const receive=f.resourcePort.onmessage;
 f.resourcePort.onmessage=event=>{
  if(!ready&&event.data.kind==='nativeGateResourcesResult'&&event.data.result?.preparedIdleStrollTemplate?.actorId===peerId){
   ready=event;
   return;
  }
  receive(event);
 };
 try{
  await untilProduction(f,()=>f.records.filter(r=>r.kind==='initial-idle-body'&&r.committed).length===2);
  assert(f.command({kind:'harvest',id:'egress-harvest',targetId:crop.id}).value);
  for(let i=0;i<350&&!delivery;i++){
   final=f.advance(.05);await f.present();
   assert.deepEqual(f.faults,[]);
   const [harvester,parked]=final.workers,last=f.authority.nativeIntentProductionStatus().last;
   if(last?.kind==='task-start'&&last.status==='blocked')
    waiting??={actor:pose(harvester),peer:pose(parked),taskId:harvester.taskId};
   if(watchEnd!==undefined&&!ready)
    assert(final.elapsed<watchEnd+.65,'The gate exit must clear at the first WATCH boundary');
   if(ready&&!released){
    holdAt??=final.elapsed;
    assert.deepEqual(pose(parked),waiting.peer);
    assert.deepEqual(pose(harvester),waiting.actor);
    assert.equal(harvester.taskId,waiting.taskId);
    assert.equal(final.structures.find(s=>s.id===gate.id).gateOpen,1);
    assert.equal(final.plants.find(s=>s.id===crop.id).alive,true);
    assert.deepEqual(final.ledger,state.ledger);
    assert(!commits.has('task-start'));
    if(final.elapsed-holdAt>=.3){released=true;receive(ready);}
   }
   const frame=f.host.inspect().nativeRouteFrame;
   if(frame?.bindings.some(binding=>binding.nativeGate?.gateId===gateId)){
    for(const kind of ['task-start','task-consequence'])
     if(frame.worldBoundary?.ticket===commits.get(kind)?.receipt.worldBoundary.ticket)shownGates.add(kind);
   }
   delivery=final.events.find(event=>event.type==='CrateDelivered');
  }
  assert(waiting&&ready&&released&&delivery);
  const {record:idle,receipt:idleReceipt}=commits.get('idle-stroll');
  const stroll=idleReceipt.nativeIdleStrollBinding.reference;
  const start=commits.get('task-start').receipt.nativeTaskStartBinding;
  const action=commits.get('task-action').receipt.nativeTaskActionBinding.reference.request;
  const carry=commits.get('task-consequence').receipt.nativeTaskConsequenceBinding;
  const settlement=commits.get('task-settlement').receipt.nativeTaskSettlementBinding.reference;
  assert.deepEqual(idle.resources.gates,[]);
  assert(idle.resources.points.every((v,i)=>i%2===0||v>gate.z+.28));
  assert(stroll.worldBoundary.effectiveTime>=holdAt+.3);
  assert(start.reference.worldBoundary.effectiveTime>=stroll.worldBoundary.effectiveTime);
  assert.equal(start.reference.taskId,Number(waiting.taskId.slice(5)));
  assert.deepEqual(start.gateIds,[gateId]);
  assert.deepEqual(carry.gateIds,[gateId]);
  assert.deepEqual([...shownGates],['task-start','task-consequence']);
  assert.deepEqual([start.reference.bodyId,action.bodyId,carry.reference.bodyId,settlement.bodyId],[1,1,1,1]);
  assert.equal(delivery.workerId,worker.id);
  assert.equal(final.events.filter(event=>event.type==='CropPicked'&&event.targetId===crop.id).length,1);
  assert.equal(final.events.filter(event=>event.type==='CrateDelivered').length,1);
  assert.deepEqual(Object.keys(final.ledger.entries).filter(key=>!Object.hasOwn(state.ledger.entries,key)),['deliver:'+delivery.targetId]);
  assert.deepEqual(f.host.inspect().errors,[]);
  t.diagnostic(JSON.stringify({watchEnd,holdAt,strollAt:stroll.worldBoundary.effectiveTime,strollBody:stroll.bodyId,
   startAt:start.reference.worldBoundary.effectiveTime,deliveryAt:delivery.simulationTime,body:start.reference.bodyId,gateId}));
 }finally{await f.close();}
});

test('one paid hire crosses the previously occupied gate for two Harvest deliveries in the same shift',{timeout:45000},async t=>{
 const {state,worker,peer,crop,gate,chunkKeys}=gatedHarvestWithParkedPeer({parkedZ:9.1,watch:true});
 const second=createPlant('plant-'+state.nextId++,'mijo',-14,16.3,worker.centerId);
 second.growth=crop.growth;
 for(const slot of second.water)slot.status='manual';
 state.plants.push(second);
 state.workers=[peer];
 state.hiringPaidDay=state.day;
 state.villages.find(village=>village.id===worker.villageId).entry={x:worker.x,z:worker.z};
 const hireId='egress-two-harvests-paid-worker';
 let release,ready,releaseCarry,carryReady,whilePreparingCarry,carryWait;
 const held=new Promise(resolve=>release=resolve);
 const heldCarry=new Promise(resolve=>releaseCarry=resolve);
 const bodies=[],submissions=new Set(),crossings=new Set(),deliveries=[];
 let blocked=false,paused=false,final;
 const f=await nativeProductionAuthority(state,{chunkKeys,nativeWorkerLifecycle:true,drawFarmGate:true,onReady(record){
  if(record.kind==='farm-arrival'&&!ready){ready=record;return held;}
  if(record.kind==='task-consequence'&&!carryReady){carryReady=record;return heldCarry;}
 },onCommit(record,data){
  const b=data.nativeTaskStartBinding??data.nativeTaskActionBinding??data.nativeTaskConsequenceBinding??data.nativeTaskSettlementBinding;
  if(b)bodies.push({kind:record.kind,body:b.reference.bodyId??b.reference.request.bodyId,ticket:data.worldBoundary.ticket});
 }});
 try{
  await untilProduction(f,()=>f.records.some(r=>r.kind==='initial-idle-body'&&r.committed));
  assert(f.command({kind:'hireAdditional',id:hireId,centerId:worker.centerId,selection:{[worker.profile]:1}}).value);
  const afterHire=f.snapshot(),hired=afterHire.workers.find(row=>row.id!==peer.id);
  assert(hired&&hired.centerId===worker.centerId&&hired.contractDay===state.day);
  assert.deepEqual(afterHire.ledger.entries[hireId],{n:'-24',d:'1'});
  await untilProduction(f,()=>ready);
  const body=ready.resources.bodyId;
  for(const [index,target] of [crop,second].entries()){
   assert(f.command({kind:'harvest',id:'egress-two-harvests-'+index,targetId:target.id}).value);
   for(let i=0;i<800&&deliveries.length===index;i++){
    final=f.advance(.05);await f.present();assert.deepEqual(f.faults,[]);
    const last=f.authority.nativeIntentProductionStatus().last;
    if(index===0&&!blocked&&last?.kind==='task-start'&&last.status==='blocked'){blocked=true;release();}
    if(index===0&&carryReady&&!carryWait){
     const active=final.workers.find(row=>row.id===hired.id);
     const pose=[active.x,active.z,active.heading,active.carryPhase,active.walkPhase,active.runPhase];
     whilePreparingCarry??={elapsed:final.elapsed,pose};
     assert.deepEqual(pose,whilePreparingCarry.pose);
     assert.equal(active.nativeRouteAdmission,'native-action');
     assert.equal(final.plants.find(plant=>plant.id===crop.id).alive,true);
     assert.deepEqual(final.crates,[]);
     assert.deepEqual(final.ledger,afterHire.ledger);
     assert(!carryReady.committed);
     if(final.elapsed-whilePreparingCarry.elapsed>=.55){
      carryWait=final.elapsed-whilePreparingCarry.elapsed;
      releaseCarry();
     }
    }
    const frame=f.host.inspect().nativeRouteFrame,ticket=frame?.worldBoundary?.ticket;
    const drawn=bodies.find(row=>row.ticket===ticket);
    if(drawn)submissions.add(ticket);
    if(drawn&&frame.bindings.some(row=>row.nativeGate?.gateId===1000000))crossings.add(ticket);
    if(index===0&&!paused&&frame?.bindings.some(row=>row.nativeConsequence&&row.relativeTime>.15)){
     assert(f.command({kind:'pause',reason:'menu'}).pauses.includes('menu'));
     await f.present();
     const frozen=f.host.inspect().nativeRouteFrame;
     const held=f.snapshot();
     for(let attempt=0;attempt<3;attempt++){f.advance(.05);await f.present();}
     const waiting=f.snapshot();
     assert.equal(waiting.elapsed,held.elapsed);
     assert.deepEqual(waiting.workers,held.workers);
     assert.deepEqual(waiting.crates,held.crates);
     assert.equal(waiting.structures.find(s=>s.id===gate.id).gateOpen,held.structures.find(s=>s.id===gate.id).gateOpen);
     assert.deepEqual(f.host.inspect().nativeRouteFrame.bindings,frozen.bindings);
     assert.deepEqual(f.command({kind:'resume',reason:'menu'}).pauses,[]);
     paused=true;
    }
    const delivered=final.events.filter(event=>event.type==='CrateDelivered');
    if(delivered.length>index)deliveries.push(delivered.at(-1));
   }
   assert.equal(deliveries.length,index+1);
  }
  assert(blocked&&paused&&ready.aborted&&!ready.committed&&carryWait>=.55);
  assert.deepEqual(final.events.filter(event=>event.type==='CropPicked').map(event=>event.targetId),[crop.id,second.id]);
  assert.deepEqual(bodies.map(row=>row.kind),Array.from({length:2},()=>['task-start','task-action','task-consequence','task-settlement']).flat());
  assert(bodies.every(row=>row.body===body&&submissions.has(row.ticket)));
  assert(bodies.filter(row=>row.kind==='task-start'||row.kind==='task-consequence').every(row=>crossings.has(row.ticket)));
  assert(deliveries.every(event=>event.workerId===hired.id));
  assert.deepEqual(Object.keys(final.ledger.entries).filter(key=>!Object.hasOwn(state.ledger.entries,key)),
   [hireId,...deliveries.map(event=>'deliver:'+event.targetId)]);
  assert.deepEqual(f.host.inspect().errors,[]);
  t.diagnostic(JSON.stringify({gates:[1000000],body,hired:hired.id,carryWait,deliveries:deliveries.map(event=>[event.targetId,event.simulationTime])}));
 }finally{release();releaseCarry();await f.close();}
});

test('one Harvest survives public reloads from an occupied gate, Task14, Action15 and moving Carry16',{timeout:45000},async t=>{
 const {state,worker,crop,gate,chunkKeys}=gatedHarvestWithParkedPeer({parkedZ:9.1,watch:true});
 state.wildEngineWorldVersion=WILD_ENGINE_WORLD_VERSION;
 const opening=view=>view.structures.find(s=>s.id===gate.id).gateOpen;
 const save=async f=>{
  const command=await f.command({kind:'snapshot',nativeAuthorityCheckpoint:true});
  const disk=prepareWorkerCheckpoint(command,{slotId:state.slotId,policy:{nativeAuthority:true},savedAt:0});
  assert.equal(disk.saved,true,disk.reason);
  return JSON.parse(serialize(disk.state));
 };
 let disk;
 const original=await nativeProductionAuthority(state,{chunkKeys,nativeWorkerLifecycle:true,drawFarmGate:true});
 try{
  await untilProduction(original,()=>original.records.filter(r=>r.kind==='initial-idle-body'&&r.committed).length===2);
  assert(original.command({kind:'harvest',id:'egress-harvest',targetId:crop.id}).value);
  original.command({kind:'setNavigationView',view:{bounds:[-36,-24,36,42],eye:{x:-14,z:36},target:{x:-14,z:13}}});
  for(let i=0;i<80;i++){
   original.advance(.05);await original.present();
   assert.deepEqual(original.faults,[]);
   const view=original.snapshot(),[harvester,peer]=view.workers;
   if(harvester.nativeRouteAdmission!=='pending-resources'||peer.nativeRouteAdmission!=='native-idle'||
      original.authority.nativeIntentProductionStatus().last?.status!=='blocked')continue;
   assert.equal(opening(view),1);
   assert.deepEqual([harvester.x,harvester.z,peer.x,peer.z],[-14,3.2,-14,9.1]);
   disk=await save(original);
   break;
  }
  assert(disk,'The first save must keep the original task behind the occupied exit');
 }finally{await original.close();}
 const taskId=disk.workers[0].taskId,epochs=new Set(),cuts={waiting:disk.elapsed};
 for(const [kind,admission,field] of [
  ['task-start','native-task','nativeStart'],
  ['task-action','native-action','nativeAction'],
  ['task-consequence','native-delivery','nativeConsequence']
 ]){
  const cold=await nativeProductionAuthority(disk,savedNativeAuthorityOptions(serialize(disk)));
  try{
   const restored=cold.snapshot();
   assert.equal(restored.elapsed,disk.elapsed);
   assert.equal(restored.workers[0].id,worker.id);
   let next;
   for(let i=0;i<650;i++){
    cold.advance(.05);await cold.present();assert.deepEqual(cold.faults,[]);
    const view=cold.snapshot(),active=view.workers[0];
    if(active.nativeRouteAdmission!==admission)continue;
    const route=cold.records.findLast(row=>row.kind===kind&&row.committed);
    if(!route||view.elapsed<route.resources.worldBoundary.effectiveTime+.15)continue;
    const frame=cold.host.inspect().nativeRouteFrame,clock=frame?.bindings.find(row=>row[field]);
    if(!clock)continue;
    if(kind!=='task-consequence')assert.equal(active.taskId,taskId);
    assert(!epochs.has(clock[field].worldBoundary.authorityEpoch),'A reload must acquire a fresh epoch');
    epochs.add(clock[field].worldBoundary.authorityEpoch);
    cuts[kind]=view.elapsed;
    next=await save(cold);
    break;
   }
   assert(next,'The public save did not reach '+admission);
   disk=next;
  }finally{await cold.close();}
  if(kind==='task-start')for(const retime of [false,true]){
   const acquired=new Map();
   let preparedTask,release;
   const retained=new Promise(resolve=>release=resolve);
   const reloaded=await nativeProductionAuthority(disk,{...savedNativeAuthorityOptions(serialize(disk)),
    onReady(record){if(retime&&record.kind==='task-start'){preparedTask=record;return retained;}},
    onCommit(record,receipt){acquired.set(record.kind,receipt);}});
   try{
    if(retime){
     await untilProduction(reloaded,()=>preparedTask);
     assert.equal(preparedTask.resources.worldBoundary.effectiveTime,disk.elapsed);
     reloaded.advance(.05);
     reloaded.advance(.05);
     assert(!preparedTask.committed);
     release();
    }
    await untilProduction(reloaded,()=>acquired.has('task-start')&&acquired.has('idle-stroll'));
    const restored=reloaded.snapshot();
    assert(Math.abs(restored.elapsed-disk.elapsed-(retime ? .2 : 0))<1e-9);
    for(let i=0;i<disk.workers.length;i++)for(const key of ['id','x','z','heading','walkPhase','carryPhase','runPhase'])
     assert.equal(restored.workers[i][key],disk.workers[i][key],`Cold worker ${i} must preserve ${key}`);
    const start=acquired.get('task-start').nativeTaskStartBinding,stroll=acquired.get('idle-stroll').nativeIdleStrollBinding;
    assert.equal(start.reference.restoredOriginYaw,disk.workers[0].heading);
    assert.equal(start.preparedReference.worldBoundary.effectiveTime,disk.elapsed);
    assert.equal(start.reference.worldBoundary.effectiveTime,restored.elapsed);
    assert.equal(stroll.reference.sourceRequest.pose.yaw,disk.workers[1].heading);
    const forged=structuredClone(start);
    forged.preparedReference.restoredOriginYaw+=.125;
    assert.throws(()=>copyNativeTaskStartAttestation(forged),/assignment attestation/);
    assert.deepEqual(reloaded.faults,[]);
   }finally{release();await reloaded.close();}
  }
 }
 const [carrier]=disk.workers,crate=disk.crates.find(row=>row.id===carrier.crateId);
 assert(crate&&!crate.delivered);
 assert.equal(disk.events.filter(row=>row.type==='CropPicked'&&row.targetId===crop.id).length,1);
 const cold=await nativeProductionAuthority(disk,savedNativeAuthorityOptions(serialize(disk)));
 try{
  const restored=cold.snapshot(),[waiting]=restored.workers;
  assert.equal(waiting.nativeRouteAdmission,'pending-delivery-resources');
  for(const key of ['id','crateId','x','z','heading','runPhase','walkPhase','carryPhase','runRemaining'])assert.equal(waiting[key],carrier[key]);
  assert.deepEqual(restored.crates,disk.crates);
  let final,delivery;
  for(let i=0;i<450&&!delivery;i++){
   cold.advance(.05);await cold.present();assert.deepEqual(cold.faults,[]);
   final=cold.snapshot();delivery=final.events.find(row=>row.type==='CrateDelivered'&&row.targetId===crate.id);
  }
  assert(delivery);
  assert.equal(delivery.workerId,worker.id);
  assert.equal(final.events.filter(row=>row.type==='CropPicked'&&row.targetId===crop.id).length,1);
  assert.equal(final.events.filter(row=>row.type==='CrateDelivered'&&row.targetId===crate.id).length,1);
  assert.deepEqual(Object.keys(final.ledger.entries).filter(key=>!Object.hasOwn(disk.ledger.entries,key)),['deliver:'+crate.id]);
  const carry=cold.records.find(row=>row.kind==='task-consequence'&&row.committed);
  assert(carry);
  assert(!epochs.has(carry.resources.worldBoundary.authorityEpoch));
  assert.equal(carry.resources.sourceRestore.pose.yaw,carrier.heading);
  assert.notEqual(carry.resources.rows[5],carrier.heading,'The heading into the first interval is distinct from the saved turn');
  t.diagnostic(JSON.stringify({...cuts,delivered:delivery.simulationTime,body:carry.resources.bodyId,crate:crate.id}));
 }finally{await cold.close();}
});
