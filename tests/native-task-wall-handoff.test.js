import test from 'node:test';
import assert from 'node:assert/strict';
import {createPlant} from '../src/simulation/crops.js';
import {rational} from '../src/simulation/money.js';
import {validateConfirmedMotion} from '../src/rendering/confirmed-motion-validation.js';
import {nativeIdleCycleGameFixture} from './helpers/native-idle-cycle-game.js';
import {nativeProductionAuthority,untilProduction} from './helpers/native-production-authority.js';

function world(){
 const fixture=nativeIdleCycleGameFixture({peer:false,remaining:30});
 try{
  const state=structuredClone(fixture.state),[worker]=state.workers;
  const center=state.structures.find(row=>row.id===worker.centerId);
  Object.assign(worker,{x:-14,z:5.7});
  Object.assign(center,{x:-14,z:2});
  Object.assign(state.plants.find(row=>row.id==='plant-900098'),{x:worker.x,z:worker.z});
  state.ledger.balance=rational(100000);
  const crop=createPlant(`plant-${state.nextId++}`,'mijo',-14,11.8,center.id);
  crop.growth=999999;
  for(const slot of crop.water)slot.status='manual';
  state.plants.push(crop);
  return {state,workerId:worker.id,targetId:crop.id};
 }finally{fixture.close();}
}

const chunkKeys=[...Array.from({length:9},(_,i)=>`${i%3-1},${Math.floor(i/3)-1}`),'2,-1','2,0','2,1'];
const wall={kind:'buildWallChain',id:'wall-crossing-leased-task14',material:'zarzas',
 points:[[-17,9.2],[-11,9.2]],options:{smooth:false,snap:false}};

for(const cancel of [false,true])test(`a ${cancel?'cancelled':'paid'} wall preserves the acquired Task14 and delivers its crop once`,async()=>{
 const {state,workerId,targetId}=world();
 const f=await nativeProductionAuthority(state,{chunkKeys,nativeWorkerLifecycle:true,observeWorldMotion:true});
 const starts=()=>f.records.filter(row=>row.kind==='task-start'&&row.committed);
 const subject=()=>f.snapshot().workers.find(row=>row.id===workerId);
 const pose=worker=>['x','z','heading','runPhase','walkPhase','carryPhase','runRemaining'].map(key=>worker[key]);
 const step=()=>f.command({kind:'advance',seconds:.05,steps:2,nightFastForward:false});
 async function drawUntilSettled(promise){
  let settled=false;
  promise.then(()=>settled=true,()=>settled=true);
  await untilProduction(f,()=>settled,{publish:false});
  return promise;
 }
 try{
  await untilProduction(f,()=>f.records.some(row=>row.kind==='initial-idle-body'&&row.committed));
  assert(f.command({kind:'harvest',id:'harvest-for-wall-test',targetId}).value);
  for(let i=0;i<100&&subject().nativeRouteAdmission!=='native-task';i++){
   await step();await f.present();
  }
  assert.equal(subject().nativeRouteAdmission,'native-task');
  if(!cancel)f.command({kind:'pause',reason:'tutorial-action'});
  const before=f.snapshot(),[moving]=before.workers;
  await drawUntilSettled(f.authority.prepareNativeStructureCommand(wall));
  const held=f.snapshot();
  assert.equal(f.records.filter(row=>row.kind==='task-route-stop'&&row.committed).length,1);
  assert.deepEqual(pose(held.workers[0]),pose(moving));
  assert.equal(held.workers[0].taskId,moving.taskId);
  assert.equal(held.ledger.entries[wall.id],undefined);

  const command=cancel?null:await drawUntilSettled(f.structureCommand(wall));
  const after=command?JSON.parse(command.snapshot):held;
  if(command){
   assert(command.value);
   assert.equal(after.structures.length,before.structures.length+3);
   assert(Object.hasOwn(after.ledger.entries,wall.id));
   assert.equal(after.workers[0].nativeRouteAdmission,'pending-resources');
  }
  await f.authority.finishNativeStructureCommand(wall);
  if(cancel){
   await untilProduction(f,()=>f.records.some(row=>row.kind==='barrier-addition'&&row.aborted),{publish:false});
   const first=await step(),current=JSON.parse(first.snapshot);
   validateConfirmedMotion(first,current,after.elapsed,after);
   assert.equal(current.structures.length,before.structures.length);
   assert.equal(current.ledger.entries[wall.id],undefined);
  }else{
   await untilProduction(f,()=>starts().length===2);
   const paused=f.snapshot();
   assert.equal(paused.elapsed,after.elapsed);
   assert.equal(paused.workers[0].nativeRouteAdmission,'native-task');
   const replacement=starts()[1].resources;
   assert.deepEqual(pose(paused.workers[0]),[moving.x,moving.z,replacement.rows[5],
    moving.runPhase,moving.walkPhase,moving.carryPhase,moving.runRemaining]);
   f.command({kind:'resume',reason:'tutorial-action'});
  }

  const deliveries=[];
  for(let i=0;i<400&&!deliveries.length;i++){
   const packet=await step(),snapshot=JSON.parse(packet.snapshot);
   if(snapshot.plants.find(row=>row.id===targetId)?.alive){
    assert.equal(snapshot.tasks.find(row=>row.id===moving.taskId)?.workerId,workerId);
   }
   deliveries.push(...packet.events.filter(event=>event.type==='CrateDelivered'));
   await f.present();
   assert.deepEqual(f.faults,[]);
  }
  assert.equal(deliveries.length,1);
  assert.equal(deliveries[0].workerId,workerId);
  assert.equal(starts().length,2);
  const [first,replacement]=starts().map(row=>row.resources);
  for(const key of ['actorId','taskId','targetId','bodyId'])assert.equal(replacement[key],first[key]);
  assert(replacement.ticket.ticket>first.ticket.ticket);
  assert.deepEqual([replacement.origin.x,replacement.origin.z],[moving.x,moving.z]);
  assert.deepEqual(f.host.inspect().errors,[]);
 }finally{await f.close();}
});
