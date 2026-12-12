import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {deserialize} from '../src/persistence/snapshots.js';
import {rational} from '../src/simulation/money.js';
import {advanceReal,newGame,resume} from '../src/simulation/game.js';
import {createPlant} from '../src/simulation/crops.js';
import {centerServicePoint} from '../src/world/centers.js';
import {Navigation} from '../src/world/navigation.js';
import {nativeResourceAdmissionProfile} from '../src/world/native-resource-admission-profiles.js';
import {nativeFarmArrivalRouteFixture} from './helpers/native-farm-arrival-route.js';
import {nativeFarmAuthoritySave} from './helpers/native-farm-authority-save.js';
import {nativeIdleStrollGameSave} from './helpers/native-idle-stroll-restoration-game.js';
import {nativeProductionAuthority,untilProduction} from './helpers/native-production-authority.js';

const chunkKeys=[...Array.from({length:9},(_,i)=>[i%3-1,Math.floor(i/3)-1].join(',')),'2,-1','2,0','2,1'];
const advance={kind:'advance',seconds:.02,steps:2,nightFastForward:false,captureClockSegments:true};
const checkpoint=f=>f.command({kind:'snapshot',visualTerrain:true,nativeAuthorityCheckpoint:true});

test('ordinary Shield expiry uses the Idle cycle acquired while its producer settles',async()=>{
  const fixture=JSON.parse(gunzipSync(readFileSync(new URL('./fixtures/desierto983-gated-flight-input.json.gz',import.meta.url))));
  const state=deserialize(fixture.snapshot),due=31.925;
  state.structures=state.structures.filter(item=>!item.gate);
  state.dayPlan={done:true};
  state.spells.push({id:'simultaneous-shield',kind:'shield',x:-14,z:8.2,radius:1.95,remaining:due-state.elapsed});
  let cycles=0,held,release;
  const wait=new Promise(resolve=>{release=resolve;});
  const f=await nativeProductionAuthority(state,{chunkKeys:fixture.chunkKeys,navigationView:fixture.navigationView,
    nativeWorkerLifecycle:true,emptyBeastPhysics:true,onReady(record){
      if(record.kind==='idle-cycle'&&++cycles===2){held=record;return wait;}
    }});
  const step={kind:'advance',steps:1,seconds:.05,nightFastForward:false};
  try{
    await untilProduction(f,()=>f.records.some(row=>row.kind==='farm-arrival'&&row.committed));
    for(let i=0;i<620&&!held;i++){
      await f.command(step);
      await f.present();
    }
    const before=f.snapshot(),oldCycle=f.host.inspect().nativeRouteFrame.bindings.find(row=>row.nativeIdleCycle).nativeIdleCycle;
    assert(held&&!held.committed&&before.elapsed<due&&before.elapsed+step.seconds>due);
    const pending=f.command(step);
    pending.catch(()=>{});
    assert.equal(f.authority.nativeIntentProductionStatus().phase,'quiescing');
    release();
    let done=false;pending.finally(()=>{done=true;}).catch(()=>{});
    await pump(f,()=>done);
    const result=await pending,expiry=result.nativeWorldResources[0],cut=result.centerMotionPublication;
    assert(held.committed);
    assert.equal(expiry.kind,4);
    assert.equal(cut.phase,'shield-expiry');
    assert(Math.abs(result.elapsed-due)<1e-9);
    assert(Math.abs(result.elapsed+cut.remainingSeconds-before.elapsed-step.seconds)<1e-9);
    const row=f.records.find(record=>record.resources.kind===4);
    await f.present();
    await row.packet.presented;
    const drawn=f.host.inspect().nativeRouteFrame;
    assert.deepEqual(drawn.worldBoundary,expiry.worldBoundary);
    const acquired=drawn.bindings.find(binding=>binding.nativeIdleCycle).nativeIdleCycle;
    assert.equal(acquired.bodyId,oldCycle.bodyId);
    assert.notEqual(acquired.worldBoundary.ticket,oldCycle.worldBoundary.ticket);
    assert.deepEqual(checkpoint(f).nativeAuthorityCheckpoint.shieldOwners,[]);
    await f.command({...step,seconds:cut.remainingSeconds});
    assert(Math.abs(f.snapshot().elapsed-before.elapsed-step.seconds)<1e-9);
  }finally{release();await f.close();}
});

