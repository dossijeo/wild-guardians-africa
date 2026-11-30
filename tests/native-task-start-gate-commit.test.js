import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createPlant} from '../src/simulation/crops.js';
import {nativeIdleCycleGameFixture} from './helpers/native-idle-cycle-game.js';
import {nativeProductionAuthority,untilProduction} from './helpers/native-production-authority.js';
import {copyNativeTaskStartProposal} from '../src/world/native-task-start-presentation.js';
import {nativeTaskStartPresentationMatches} from '../src/world/native-task-start-attestation.js';
import {copyNativeRoutePresentation} from '../src/world/native-route-presentation.js';
import {sameNativeGatePresentations} from '../src/world/native-gate-presentation.js';

// Execute the real Roster commit guard with the two boundary receipts acquired
// by Game/WASM. Compilation and queue submission belong to the Host double.
function validateTaskCommit(packet){
 const source=readFileSync(new URL('../src/rendering/webgpu-worker-roster.js',import.meta.url),'utf8');
 const entry=source.indexOf('const pickTime=()=>getPickTime(ref,packet.startTime);');
 const start=source.indexOf('   function validateCommit(data){',entry),end=source.indexOf('\n   pending.stage=',start);
 assert(entry>=0&&start>entry&&end>start);
 const create=new Function('packet','ref','matches','copyNativeRoutePresentation','sameNativeGatePresentations',`
  const farm=false,stroll=false,consequence=false,home=false,starting=true;
  const bindingKey='nativeTaskStartBinding',valid=()=>true,activated=true;
  ${source.slice(start,end)}
  return validateCommit;
 `);
 return create(packet,packet.nativeStart,nativeTaskStartPresentationMatches,copyNativeRoutePresentation,sameNativeGatePresentations);
}

