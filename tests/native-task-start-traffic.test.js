import assert from 'node:assert/strict';
import test from 'node:test';
import {nativeTaskRequestFixture} from './helpers/native-task-resource-requests.js';
import {createSpatialGateIntents} from '../src/world/wild-engine/spatial-gate-intents.js';
import {createThreadedSpatialWorld} from '../src/world/wild-engine/spatial-thread-runtime.js';
import {createPlant} from '../src/simulation/crops.js';
import {createNativeIntentProduction} from '../src/simulation/native-intent-production.js';
import {nativeIdleCycleGameFixture} from './helpers/native-idle-cycle-game.js';
import {nativeProductionAuthority,untilProduction} from './helpers/native-production-authority.js';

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

test('ordinary Harvest bypasses a parked worker and uses the same gate for Task14 and Carry16',async()=>{
 const idle=nativeIdleCycleGameFixture({peer:false,remaining:5});
 const state=structuredClone(idle.state);
 idle.close();
 const [worker]=state.workers,center=state.structures.find(s=>s.id===worker.centerId);
 state.nextId=1000001;
 Object.assign(worker,{x:-14,z:3.2});
 Object.assign(center,{x:-14,z:-1.6});
 Object.assign(state.plants.find(s=>s.id==='plant-900098'),{x:worker.x,z:worker.z});
 state.structures.push({id:'structure-1000000',created:29207,kind:'wall',material:'zarzas',gate:true,
  x:-14,z:8.2,yaw:0,hp:60,maxHp:60,status:'intact',villageId:worker.villageId,cost:10,collapseRemaining:0});
 const peerCenter={...center,id:'structure-'+state.nextId++,x:-30,z:4};
 state.structures.push(peerCenter);
 const person={...state.people.find(p=>p.id===worker.personId),id:'person-991001'};
 state.people.push(person);
 const peer={...structuredClone(worker),id:'worker-900012',personId:person.id,centerId:peerCenter.id,z:5.1};
 const anchor=createPlant('plant-'+state.nextId++,'mijo',peer.x,peer.z,peer.centerId);
 anchor.water[0].status='manual';
 peer.idleState.anchorId='farm-'+anchor.id;
 state.workers.push(peer);
 const crop=createPlant('plant-'+state.nextId++,'mijo',-14,11.8,center.id);
 crop.growth=999999;
 for(const slot of crop.water)slot.status='manual';
 state.plants.push(anchor,crop);

 const chunkKeys=[...Array.from({length:9},(_,i)=>`${i%3-1},${Math.floor(i/3)-1}`),'2,-1','2,0','2,1'];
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