test('the real-time advance retains its night rate and its tick samples across an internal shield expiry',async()=>{
  const initial=newGame({seed:712,culture:'mapungubwe',slotId:'shield-time'});
  resume(initial,'intro');
  Object.assign(initial,{time:320,initialPreparation:false,dayPlan:{done:true},nightPlan:{done:true}});
  initial.spells.push({kind:'shield',id:'clock-test',x:-14,z:8.2,radius:1.95,remaining:.026});
  const run=async prepared=>{
    const state=structuredClone(initial),nav=new Navigation(712,'sabana',{});
    nav.field={blocked:()=>false,slope:()=>0,surface:()=>0};nav.propsAt=()=>[];nav.setState(state);
    const segments=[],ticks=[],options={onClockSegment:s=>segments.push(s),onTick:()=>ticks.push(state.elapsed)};
    if(prepared)options.expireShield=async(spell,reachExpiry)=>{
      reachExpiry();
      assert.equal(state.elapsed,initial.elapsed+.026);
      assert.equal(spell.remaining,0);
      assert(state.spells.includes(spell));
      await Promise.resolve();
      state.spells=state.spells.filter(s=>s!==spell);
      nav.setState(state);
    };
    const result=advanceReal(state,.04,nav,options);
    if(prepared)await result;else assert.equal(result,undefined);
    return {state,ticks,segments};
  };
  const legacy=await run(false),prepared=await run(true);
  assert.deepEqual(prepared,legacy);
  assert.deepEqual(prepared.segments.map(s=>s.rate),[5,5]);
});

async function restoredCivilShield(options,{duringFarm=false}={}){
  const source=nativeFarmArrivalRouteFixture({peer:false});
  const state=structuredClone(source.state);
  source.close();
  const worker=state.workers[0],center=state.structures.find(row=>row.id===worker.centerId);
  const service=centerServicePoint(center,state,.8);
  center.x+=-14-service.x;center.z+=3.2-service.z;
  Object.assign(worker,{x:-14,z:11.8});
  state.villages.find(row=>row.id===worker.villageId).entry={x:-14,z:11.8};
  state.ledger.balance=rational(100000);state.cooldowns.shield=0;
  const original=await nativeProductionAuthority(state,{chunkKeys,attach:false});
  let saved;
  try{
    assert.equal(original.command({kind:'castShield',id:'civil-expiry',x:-14,z:8.2}).value,true);
    saved=original.snapshot();
  }finally{await original.close();}
  if(duringFarm)saved.spells[0].remaining=.2;
  const due=saved.elapsed+saved.spells[0].remaining;
  const f=await nativeProductionAuthority(saved,{chunkKeys,...options});
  try{
    await untilProduction(f,()=>f.records.some(row=>row.kind==='farm-arrival'&&row.committed));
    await f.present();
    let now=f.snapshot();
    while(now.elapsed<due-.25){now=f.advance(.1);await f.present();}
    while(now.elapsed<due-.027){now=f.advance(.001);await f.present();}
    assert.equal(now.workers[0].nativeRouteAdmission,duringFarm?'native-farm-arrival':'native-idle');
    return f;
  }catch(error){await f.close();throw error;}
}

async function pump(f,predicate){
  for(let i=0;i<1200;i++){
    assert.deepEqual(f.faults,[]);
    if(predicate())return;
    await f.present();
  }
  assert.fail('Shield did not reach the expected preparation or submission');
}