test('a retimed Task14 with a real gate acquires only its exact attested motion',async()=>{
 const idle=nativeIdleCycleGameFixture({peer:false,remaining:5});
 const state=structuredClone(idle.state);idle.close();
 const worker=state.workers[0],center=state.structures.find(row=>row.id===worker.centerId);
 Object.assign(worker,{x:-14,z:5.7});
 Object.assign(center,{x:-14,z:2});
 Object.assign(state.plants.find(row=>row.id==='plant-900098'),{x:worker.x,z:worker.z});
 state.structures.push({id:'structure-1000000',created:29207,kind:'wall',material:'zarzas',gate:true,
  x:-14,z:8.2,yaw:0,hp:60,maxHp:60,status:'intact',villageId:worker.villageId,cost:10,collapseRemaining:0});
 state.nextId=1000001;
 const crop=createPlant('plant-'+state.nextId++,'mijo',-14,11.8,center.id);
 crop.growth=999999;
 for(const slot of crop.water)slot.status='manual';
 state.plants.push(crop);
 const chunkKeys=[...Array.from({length:9},(_,i)=>[i%3-1,Math.floor(i/3)-1].join(',')),'2,-1','2,0','2,1'];
 let release,heldAt,acquired;
 const hold=new Promise(resolve=>{release=resolve;});
 const f=await nativeProductionAuthority(state,{chunkKeys,nativeWorkerLifecycle:true,
  async onReady(record){if(record.kind==='task-start'&&heldAt===undefined){heldAt=f.snapshot().elapsed;await hold;}},
  onCommit(record,data){if(record.kind==='task-start')acquired={record,data};}
 });
 try{
  await untilProduction(f,()=>f.records.some(row=>row.kind==='initial-idle-body'&&row.committed));
  assert.equal(f.command({kind:'harvest',id:'task14-gate-regression',targetId:crop.id}).value,true);
  for(let i=0;i<140&&!acquired;i++){
   const view=f.advance(.05);
   await f.present();
   assert.deepEqual(f.faults,[]);
   if(heldAt!==undefined&&view.elapsed>heldAt+.45)release();
  }
  assert(acquired);
  const {record,data}=acquired,packet=copyNativeTaskStartProposal(record.resources);
  const actual=data.resources.presentation,proof=data.nativeTaskStartBinding,validate=validateTaskCommit(packet);
  assert.deepEqual(proof.gateIds,[1000000]);
  assert(data.worldBoundary.effectiveTime>packet.worldBoundary.effectiveTime);
  assert.equal(sameNativeGatePresentations(packet.gates,actual.gates),false);
  assert.deepEqual(validate(data),copyNativeRoutePresentation(actual));

  const exact=validateTaskCommit({...actual,nativeStart:packet.nativeStart});
  assert.throws(()=>exact({...data,nativeTaskStartBinding:undefined}),/committed resources/);
  for(const change of [gate=>gate.rows[1]=.125,gate=>gate.positions[0]+=.1,gate=>gate.mechanism++]){
   const presentation=structuredClone(actual);change(presentation.gates[0]);
   assert.throws(()=>validate({...data,resources:{...data.resources,presentation}}),/committed resources/);
  }

  const gateIn=view=>view.structures.find(row=>row.id==='structure-1000000');
  const workerIn=view=>view.workers.find(row=>row.id===worker.id);
  const motorIn=frame=>frame.bindings.find(row=>row.nativeGate?.gateId===1000000);
  let partial;
  for(let i=0;i<140&&!partial;i++){
   const view=f.advance(.02);
   await f.present();
   if(gateIn(view).gateOpen>0&&gateIn(view).gateOpen<1)partial=view;
  }
  assert(partial,'The acquired route must be opening the gate');
  const initial=f.host.inspect();
  assert(motorIn(initial.nativeRouteFrame));
  assert.equal(initial.nativeCausalClock.paused,false);
  assert(f.command({kind:'pause',reason:'menu'}).pauses.includes('menu'));
  await f.present();
  const paused=f.host.inspect(),pauseClock=paused.nativeCausalClock;
  assert.equal(pauseClock.paused,true);
  assert.equal(pauseClock.committedThrough,partial.elapsed);
  assert.equal(pauseClock.clockSequence,initial.nativeCausalClock.clockSequence+1);
  assert.equal(pauseClock.rate,initial.nativeCausalClock.rate);
  assert.deepEqual(motorIn(paused.nativeRouteFrame),motorIn(initial.nativeRouteFrame));

  f.command({kind:'pause',reason:'visibility'});
  assert.deepEqual(f.command({kind:'resume',reason:'menu'}).pauses,['visibility']);
  for(let i=0;i<10;i++){f.advance(.05);await f.present();}
  const held=f.snapshot(),heldDraw=f.host.inspect();
  assert.equal(held.elapsed,partial.elapsed);
  assert.equal(gateIn(held).gateOpen,gateIn(partial).gateOpen);
  assert.deepEqual(workerIn(held),workerIn(partial));
  assert.deepEqual(heldDraw.nativeCausalClock,pauseClock);
  assert.deepEqual(motorIn(heldDraw.nativeRouteFrame),motorIn(paused.nativeRouteFrame));

  assert.deepEqual(f.command({kind:'resume',reason:'visibility'}).pauses,[]);
  await f.present();
  const resumed=f.host.inspect();
  assert.equal(resumed.nativeCausalClock.paused,false);
  assert.equal(resumed.nativeCausalClock.committedThrough,partial.elapsed);
  assert.equal(resumed.nativeCausalClock.rate,pauseClock.rate);
  assert.equal(resumed.nativeCausalClock.clockSequence,pauseClock.clockSequence+1);
  const advanced=f.advance(.05);
  await f.present();
  assert(advanced.elapsed>held.elapsed);
  assert(gateIn(advanced).gateOpen>gateIn(held).gateOpen);
  assert.deepEqual(f.faults,[]);
 }finally{release();await f.close();}
});