for(const closing of [false,true])test(closing?'disposing during kind4 READY cancels the actual two-step advance and its retained draw':
  'civil Shield with the empty beast driver expires inside the second step and publishes the entire advance once',async()=>{
  const options={observeWorldMotion:true,captureHistoricalEvents:true,emptyBeastPhysics:true};
  let legacy;
  if(!closing){
    const old=await restoredCivilShield(options);
    try{checkpoint(old);legacy=old.command(advance);}finally{await old.close();}
  }
  let release;
  const held=new Promise(resolve=>{release=resolve;});
  const f=await restoredCivilShield({...options,qualifyShieldExpiry:true,onReady:row=>row.resources?.kind===4?held:undefined});
  try{
    const before=checkpoint(f),state=JSON.parse(before.snapshot),spell=state.spells[0];
    const due=state.elapsed+spell.remaining;
    assert(spell.remaining>.02&&spell.remaining<.04);
    let result;
    const pending=f.command({...advance,visualTerrain:true}).then(value=>{result=value;});
    pending.catch(()=>{});
    let row;
    await pump(f,()=>!!(row=f.records.find(record=>record.resources?.kind===4&&record.packet)));
    assert.equal(row.minSequence,before.sequence);
    assert.equal(row.resources.effectiveTime,due);
    assert.equal(row.resources.nativeShield.spell.remaining,0);
    assert.equal(row.resources.nativeShield.polygonId,before.nativeAuthorityCheckpoint.shieldOwners[0].polygonId);
    assert.equal(row.committed,false);
    assert.equal(result,undefined);
    assert.throws(()=>f.authority.execute({kind:'snapshot',sequence:before.sequence+2}),/expiry owns this advance/);
    if(closing){
      f.authority.dispose();release();
      await assert.rejects(pending,/cancelled|aborted|closed/i);
      await f.present();
      assert.equal(result,undefined);
      assert.equal(row.committed,false);
    }else{
      release();
      await pump(f,()=>row.committed);
      await pending;await row.packet.presented;
      assert.equal(result.sequence,before.sequence+1);
      assert.equal(result.stepsExecuted,2);
      assert.equal(result.nativeWorldResources.length,1);
      assert.deepEqual(result.nativeWorldResources[0].worldBoundary,row.resources.worldBoundary);
      assert.equal(result.nativeWorldResources[0].kind,4);
      assert(Math.abs(result.elapsed-due-.014)<1e-9);
      assert.deepEqual(JSON.parse(result.snapshot),JSON.parse(legacy.snapshot));
      assert.deepEqual(result.events,legacy.events);
      assert.deepEqual(result.clockSegments,legacy.clockSegments);
      const after=checkpoint(f).nativeAuthorityCheckpoint;
      assert.deepEqual(after.shieldOwners,[]);
      assert.deepEqual(after.spatialState.polygons,before.nativeAuthorityCheckpoint.spatialState.polygons.filter(p=>p.id!==row.resources.nativeShield.polygonId));
      assert.deepEqual(f.faults,[]);
    }
  }finally{release();await f.close();}
});

async function restoredStrollShield(options){
  const {state}=nativeIdleStrollGameSave();
  const worker=state.workers[0],expiry=state.elapsed+.126;
  state.spells.push({kind:'shield',id:'stroll-expiry',x:worker.x,z:worker.z,radius:1.95,remaining:.126});
  const f=await nativeProductionAuthority(state,{chunkKeys,...options});
  try{
    await untilProduction(f,()=>f.records.some(row=>row.kind==='idle-stroll'&&row.committed));
    await f.present();
    let now=f.snapshot();
    while(now.elapsed<expiry-.027){now=f.advance(.001);await f.present();}
    assert.equal(now.workers[0].nativeRouteAdmission,'native-idle-stroll');
    return f;
  }catch(error){await f.close();throw error;}
}

for(const [label,create,kind,field] of [
  ['Farm',options=>restoredCivilShield(options,{duringFarm:true}),'farm-arrival','nativeFarmArrival'],
  ['Idle22',restoredStrollShield,'idle-stroll','nativeStroll']
])test(`civil Shield expiry keeps the acquired ${label} route and its draw clock across kind4`,async()=>{
  const options={emptyBeastPhysics:true};
  const old=await create(options);
  let legacy;
  try{checkpoint(old);legacy=old.command(advance);}finally{await old.close();}
  let release;
  const held=new Promise(resolve=>{release=resolve;});
  const f=await create({...options,qualifyShieldExpiry:true,
    onReady:row=>row.resources?.kind===4?held:undefined});
  try{
    const before=checkpoint(f),state=JSON.parse(before.snapshot),spell=state.spells[0];
    const motion=f.records.find(row=>row.kind===kind&&row.committed);
    const drawClock=()=>f.host.inspect().nativeRouteFrame.bindings.find(row=>row[field]);
    const beforeClock=drawClock();
    assert.deepEqual(beforeClock[field],nativeResourceAdmissionProfile(kind).reference(motion.resources));
    assert(spell.remaining>.02&&spell.remaining<.04);
    let settled=false,failed=false;
    const pending=f.command({...advance,visualTerrain:true}).finally(()=>{settled=true;});
    pending.catch(()=>{failed=true;});
    let row;
    await pump(f,()=>settled||!!(row=f.records.find(record=>record.resources?.kind===4&&record.packet)));
    if(settled)await pending;
    assert(row);
    assert.equal(row.committed,false);
    assert.equal(row.resources.effectiveTime,state.elapsed+spell.remaining);
    assert.equal(row.resources.nativeShield.polygonId,before.nativeAuthorityCheckpoint.shieldOwners[0].polygonId);
    let presented=false;
    const frame=row.packet.presented.then(()=>{presented=true;});
    frame.catch(()=>{failed=true;});
    release();
    await pump(f,()=>presented||failed);
    const result=await pending;
    await frame;
    const shown=f.host.inspect().nativeRouteFrame;
    assert.deepEqual(shown.worldBoundary,row.resources.worldBoundary);
    const afterClock=drawClock();
    assert.deepEqual(afterClock[field],beforeClock[field]);
    assert.equal(afterClock.executionEpoch,beforeClock.executionEpoch);
    assert(afterClock.relativeTime>beforeClock.relativeTime);
    assert.equal(result.stepsExecuted,2);
    assert.deepEqual(result.clockSegments,legacy.clockSegments);
    assert.deepEqual(result.events,legacy.events);
    assert.deepEqual(JSON.parse(result.snapshot),JSON.parse(legacy.snapshot));
    assert.deepEqual(checkpoint(f).nativeAuthorityCheckpoint.shieldOwners,[]);
    assert.equal(f.records.filter(record=>record.kind===kind).length,1);
    assert.deepEqual(f.faults,[]);
  }finally{release();await f.close();}
});

const targetCenter='structure-900097';
function twoFarmShieldState(){
  return nativeFarmAuthoritySave({profile:'youngFemale',approach:true,configureState(s){
    const worker=s.workers[0],original=s.structures.find(center=>center.id===worker.centerId);
    const second={...original,id:targetCenter,z:original.z+16};
    s.structures.push(second);
    const point=centerServicePoint(second,s,.8),crop=createPlant('plant-900099','mijo',point.x+5,point.z,second.id);
    for(const water of crop.water)water.status='manual';
    s.plants.push(crop);
    s.hiringPaidDay=s.day;
    s.ledger.balance=rational(100000);
    s.villages.find(village=>village.id===worker.villageId).entry={x:worker.x,z:worker.z+6};
    s.spells.push({kind:'shield',id:'two-farm-expiry',x:worker.x,z:worker.z,radius:1.95,remaining:.126});
  }}).state;
}

test('civil Shield expiry keeps both paid Farm workers on their acquired routes',async()=>{
  const state=twoFarmShieldState();
  let release;
  const held=new Promise(resolve=>{release=resolve;});
  const f=await nativeProductionAuthority(state,{chunkKeys,emptyBeastPhysics:true,qualifyShieldExpiry:true,drawAllFarmActors:true,
    onReady:row=>row.resources?.kind===4?held:undefined});
  try{
    const farmRoutes=()=>f.records.filter(row=>row.kind==='farm-arrival'&&row.committed);
    await untilProduction(f,()=>farmRoutes().length===1);
    const hired=f.command({kind:'hireAdditional',id:'hire-before-shield-expiry',selection:{olderMale:1},centerId:targetCenter});
    assert.equal(hired.value,true,hired.rejection);
    await untilProduction(f,()=>farmRoutes().length===2);
    let now=f.snapshot();
    while(now.spells[0].remaining>.027){now=f.advance(.001);await f.present();}
    const before=checkpoint(f),current=JSON.parse(before.snapshot),spell=current.spells[0];
    const routes=farmRoutes().map(row=>row.resources.nativeFarmArrival);
    const drawClocks=()=>f.host.inspect().nativeRouteFrame.bindings.filter(row=>row.nativeFarmArrival).sort((a,b)=>a.nativeFarmArrival.bodyId-b.nativeFarmArrival.bodyId);
    const beforeClocks=drawClocks();
    assert.deepEqual(beforeClocks.map(row=>row.nativeFarmArrival),routes);
    assert.deepEqual(routes.map(route=>route.bodyId),[1,2]);
    assert(current.workers.every(worker=>worker.nativeRouteAdmission==='native-farm-arrival'));
    assert(spell.remaining>.02&&spell.remaining<.04);
    let settled=false;
    const pending=f.command({...advance,visualTerrain:true}).finally(()=>{settled=true;});
    pending.catch(()=>{});
    let ready;
    await pump(f,()=>settled||!!(ready=f.records.find(row=>row.resources?.kind===4&&row.packet)));
    if(settled)await pending;
    assert(ready);
    assert.equal(ready.committed,false);
    assert.deepEqual(drawClocks().map(row=>row.nativeFarmArrival),routes);
    assert.equal(ready.resources.effectiveTime,current.elapsed+spell.remaining);
    assert.equal(ready.resources.nativeShield.polygonId,before.nativeAuthorityCheckpoint.shieldOwners[0].polygonId);
    release();
    let presented=false;
    ready.packet.presented.then(()=>{presented=true;});
    await pump(f,()=>presented);
    const result=await pending,after=JSON.parse(result.snapshot);
    assert.equal(result.stepsExecuted,2);
    assert.equal(result.nativeWorldResources.length,1);
    assert.equal(result.nativeWorldResources[0].kind,4);
    assert.deepEqual(f.host.inspect().nativeRouteFrame.worldBoundary,ready.resources.worldBoundary);
    const clocks=drawClocks();
    assert.deepEqual(clocks.map(row=>row.nativeFarmArrival),routes);
    assert.deepEqual(clocks.map(row=>row.executionEpoch),beforeClocks.map(row=>row.executionEpoch));
    assert(clocks.every((row,i)=>row.relativeTime>beforeClocks[i].relativeTime));
    assert.deepEqual(after.ledger,current.ledger);
    assert.deepEqual(after.spells,[]);
    for(const [index,worker] of after.workers.entries()){
      const previous=current.workers[index];
      assert.equal(worker.id,previous.id);
      assert.equal(worker.nativeRouteAdmission,'native-farm-arrival');
      assert(Math.hypot(worker.x-previous.x,worker.z-previous.z)>0);
    }
    assert.deepEqual(farmRoutes().map(row=>row.resources.nativeFarmArrival),routes);
    assert.deepEqual(checkpoint(f).nativeAuthorityCheckpoint.shieldOwners,[]);
    assert.deepEqual(f.faults,[]);
  }finally{release();await f.close();}
});

test('Shield expiry cannot adopt an unacquired Farm worker into the civil cohort',async()=>{
  const state=twoFarmShieldState();
  let release;
  const held=new Promise(resolve=>{release=resolve;});
  const f=await nativeProductionAuthority(state,{chunkKeys,qualifyShieldExpiry:true,
    onReady:row=>row.kind==='farm-arrival'&&row.resources.nativeFarmArrival.bodyId===2?held:undefined});
  try{
    await untilProduction(f,()=>f.records.some(row=>row.kind==='farm-arrival'&&row.committed));
    const hired=f.command({kind:'hireAdditional',id:'hire-with-shield-expiring',selection:{olderMale:1},centerId:targetCenter});
    assert.equal(hired.value,true,hired.rejection);
    let birth;
    await pump(f,()=>!!(birth=f.records.find(row=>row.resources.nativeFarmArrival?.bodyId===2&&row.packet)));
    let now=f.snapshot();
    while(now.spells[0].remaining>.027){now=f.advance(.001);await f.present();}
    assert.deepEqual(now.workers.map(worker=>worker.nativeRouteAdmission),['native-farm-arrival','pending-farm-arrival-resources']);
    await assert.rejects(f.command(advance),/requires acquired civil workers/);
    assert(!birth.committed);
    assert(!f.records.some(row=>row.resources.kind===4));
    assert.deepEqual(f.faults,[]);
  }finally{f.authority.dispose();release();await f.close();}
});
