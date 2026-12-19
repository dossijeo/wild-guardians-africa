import assert from 'node:assert/strict';
import test from 'node:test';
import {MessageChannel} from 'node:worker_threads';
import {deserialize,serialize,validateSnapshot} from '../src/persistence/snapshots.js';
import {prepareWorkerCheckpoint} from '../src/persistence/prepare-worker-checkpoint.js';
import {prepareSavedWorkerCheckpoint} from '../src/simulation/repair-saved-village.js';
import {savedNativeAuthorityOptions} from '../src/simulation/native-authority-checkpoint.js';
import {canRestoreWorkerOnly} from '../src/app/worker-navigation-projection.js';
import {createSpatialGameSession} from '../src/world/wild-engine/spatial-game-session.js';
import {createEventDrivenTaskPlanner} from '../src/world/wild-engine/spatial-intent-bridge.js';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {nativeProductionAuthority, untilProduction} from './helpers/native-production-authority.js';
import {fixture,flush} from './helpers/remote-webgpu-fixture.js';
import {floorFloat32} from '../src/rendering/float32-time.js';
import {nativeClockResourceEnd} from '../src/rendering/native-clock-resource-end.js';
import {nativeCenterAttackCohort} from '../src/simulation/raids.js';
import {gatePortalPoints,nativeGateModelId} from '../src/world/gate-passages.js';
import {fixedGateProxies} from '../src/world/wild-engine/spatial-wall-bridge.js';
import {nativeFarmArrivalRouteSuccessor} from '../src/world/native-farm-arrival-route.js';
import {sampleNativeGateOpening} from '../src/world/native-gate-presentation.js';
import {recoveredNativeGateSamples} from '../src/world/native-worker-route-recovery.js';

// Day two of the paid sabana712 microevent opening. The ordinary first night
// left two living crops and zero tasks. The second hire cost 30.
function source() {
  const state = JSON.parse(gunzipSync(readFileSync(new URL('./fixtures/sabana712-day2-farm-before-raid.json.gz', import.meta.url))));
  state.dayPlan = {at: state.time + 4, done: false, group: ['warthog']};
  return state;
}
const chunkKeys = Array.from({length: 25}, (_, i) => [i % 5, Math.floor(i / 5) - 2].join(','));
const gateWorld={nativeWorkerLifecycle:true,emptyBeastPhysics:true,chunkKeys,
 navigationView:{bounds:[24,-72,168,72],eye:{x:83,z:24},target:{x:83,z:0}}};

async function settle(f,pending){
 let done=false;Promise.resolve(pending).finally(()=>{done=true;}).catch(()=>{});
 await untilProduction(f,()=>done);return pending;
}
async function stepGateWorld(f,nightFastForward=false,steps=2){
 const result=await settle(f,f.command({kind:'advance',seconds:.05,steps,nightFastForward}));
 assert.equal(result.rejection,undefined);
 for(const key of result.residency?.missing??[])await settle(f,f.command({kind:'addChunk',key}));
 await f.present();return result;
}
async function gateConstruction(f,command){
 await settle(f,f.authority.prepareNativeStructureCommand(command));
 const result=await settle(f,f.structureCommand(command));
 await settle(f,f.authority.finishNativeStructureCommand(command));
 return result;
}

async function checkRestoredFarmGateRecovery(checkpoint,options){
 const f=await nativeProductionAuthority(deserialize(checkpoint.snapshot),{...options,...checkpoint});
 const ports=new MessageChannel();let draw,attached=false;
 try{
  await untilProduction(f,()=>f.records.some(row=>row.kind==='farm-arrival'&&row.committed));
  const first=f.host.inspect().nativeRouteFrame,initial=f.snapshot();
  const state=JSON.parse((await stepGateWorld(f)).snapshot),[worker]=state.workers;
  const gateIds=new Set(first.bindings.flatMap(row=>row.nativeGate?[row.nativeGate.gateId]:[]));
  const gates=state.structures.filter(row=>gateIds.has(Number(row.id.split('-').at(-1)))&&row.gate);
  assert(gates.some(gate=>gate.gateOpen>initial.structures.find(row=>row.id===gate.id).gateOpen&&gate.gateOpen<1));
  const holding=f.authority.quiesceNativeIntentProduction({forLostDraw:true});
  f.gpu.device.destroy();f.retireResourceEndpoint();const hold=await holding;
  await untilProduction(f,()=>f.authority.nativeIntentControlStatus().current?.drained);
  const retired=await f.authority.flushNativeResourcePreparation({allowRetired:true,forLostDraw:true});
  assert(retired.terminal&&retired.callbacksSettled);
  const route=await f.authority.terminalWorkerRoute();
  assert.deepEqual(route,{kind:23,actorId:Number(worker.id.slice(7))});
  draw=await fixture({capabilities:{nativeFarmArrivalVersion:1}},
   {intentControl:{port:ports.port2,session:'production-control',recoveryHold:30}});
  const {recoveredWorkerRoute:{execution,resources}}=await f.authority.attachHeldWorkerRoute(ports.port1,'production-control',30,hold,route);
  const {reference:ref}=resources.nativeFarmArrivalBinding,boundary=ref.worldBoundary,epoch=boundary.effectiveTime,at=execution.executedThrough;
  assert(nativeFarmArrivalRouteSuccessor(first.bindings.find(row=>row.nativeFarmArrival).nativeFarmArrival,ref));
  assert.equal(at,state.elapsed);
  assert.deepEqual([execution.x,execution.z,execution.yaw,execution.walkPhase],[worker.x,worker.z,worker.heading,worker.walkPhase]);
  assert.equal(ref.bodyId,1);
  const motors=resources.presentation.gates;
  assert.equal(motors.length,gates.length);
  for(const gate of gates){
   const motor=motors.find(row=>row.gateId===Number(gate.id.slice(10)));
   assert.equal(motor?.modelId,nativeGateModelId(gate.material));
   assert(Math.abs(sampleNativeGateOpening(motor,at)-gate.gateOpen)<1e-8);
  }
  const clock={version:1,epoch:1,elapsed:at,safeUntil:at,anchorAbsoluteMs:0,paused:true,segments:[]};
  const render=async value=>{
   const frame=draw.frame(value,{clock,nativeWorldBoundary:boundary}).catch(error=>error);
   await flush();await draw.host.idle();draw.host.present();return frame;
  };
  const timing={epoch,semantic:'relative',resourceEnd:nativeClockResourceEnd(epoch,ref.endTime)};
  draw.client.registerClockBinding(draw.buffer,{byteOffset:0,...timing,nativeFarmArrival:ref});
  const registerMotor=(motor,index)=>draw.client.registerClockBinding(draw.buffer,{byteOffset:4*(index+1),...timing,nativeGate:{gateId:motor.gateId,worldBoundary:boundary}});
  motors.slice(0,-1).forEach(registerMotor);
  assert.match((await render(1)).message,/Replacement requires its bound worker clock/);
  await assert.rejects(f.authority.checkHeldDraw(30,hold,route),/Missing submitted/);
  registerMotor(motors.at(-1),motors.length-1);
  const submitted=await render(2);assert(!(submitted instanceof Error),submitted?.message);
  const proof=await f.authority.checkHeldDraw(30,hold,route),age=floorFloat32(at-epoch);
  assert(age>0);
  assert.equal(proof.relativeTime,age);
  assert.deepEqual(recoveredNativeGateSamples(proof),motors.map(({gateId})=>({nativeGate:{gateId,worldBoundary:boundary},gateElapsed:epoch+age})));
  const second=await render(3);assert(!(second instanceof Error),second?.message);
  assert.deepEqual(await f.authority.checkHeldDraw(30,hold,route),proof);
  await f.attachRecoveredResources(draw);attached=true;
  assert(f.authority.resumeNativeIntentProduction(hold));
  const resumed=f.advance(.05);
  assert(resumed.elapsed>at);
  assert.equal(resumed.workers[0].id,worker.id);
  assert.deepEqual(resumed.ledger,state.ledger);
 }finally{
  if(!attached){await draw?.host.dispose();draw?.client.dispose();ports.port1.close();ports.port2.close();}
  await f.close();
 }
}

test('a paid fixed passage in Savanna preserves Farm and Home crossings after Continue',async()=>{
 const initial=source(),active=initial.workers[0].id;
 const options=gateWorld;
 const gate={kind:'wall',gate:true,material:'adobe',x:62,z:0,yaw:Math.PI/2};
 const [entrance]=gatePortalPoints(gate);
 gate.z-=entrance.z;
 const buy={kind:'placeStructure',id:'savanna-paid-fixed-passage',structure:gate};
 const programs=f=>f.records.filter(row=>row.committed&&['farm-arrival','home-route'].includes(row.kind));
 const nodeOnPassage=row=>{
  const points=Array.from(row.resources.points);
  return points.some((x,i)=>i%2===0&&x===gate.x&&Math.abs(points[i+1])<.01);
 };
 const facts=new Set(['AnimalLogicalHit','CropDestroyed','StructureHit','RaidEnded']);
 async function finish(f){
  const events=[];
  for(let turn=0;turn<1500;turn++){
   const result=await stepGateWorld(f),current=JSON.parse(result.snapshot);
   events.push(...result.events.filter(event=>facts.has(event.type)));
   if(events.some(event=>event.type==='RaidEnded')&&current.workers[0].nativeRouteAdmission==='native-idle'){
    assert.equal(current.workers[0].id,active);
    assert.equal(current.workers[0].hits,0);
    assert.deepEqual(f.faults,[]);
    const [farm,home,returned]=programs(f);
    assert.equal(farm.resources.bodyId,home.resources.bodyId);
    assert.notEqual(returned.resources.bodyId,home.resources.bodyId);
    assert(nodeOnPassage(home)&&nodeOnPassage(returned));
    assert.deepEqual([farm,home,returned].map(row=>row.resources.gates),[[],[],[]]);
    return {elapsed:current.elapsed,ledger:current.ledger,events};
   }
  }
  assert.fail('The returning worker must reach native Idle');
 }
 const live=await nativeProductionAuthority(initial,options);
 let saved,expected,owner,ids;
 try{
  await untilProduction(live,()=>programs(live).length===1);
  assert(nodeOnPassage(programs(live)[0]));
  // The west post drops 1.126 m below the threshold on this hillside.
  const uneven={...gate,material:'empalizada',x:114,z:-32,yaw:0};
  const unsupported={kind:'placeStructure',id:'savanna-unsupported-moving-gate',
   structure:uneven};
  const before=live.snapshot();
  const established=programs(live)[0];
  const rejected=await gateConstruction(live,unsupported);
  const after=live.snapshot();
  assert.equal(rejected.value,false);
  assert.match(rejected.rejection,/apoyo/);
  assert.equal(rejected.elapsed,before.elapsed);
  assert.equal(rejected.nativeWorldResources,undefined);
  assert.deepEqual(after.ledger,before.ledger);
  assert.deepEqual(after.structures,before.structures);
  assert.deepEqual(after.workers,before.workers);
  assert.equal(after.nextId,before.nextId);
  assert.deepEqual(live.records,[established]);
  const placed=await gateConstruction(live,buy);
  assert.equal(placed.value,true,placed.rejection);
  const acquired=placed.nativeWorldResources[0].nativeBarrierAdditionBinding;
  owner=acquired.reference.additions[0];ids=acquired.nativeIds;
  assert.equal(new Set(ids).size,3);
  const installed=live.snapshot().structures.find(row=>row.id===owner.entityId);
  assert.deepEqual(fixedGateProxies(installed),owner.proxies);
  assert.equal(installed.gateOpen,undefined);
  assert.deepEqual(live.snapshot().ledger.entries[buy.id],{n:'-35',d:'1'});
  for(let i=0;i<30&&!saved;i++){
   const result=await stepGateWorld(live),current=JSON.parse(result.snapshot),[worker]=current.workers;
   if(worker.x<=gate.x||worker.nativeRouteAdmission!=='native-farm-arrival'||current.raid)continue;
   const snap=await live.command({kind:'snapshot',visualTerrain:true,nativeAuthorityCheckpoint:true});
   const disk=prepareWorkerCheckpoint(snap,{slotId:initial.slotId,policy:{nativeAuthority:true},savedAt:1});
   assert(disk.saved);saved=serialize(disk.state);
  }
  assert(saved);
  expected=await finish(live);
 }finally{await live.close();}

 const catalog=JSON.parse(readFileSync(new URL('../public/content/villages.json',import.meta.url),'utf8'));
 const disk=deserialize(saved),checkpoint=prepareSavedWorkerCheckpoint(saved,catalog,{normalizeForStart:true});
 assert(canRestoreWorkerOnly(disk,{loaded:true,earlyNative:true,earlyGpu:true,noWebgl:true,cameraTerrain:true}));
 assert.deepEqual(checkpoint.initial.nativeBootstrap.wallOwners.find(row=>row.entityId===owner.entityId)?.ids,ids);
 const cold=await nativeProductionAuthority(deserialize(checkpoint.initial.snapshot),{...options,...checkpoint.initial});
 try{
  await untilProduction(cold,()=>programs(cold).length===1);
  const draw=cold.host.inspect().nativeRouteFrame;
  assert.equal(draw.clockElapsed,disk.elapsed);
  assert.equal(draw.bindings.find(row=>row.nativeFarmArrival).relativeTime,0);
  assert(draw.bindings.every(row=>!row.nativeGate));
  assert.deepEqual(cold.snapshot().structures.find(row=>row.id===owner.entityId),disk.structures.find(row=>row.id===owner.entityId));
  const actual=await finish(cold);
  assert.deepEqual(actual,expected);
 }finally{await cold.close();}
});

for(const offset of [0,4])test(`paid Savanna Zarzas and Palisade carry the same Farm and Home corridors through Continue (${offset?'off route':'both reserved'})`,async()=>{
 const initial=source();initial.dayPlan.at=initial.time+12;
 const options={...gateWorld,drawFarmGate:true},planes=[['zarzas',64,10,0],['empalizada',62,20,offset]];
 let saved;
 async function finish(f,capture=false){
  let prior=f.snapshot().workers[0];
  const crossings=[],events=[];
  for(let turn=0;turn<1500;turn++){
   await untilProduction(f,()=>f.authority.nativeIntentProductionStatus().phase==='idle');
   const result=await stepGateWorld(f),state=JSON.parse(result.snapshot),[worker]=state.workers;
   events.push(...result.events.filter(event=>['RaidSpawned','AnimalLogicalHit','RaidEnded'].includes(event.type)));
   const gates=planes.map(([material])=>state.structures.find(gate=>gate.gate&&gate.material===material));
   const [far,near]=gates;
   if(offset)assert.equal(near.gateOpen,0);
   for(const gate of gates)if(prior.x<gate.x&&worker.x>=gate.x||prior.x>gate.x&&worker.x<=gate.x){
    const z=prior.z+(worker.z-prior.z)*(gate.x-prior.x)/(worker.x-prior.x);
    if(offset&&gate===near){assert(Math.abs(z-gatePortalPoints(gate)[0].z)>2);continue;}
    assert(Math.abs(z-gatePortalPoints(gate)[0].z)<.12);
    assert.equal(gate.gateOpen,1);
    crossings.push({x:gate.x,at:state.elapsed,admission:worker.nativeRouteAdmission});
   }
   prior=worker;
   const [opening,closed]=offset?[far,near]:[near,far];
   if(capture&&!saved&&worker.nativeRouteAdmission==='native-farm-arrival'&&closed.gateOpen===0&&opening.gateOpen>.2&&opening.gateOpen<.65){
    const snapshot=await f.command({kind:'snapshot',visualTerrain:true,nativeAuthorityCheckpoint:true});
    const disk=prepareWorkerCheckpoint(snapshot,{slotId:initial.slotId,policy:{nativeAuthority:true},savedAt:1});
    assert(disk.saved);
    const cut=disk.state.workerNativeAuthorityCheckpoint.civilFarmGate;
    assert.equal(cut?.at,state.elapsed);
    assert.deepEqual(cut.gates,gates.map(gate=>({id:gate.id,opening:gate.gateOpen})));
    assert.deepEqual(cut.program.motors.map(row=>row.gateId),(offset?[far]:[near,far]).map(row=>Number(row.id.slice(10))));
    saved=serialize(disk.state);
   }
   if(events.some(event=>event.type==='RaidEnded')&&worker.nativeRouteAdmission==='native-idle'){
    const outward=(offset?[far]:[near,far]).map(row=>Number(row.id.slice(10))),inward=outward.slice().reverse();
    const routes=f.records.filter(row=>row.committed&&['home-route','farm-arrival'].includes(row.kind)&&row.resources.gates.length);
    assert.deepEqual(routes.map(row=>[row.kind,row.resources.bodyId,row.resources.gates.map(gate=>gate.gateId)]),
     [['farm-arrival',1,outward],['home-route',1,inward],['farm-arrival',3,outward]]);
    const across=offset?[64]:[62,64];
    assert.deepEqual(crossings.map(row=>[row.x,row.admission]),[...across.map(x=>[x,'native-farm-arrival']),
     ...across.slice().reverse().map(x=>[x,'native-home']),...across.map(x=>[x,'native-farm-arrival'])]);
    assert.deepEqual(events.filter(event=>event.type==='AnimalLogicalHit').map(event=>event.targetId),['plant-5','plant-7']);
    assert.equal(worker.id,initial.workers[0].id);
    assert.equal(worker.hits,0);
    assert.deepEqual(f.faults,[]);
    return {elapsed:state.elapsed,ledger:state.ledger,events,crossings};
   }
  }
  assert.fail('The worker must return through the reserved gates and reach Idle');
 }
 const live=await nativeProductionAuthority(initial,options);
 let expected;
 try{
  await untilProduction(live,()=>live.records.some(row=>row.kind==='farm-arrival'&&row.committed));
  for(const [a,b] of [[-12,-2],[2,12]]){
   const flank=await gateConstruction(live,{kind:'buildWallChain',id:`two-motors-flank-${a}`,material:'zarzas',
    points:[[64,a],[64,b]],options:{smooth:false,snap:false}});
   assert.equal(flank.value,true,flank.rejection);
  }
  for(const [material,x,cost,z] of planes){
   const structure={kind:'wall',gate:true,material,x,z:0,yaw:Math.PI/2};structure.z=z-gatePortalPoints(structure)[0].z;
   const id=`two-motors-${material}`,placed=await gateConstruction(live,{kind:'placeStructure',id,structure});
   assert.equal(placed.value,true,placed.rejection);
   assert.deepEqual(live.snapshot().ledger.entries[id],{n:String(-cost),d:'1'});
  }
  expected=await finish(live,true);
  assert(saved);
 }finally{await live.close();}

 const disk=deserialize(saved),catalog=JSON.parse(readFileSync(new URL('../public/content/villages.json',import.meta.url),'utf8'));
 assert(canRestoreWorkerOnly(disk,{loaded:true,earlyNative:true,earlyGpu:true,noWebgl:true,cameraTerrain:true}));
 if(!offset){
  const missing=JSON.parse(saved),cut=missing.workerNativeAuthorityCheckpoint.civilFarmGate;
  const closed=cut.gates.find(gate=>gate.opening===0),id=Number(closed.id.slice(10));
  cut.program.motors=cut.program.motors.filter(motor=>motor.gateId!==id);
  const {initial:wrong}=prepareSavedWorkerCheckpoint(serialize(missing),catalog,{normalizeForStart:true});
  const rejected=await nativeProductionAuthority(deserialize(wrong.snapshot),{...options,...wrong});
  try{
   await assert.rejects(untilProduction(rejected,()=>rejected.records.some(row=>row.kind==='farm-arrival'&&row.committed)),
    /Saved Farm gate program differs from its reconstructed corridor/);
   assert(!rejected.records.some(row=>row.kind==='farm-arrival'&&row.committed));
   assert.throws(()=>rejected.snapshot(),/Native intent production failed/);
  }finally{await rejected.close();}
 }
 const {initial:checkpoint}=prepareSavedWorkerCheckpoint(saved,catalog,{normalizeForStart:true});
 const cold=await nativeProductionAuthority(deserialize(checkpoint.snapshot),{...options,...checkpoint});
 try{
  await untilProduction(cold,()=>cold.records.some(row=>row.kind==='farm-arrival'&&row.committed));
  const frame=cold.host.inspect().nativeRouteFrame;
  assert.equal(frame.clockElapsed,disk.elapsed);
  assert.equal(frame.bindings.find(row=>row.nativeFarmArrival).relativeTime,0);
  assert.deepEqual(frame.bindings.filter(row=>row.nativeGate).map(row=>row.nativeGate.gateId).sort((a,b)=>a-b),
   disk.workerNativeAuthorityCheckpoint.civilFarmGate.program.motors.map(row=>row.gateId).sort((a,b)=>a-b));
  assert.deepEqual(cold.snapshot().structures.filter(row=>row.gate),disk.structures.filter(row=>row.gate));
  assert.deepEqual(await finish(cold),expected);
 }finally{await cold.close();}
 await checkRestoredFarmGateRecovery(checkpoint,options);
});

for(const raidDelay of [4,12])test(`paid Savanna flight with all gates off route keeps the Farm birth through ${raidDelay===4?'active Home18':'Home19'}`,async()=>{
 const initial=source();initial.dayPlan.at=initial.time+raidDelay;
 const options={...gateWorld,drawFarmGate:true};
 let saved;
 async function finish(f,saveInFarm=false){
  const events=[];
  for(let turn=0;turn<1500;turn++){
   await untilProduction(f,()=>f.authority.nativeIntentProductionStatus().phase==='idle');
   const result=await stepGateWorld(f),state=JSON.parse(result.snapshot),[worker]=state.workers;
   const gate=state.structures.find(row=>row.gate);
   assert.equal(gate.gateOpen,0);
   events.push(...result.events.filter(event=>['RaidSpawned','AnimalLogicalHit','RaidEnded'].includes(event.type)));
   if(saveInFarm&&!saved&&state.elapsed>=initial.elapsed+.8&&worker.nativeRouteAdmission==='native-farm-arrival'){
    const snapshot=await f.command({kind:'snapshot',visualTerrain:true,nativeAuthorityCheckpoint:true});
    const disk=prepareWorkerCheckpoint(snapshot,{slotId:initial.slotId,policy:{nativeAuthority:true},savedAt:1});
    assert(disk.saved);
    assert.equal(disk.state.workerNativeAuthorityCheckpoint.civilFarmGate,undefined);
    saved=serialize(disk.state);
   }
   if(events.some(event=>event.type==='RaidEnded')&&worker.nativeRouteAdmission==='native-idle'){
    const acquired=f.records.filter(row=>row.committed),home=acquired.find(row=>row.kind==='home-route');
    const absence=acquired.findIndex(row=>row.kind==='home-arrival');
    const approach=acquired.findIndex(row=>row.kind==='animal-crop-route');
    assert(approach>=0&&absence>=0);
    assert.equal(absence<approach,raidDelay===12);
    assert.equal(home.resources.bodyId,1);
    assert.equal(acquired[approach].acquiredReference.bodyId,2);
    assert(acquired.every(row=>!row.resources.gates?.length));
    assert.equal(f.host.inspect().nativeRouteFrame.bindings.some(row=>row.nativeGate),false);
    const hits=events.filter(event=>event.type==='AnimalLogicalHit');
    assert.deepEqual(hits.map(event=>event.targetId),['plant-5','plant-7']);
    assert.equal(new Set(hits.map(event=>event.attackId)).size,2);
    assert.equal(events.filter(event=>event.type==='RaidEnded').length,1);
    assert.equal(worker.id,initial.workers[0].id);assert.equal(worker.hits,0);
    assert.deepEqual(f.faults,[]);
    return state.ledger;
   }
  }
  assert.fail('The civilian must reach Idle with the gate still closed');
 }

 const live=await nativeProductionAuthority(initial,options);
 let ledger;
 try{
  await untilProduction(live,()=>live.records.some(row=>row.kind==='farm-arrival'&&row.committed));
  for(const [a,b] of [[-12,-2],[2,12]]){
   const flank=await gateConstruction(live,{kind:'buildWallChain',id:`off-route-flank-${a}`,material:'zarzas',
    points:[[64,a],[64,b]],options:{smooth:false,snap:false}});
   assert.equal(flank.value,true,flank.rejection);
  }
  const structure={kind:'wall',gate:true,material:'empalizada',x:62,z:0,yaw:Math.PI/2};
  structure.z=4-gatePortalPoints(structure)[0].z;
  const placed=await gateConstruction(live,{kind:'placeStructure',id:'off-route-palisade',structure});
  assert.equal(placed.value,true,placed.rejection);
  assert.deepEqual(live.snapshot().ledger.entries['off-route-palisade'],{n:'-20',d:'1'});
  ledger=await finish(live,raidDelay===12);
 }finally{await live.close();}

 if(raidDelay===12){
  assert(saved);
  const disk=deserialize(saved),catalog=JSON.parse(readFileSync(new URL('../public/content/villages.json',import.meta.url),'utf8'));
  assert(canRestoreWorkerOnly(disk,{loaded:true,earlyNative:true,earlyGpu:true,noWebgl:true,cameraTerrain:true}));
  const {initial:checkpoint}=prepareSavedWorkerCheckpoint(saved,catalog,{normalizeForStart:true});
  const cold=await nativeProductionAuthority(deserialize(checkpoint.snapshot),{...options,...checkpoint});
  try{
   await untilProduction(cold,()=>cold.records.some(row=>row.kind==='farm-arrival'&&row.committed));
   const frame=cold.host.inspect().nativeRouteFrame,farm=frame.bindings.find(row=>row.nativeFarmArrival);
   assert.equal(frame.clockElapsed,disk.elapsed);assert.equal(farm.relativeTime,0);
   assert.deepEqual([farm.nativeFarmArrival.sourceRequest.pose.x,farm.nativeFarmArrival.sourceRequest.pose.z],
    [disk.workers[0].x,disk.workers[0].z]);
   assert(frame.bindings.every(row=>!row.nativeGate));
   assert.deepEqual(await finish(cold),ledger);
  }finally{await cold.close();}
 }
});

async function checkSavannaGateNight(f,workerId,material){
 const raidEvents=[];
 const center=f.snapshot().structures[0];
 let state,spawn,ended,walls;
 for(let turn=0;turn<1500;turn++){
  await untilProduction(f,()=>f.authority.nativeIntentProductionStatus().phase==='idle');
  const result=await stepGateWorld(f,true,16);
  state=JSON.parse(result.snapshot);
  const birth=result.events.find(event=>event.type==='RaidSpawned'&&event.raidFacts.daytime===false);
  if(birth||spawn)raidEvents.push(...result.events);
  if(birth){
   assert(!spawn);
   spawn=birth;
   walls=state.structures.slice(1);
   const gate=walls.find(wall=>wall.gate);
   assert.equal(gate?.material,material);
   assert.equal(gate.gateOpen,0);
   assert.deepEqual(birth.raidFacts.actors.map(actor=>[actor.species,actor.hitsRemaining]),[['hyena',3]]);
   assert.equal(state.workers[0].id,workerId);
   assert.equal(state.workers[0].status,'home');
   assert(nativeCenterAttackCohort(state));
   const invalid=state.structures.map(wall=>wall.gate?{...wall,gateOpen:.25}:wall);
   assert(!nativeCenterAttackCohort({...state,structures:invalid}));
  }
  if(spawn)assert.deepEqual(state.structures.slice(1),walls);
  const departure=spawn&&result.events.find(event=>event.type==='RaidEnded');
  if(departure){assert(!ended);ended=departure;assert.equal(state.workers[0].hits,0);}
  if(state.day===3)break;
  }
 assert.equal(state.day,3);
 assert.equal(state.result,null);
 assert(ended&&spawn&&ended.simulationTime>spawn.simulationTime);
 const hits=raidEvents.filter(event=>event.type==='AnimalLogicalHit');
 assert.deepEqual(hits.map(event=>event.targetId),[center.id,center.id,center.id]);
 const nightPrograms=f.records.filter(row=>row.kind.startsWith('animal-crop-')&&row.committed&&
 row.acquiredReference.worldBoundary.effectiveTime>=spawn.simulationTime);
 const strikeIds=nightPrograms.filter(row=>row.kind==='animal-crop-strike').map(row=>`attack-${row.cropBinding.attackId}`);
 assert.equal(new Set(strikeIds).size,3);
 assert.deepEqual(hits.map(event=>event.attackId),strikeIds);
 const programs=nightPrograms.map(row=>row.acquiredReference);
 assert.deepEqual(programs.map(route=>[route.kind,route.purpose]),[
 [26,'center'],[27,'center'],[26,'center'],[27,'center'],[26,'center'],[27,'center'],[26,'retreat']]);
 assert.equal(new Set(programs.map(route=>route.bodyId)).size,1);
 assert.deepEqual(raidEvents.filter(event=>event.type==='StructureHit').map(event=>event.structureHit.hp),[555,530,505]);
 assert.equal(state.structures[0].hp,505);
 assert.equal(state.raid,null);
 assert.deepEqual(f.faults,[]);
}

test('a sheltered Savanna worker and the closed Palisade carry the next ordinary night through dawn',async()=>{
 const raw=gunzipSync(readFileSync(new URL('./fixtures/sabana712-palisade-before-second-night.json.gz',import.meta.url))).toString();
 const disk=deserialize(raw),catalog=JSON.parse(readFileSync(new URL('../public/content/villages.json',import.meta.url),'utf8'));
 const {initial}=prepareSavedWorkerCheckpoint(raw,catalog,{normalizeForStart:true});
 const f=await nativeProductionAuthority(deserialize(initial.snapshot),{...gateWorld,...initial,drawFarmGate:true});
 try{await checkSavannaGateNight(f,disk.workers[0].id,'empalizada');}
 finally{await f.close();}
});

for(const [material,cost,gap] of [['empalizada',20,2],['reforzado',55,3],['zarzas',10,2]])
test(`a paid Savanna ${material} opens for Farm, Home and the civilian return through Continue`,async()=>{
 const initial=source();initial.dayPlan.at=initial.time+8;
 const options={...gateWorld,drawFarmGate:true};
 const gate={kind:'wall',gate:true,material,x:64,z:0,yaw:Math.PI/2};
 gate.z-=gatePortalPoints(gate)[0].z;
 const buy={kind:'placeStructure',id:`savanna-paid-${material}`,structure:gate};
 const track=new Set(['AnimalLogicalHit','CropDestroyed','RaidEnded']);
 let saved,owner;
 const gateIn=state=>state.structures.find(row=>row.id===owner);
 const pose=({x,z,heading,walkPhase,runPhase,carryPhase})=>[x,z,heading,walkPhase,runPhase,carryPhase];
 async function finish(f,{capture=false,lateStop=null}={}){
  const crossings=[],events=[];
  let prior=f.snapshot().workers[0];
  for(let turn=0;turn<1500;turn++){
   // Compare the same readiness order across the continuous and cold runs.
   if(!lateStop||lateStop.released)await untilProduction(f,()=>f.authority.nativeIntentProductionStatus().phase==='idle');
   const result=await stepGateWorld(f),state=JSON.parse(result.snapshot),[worker]=state.workers,motor=gateIn(state);
   events.push(...result.events.filter(event=>track.has(event.type)));
   const plane=gate.x;
   if(prior.x<plane&&worker.x>=plane||prior.x>plane&&worker.x<=plane){
    const z=prior.z+(worker.z-prior.z)*(plane-prior.x)/(worker.x-prior.x);
    assert(Math.abs(z-gate.z)<.12);
    assert.equal(motor.gateOpen,1);
    crossings.push({admission:worker.nativeRouteAdmission,at:state.elapsed});
   }
   prior=worker;
   if(lateStop&&!lateStop.released&&state.elapsed>=lateStop.at-1e-9){
    assert(lateStop.record);
    assert.equal(worker.nativeRouteAdmission,'pending-farm-flight-stop');
    assert(state.elapsed-lateStop.record.resources.worldBoundary.effectiveTime>3);
    assert.equal(state.raid.animals[0].z,16.81428571428572);
    assert(!f.records.some(row=>row.kind==='animal-crop-route'||row.kind==='home-route'));
    lateStop.released=true;
    lateStop.release();
   }
   if(capture&&!saved&&worker.nativeRouteAdmission==='native-farm-arrival'&&motor.gateOpen>=.2&&motor.gateOpen<=.65){
    const snap=await f.command({kind:'snapshot',visualTerrain:true,nativeAuthorityCheckpoint:true});
    const disk=prepareWorkerCheckpoint(snap,{slotId:initial.slotId,policy:{nativeAuthority:true},savedAt:1});
    assert(disk.saved);
    const cut=disk.state.workerNativeAuthorityCheckpoint.civilFarmGate;
    assert.equal(cut?.at,state.elapsed);
    assert.deepEqual(cut.gates,[{id:owner,opening:motor.gateOpen}]);
    saved=serialize(disk.state);
   }
   if(events.some(event=>event.type==='RaidEnded')&&worker.nativeRouteAdmission==='native-idle'){
    assert.equal(worker.id,initial.workers[0].id);
    assert.equal(worker.hits,0);
    assert.deepEqual(f.faults,[]);
    assert.deepEqual(crossings.map(row=>row.admission),['native-farm-arrival','native-home','native-farm-arrival']);
    assert.deepEqual(events.filter(event=>event.type==='AnimalLogicalHit').map(event=>event.targetId),['plant-5','plant-7']);
    const gateId=Number(owner.split('-').at(-1));
    const reserved=f.records.filter(row=>row.committed&&['farm-arrival','home-route'].includes(row.kind)&&
     row.resources.gates.some(gate=>gate.gateId===gateId));
    assert.deepEqual(reserved.map(row=>[row.kind,row.resources.bodyId]),[['farm-arrival',1],['home-route',1],['farm-arrival',3]]);
    return {elapsed:state.elapsed,ledger:state.ledger,events,crossings};
   }
  }
  assert.fail('The returning worker must reach native Idle');
 }

 const live=await nativeProductionAuthority(initial,options);
 let expected;
 try{
  await untilProduction(live,()=>live.records.some(row=>row.kind==='farm-arrival'&&row.committed));
  const uneven={...gate,x:114,z:-32,yaw:0};
  const before=live.snapshot();
  const rejected=await gateConstruction(live,{kind:'placeStructure',id:`savanna-uneven-${material}`,structure:uneven});
  assert.equal(rejected.value,false);
  assert.match(rejected.rejection,/apoyo/);
  const after=live.snapshot();
  for(const key of ['elapsed','structures','workers','ledger','nextId'])assert.deepEqual(after[key],before[key]);
  for(const [a,b] of [[-12,-gap],[gap,12]]){
   const flank=await gateConstruction(live,{kind:'buildWallChain',id:`savanna-${material}-flank-${a}`,material:'zarzas',
    points:[[gate.x,a],[gate.x,b]],options:{smooth:false,snap:false}});
   assert.equal(flank.value,true,flank.rejection);
  }
  const placed=await gateConstruction(live,buy);
  assert.equal(placed.value,true,placed.rejection);
  owner=live.snapshot().structures.find(row=>row.gate)?.id;
  assert(owner);
  assert.deepEqual(live.snapshot().ledger.entries[buy.id],{n:String(-cost),d:'1'});
  expected=await finish(live,{capture:true});
  assert(saved);
 }finally{await live.close();}

 const disk=deserialize(saved),catalog=JSON.parse(readFileSync(new URL('../public/content/villages.json',import.meta.url),'utf8'));
 if(material==='reforzado')for(const [edit,expected] of [
  [cut=>cut.pose.x+=.1,/saved worker pose/],
  [cut=>cut.gates[0].opening=0,/saved worker or enclosure/],
  [cut=>cut.program.motors[0].gateId+=1,/saved Farm stop program/],
 ]){
  const invalid=JSON.parse(saved);
  edit(invalid.workerNativeAuthorityCheckpoint.civilFarmGate);
  assert.throws(()=>savedNativeAuthorityOptions(JSON.stringify(invalid)),expected);
 }
 assert(canRestoreWorkerOnly(disk,{loaded:true,earlyNative:true,earlyGpu:true,noWebgl:true,cameraTerrain:true}));
 const {initial:checkpoint}=prepareSavedWorkerCheckpoint(saved,catalog,{normalizeForStart:true});
 const cold=await nativeProductionAuthority(deserialize(checkpoint.snapshot),{...options,...checkpoint});
 try{
  await untilProduction(cold,()=>cold.records.some(row=>row.kind==='farm-arrival'&&row.committed));
  const frame=cold.host.inspect().nativeRouteFrame;
  assert.equal(frame.clockElapsed,disk.elapsed);
  assert.equal(frame.bindings.find(row=>row.nativeFarmArrival).relativeTime,0);
  assert.equal(frame.bindings.find(row=>row.nativeFarmArrival).nativeFarmArrival.sourceProgram.startTime,
   disk.workerNativeAuthorityCheckpoint.civilFarmGate.program.startTime);
  assert.deepEqual(frame.bindings.filter(row=>row.nativeGate).map(row=>row.nativeGate.gateId),[Number(owner.split('-').at(-1))]);
  assert.deepEqual(gateIn(cold.snapshot()),gateIn(disk));
  assert.deepEqual(pose(cold.snapshot().workers[0]),pose(disk.workers[0]));
  assert.deepEqual(await finish(cold),expected);
  if(material!=='empalizada')await checkSavannaGateNight(cold,disk.workers[0].id,material);
 }finally{await cold.close();}

 if(material!=='empalizada')await checkRestoredFarmGateRecovery(checkpoint,options);

 if(material==='zarzas'){
  const lateStop={at:initial.elapsed-initial.time+12,released:false};
  const hold=new Promise(resolve=>{lateStop.release=resolve;});
  const late=await nativeProductionAuthority(deserialize(checkpoint.snapshot),{...options,...checkpoint,
   async onReady(record){if(record.kind==='farm-arrival-stop'&&!lateStop.record){lateStop.record=record;await hold;}}});
  try{
   await untilProduction(late,()=>late.records.some(row=>row.kind==='farm-arrival'&&row.committed));
   const view={...options.navigationView,eye:{x:83,z:13.71428571428572}};
   late.command({kind:'setNavigationView',view});
   await finish(late,{lateStop});
   assert(lateStop.record.aborted);
   const acquired=late.records.filter(row=>row.committed).map(row=>row.kind);
   assert.deepEqual(acquired.slice(0,5),['farm-arrival','farm-arrival-stop','home-route','home-arrival','animal-crop-route']);
  }finally{lateStop.release();await late.close();}
 }
});

for(const mode of ['the worker evacuation and return','the ruin','a cold reload after Home19','a cold reload during a strike',
  'a cold reload during Retreat','a cold reload with foreign refuge sequence','a cold reload during crop approach',
  'a cold reload during crop strike','a cold reload during crop Retreat','a cold reload during crop READY'])test(`a daytime Savanna raid keeps its native body through ${mode}`, async () => {
  const collapses=mode==='the ruin',reload=mode.startsWith('a cold reload');
  const foreign=mode.endsWith('foreign refuge sequence');
  const crop=mode.includes('during crop');
  const pendingCrop=mode.endsWith('crop READY');
  const state=source();
  if(!crop)state.plants=[];
  if(collapses)state.structures[0].hp=146;
  const acquired=[];
  let retainedHome,releaseHome,heldCrop,releaseCrop;
  const hold=new Promise(resolve=>{releaseHome=resolve;});
  const cropHold=new Promise(resolve=>{releaseCrop=resolve;});
  const onCommit=(record,data)=>acquired.push({kind:record.kind,data});
  let f=await nativeProductionAuthority(state,{nativeWorkerLifecycle:true,chunkKeys,
    onCommit,
    async onReady(record){if(record.kind==='home-route'&&!retainedHome){retainedHome=record;await hold;}},
  });
  const worker=state.workers[0],center=state.structures[0];
  const step=async()=>{
    let result=f.command({kind:'advance',seconds:.05,steps:2,nightFastForward:false});
    if(result instanceof Promise){
      let settled,error;
      result.then(value=>{settled=value;},reason=>{error=reason;});
      for(let i=0;i<1000&&!settled&&!error;i++)await f.present();
      if(error)throw error;
      assert(settled,'expected the center ruin to finish its reserved substep');
      result=settled;
    }
    for(const key of result.residency.missing){const [cx,cz]=key.split(',').map(Number);f.command({kind:'addChunk',cx,cz});}
    await f.present();
    if(!foreign||!f.host.inspect().failed)assert.deepEqual(f.faults,[]);
    return JSON.parse(result.snapshot);
  };
  try{
    await untilProduction(f,()=>acquired.some(row=>row.kind==='farm-arrival'));
    f.command({kind:'setNavigationView',view:{bounds:[24,-72,168,72],eye:{x:83,z:24},target:{x:83,z:0}}});
    let current;
    for(let i=0;i<70&&!current?.raid;i++)current=await step();
    const [animal]=current.raid.animals;
    const spawn=current.events.findLast(e=>e.type==='RaidSpawned');
    assert.equal(animal.targetId,crop?'plant-5':center.id);
    await untilProduction(f,()=>{f.snapshot();return retainedHome;});
    const pendingHome=f.command({kind:'snapshot',nativeAuthorityCheckpoint:true});
    // Crop may acquire first. This cut is before its first Game projection.
    if(crop)assert.equal(pendingHome.saveAvailable,false);
    else{
      assert.equal(pendingHome.saveAvailable,true);
      assert.equal(pendingHome.nativeAuthorityCheckpoint.raidFlight.homePending,true);
    }
    for(let i=0;i<3;i++){
      const waiting=await step();
      assert.equal(waiting.structures[0].hp,center.hp);
      assert.ok(!acquired.some(row=>row.kind==='home-route'));
      if(!crop){
        assert.deepEqual([waiting.raid.animals[0].x,waiting.raid.animals[0].z],[animal.x,animal.z]);
        assert.ok(!acquired.some(row=>row.kind.startsWith('animal-crop-')));
      }
    }
    releaseHome();
    let seenPair=false,checkedRefuge=false,oldEpoch,restoredAbsence;
    for(let i=0;i<1600;i++){
      current=await step();
      const bindings=f.host.inspect().nativeRouteFrame?.bindings??[];
      if(bindings.some(b=>b.nativeHome)&&bindings.some(b=>b.nativeAnimalCrop&&
          (crop?!b.nativeAnimalCrop.purpose:b.nativeAnimalCrop.purpose==='center')))seenPair=true;
      const phase=current.raid?.animals[0]?.status;
      if(!checkedRefuge&&current.raid&&acquired.some(row=>row.kind==='home-arrival')&&
          (!mode.endsWith('strike')||phase==='attacking')&&(!mode.endsWith('Retreat')||phase==='retreating')){
        const saving=f.command({kind:'snapshot',nativeAuthorityCheckpoint:true});
        assert.equal(saving.saveAvailable,true);
        const disk=prepareWorkerCheckpoint(saving,{slotId:state.slotId,policy:{nativeAuthority:true},savedAt:0});
        assert(disk.saved);
        assert.equal(disk.state.workerNativeAuthorityCheckpoint.refugeReturn.actorId,21);
        if(reload){
          const tampered=structuredClone(disk.state);
          tampered.workers[0].walkPhase+=.1;
          assert.throws(()=>savedNativeAuthorityOptions(serialize(tampered)),/refuge return/i);
          oldEpoch=acquired.find(row=>row.kind==='home-arrival').data.nativeHomeArrivalBinding.reference.worldBoundary.authorityEpoch;
          await f.close();
          f=await nativeProductionAuthority(disk.state,{...savedNativeAuthorityOptions(serialize(disk.state)),onCommit,attach:false,
            async onReady(record){if(pendingCrop&&record.kind==='animal-crop-route'&&!heldCrop){heldCrop=record;await cropHold;}}});
          const post=f.controlPort.postMessage;
          f.controlPort.postMessage=event=>{
            if(event.restoredRefugeReturn)restoredAbsence=event.restoredRefugeReturn;
            if(foreign&&event.farmArrivalRequest?.version===2)
              event={...event,farmArrivalRequest:{...event.farmArrivalRequest,refugeSequence:event.farmArrivalRequest.refugeSequence+1}};
            post(event);
          };
          await f.attach();
          current=f.snapshot();
          assert.deepEqual(current.workers,disk.state.workers);
          assert(restoredAbsence);
          assert.equal(restoredAbsence.actorId,21);
          assert.notEqual(restoredAbsence.authorityEpoch,oldEpoch);
          if(pendingCrop)await untilProduction(f,()=>heldCrop?.packet);
          const again=f.command({kind:'snapshot',nativeAuthorityCheckpoint:true});
          assert.equal(again.saveAvailable,true);
          assert.deepEqual(again.nativeAuthorityCheckpoint.refugeReturn,disk.state.workerNativeAuthorityCheckpoint.refugeReturn);
          if(pendingCrop){
            const pending=JSON.parse(again.snapshot).raid.animals[0];
            assert(!heldCrop.committed&&pending.path.length>1);
            const {reference}=heldCrop.resources;
            assert.deepEqual(pending.path.at(-1),{x:Math.fround(pending.approach.x),z:Math.fround(pending.approach.z)});
            assert.equal(reference.actorId,restoredAbsence.animalId);
            releaseCrop();
          }
        }
        checkedRefuge=true;
      }
      if(foreign&&f.host.inspect().failed){
        assert.match(f.host.inspect().errors.join('\n'),/Civil Farm request lacks its acquired Home absence/);
        assert.equal(acquired.filter(row=>row.kind==='farm-arrival').length,1);
        return;
      }
      if(!current.raid&&(collapses||current.workers[0].nativeRouteAdmission==='native-idle'))break;
    }
    assert(seenPair,'expected the attack and refuge clocks in the same submitted packet');
    assert(!foreign,'expected Draw to reject the foreign absence');
    assert(checkedRefuge,'expected the saved live raid after Home19');
    const hits=current.events.filter(e=>e.type==='AnimalLogicalHit'&&e.simulationTime>=spawn.simulationTime);
    const strikes=acquired.filter(row=>row.kind==='animal-crop-strike').map(({data})=>data.nativeAnimalCropStrikeBinding);
    assert.equal(hits.length,collapses?1:animal.hitsRemaining);
    assert.equal(new Set(hits.map(e=>e.attackId)).size,hits.length);
    assert.deepEqual(hits.map(e=>e.targetId),crop?['plant-5','plant-7']:hits.map(()=>center.id));
    if(crop){
      assert.deepEqual(current.events.filter(e=>e.type==='CropDestroyed'&&e.simulationTime>=spawn.simulationTime).map(e=>e.targetId),['plant-5','plant-7']);
      assert(current.plants.every(plant=>!plant.alive));
    }
    assert.deepEqual(hits.map(e=>e.attackId),[...new Set(strikes.map(strike=>'attack-'+strike.attackId))]);
    assert.deepEqual(current.events.filter(e=>e.type==='StructureHit'&&e.animalId===animal.id).map(e=>e.structureHit.hp),crop?[]:collapses?[126]:[560,540]);
    assert.equal(current.events.filter(e=>e.type==='RaidEnded'&&e.simulationTime>=spawn.simulationTime).length,1);
    assert.deepEqual(current.ledger,state.ledger);
    const [returned]=current.workers;
    assert.equal(returned.id,worker.id);
    assert.equal(returned.personId,worker.personId);
    assert.equal(returned.hits,0);
    const programs=acquired.filter(row=>row.kind.startsWith('animal-crop-')).map(({data})=>
      data.nativeAnimalCropRouteBinding??data.nativeAnimalCropStrikeBinding);
    for(const epoch of new Set(programs.map(({reference})=>reference.worldBoundary.authorityEpoch)))
      assert.equal(new Set(programs.filter(({reference})=>reference.worldBoundary.authorityEpoch===epoch).map(({reference})=>reference.bodyId)).size,1);
    assert.equal(programs[0].reference.purpose,crop?undefined:'center');
    assert.equal(programs.at(-1).reference.purpose,'retreat');
    const farm=acquired.filter(row=>row.kind==='farm-arrival');
    if(collapses){
      const ruin=acquired.find(row=>row.kind==='center-ruin')?.data.nativeCenterRuin;
      assert(ruin,'expected a retained native ruin');
      assert.equal(ruin.prepared.retreat.reference.bodyId,programs[0].reference.bodyId);
      assert.deepEqual(current.events.filter(e=>e.type==='StructureRuined').map(e=>[e.targetId,e.simulationTime]),[[center.id,ruin.acquired.effectiveTime]]);
      assert.equal(current.structures[0].status,'ruined');
      assert.equal(current.result,'defeat');
      assert.equal(returned.status,'home');
      assert.equal(farm.length,1);
      return;
    }
    assert.equal(returned.nativeRouteAdmission,'native-idle');
    assert.equal(f.command({kind:'snapshot',nativeAuthorityCheckpoint:true}).saveAvailable,true);
    assert.equal(farm.length,2);
    const home=acquired.find(row=>row.kind==='home-arrival').data.nativeHomeArrivalBinding;
    assert.equal(farm[0].data.nativeFarmArrivalBinding.reference.bodyId,home.reference.bodyId);
    const returnedFarm=farm[1].data.nativeFarmArrivalBinding.reference;
    if(reload){
      assert.notEqual(returnedFarm.sourceRequest.refugeSequence,home.retiredSequence);
      assert.equal(returnedFarm.sourceRequest.refugeSequence,restoredAbsence.retiredSequence);
      assert.notEqual(returnedFarm.worldBoundary.authorityEpoch,oldEpoch);
    }else{
      assert.equal(returnedFarm.sourceRequest.refugeSequence,home.retiredSequence);
      assert.notEqual(returnedFarm.bodyId,home.reference.bodyId);
    }
  }finally{releaseHome();releaseCrop();await f.close();}
});

for(const [target,paused,pending] of [['center',false],['crops',false],['crops',true],['crops',false,true]])
test(pending?'a public Savanna crop save restores flight while Home is pending':
  `a public Savanna ${target} save rebuilds both moving flight corridors${paused?' while paused':''}`,async()=>{
  const initial=source();
  if(target==='center')initial.plants=[];
  let sourceHome,releaseSource;
  const sourceReady=new Promise(resolve=>{releaseSource=resolve;});
  const live=await nativeProductionAuthority(initial,{nativeWorkerLifecycle:true,chunkKeys,async onReady(record){
    if(pending&&record.kind==='home-route'&&!sourceHome){sourceHome=record;await sourceReady;}
  }});
  let cold,foreign,release,held;
  const commits=new Map();
  const wait=new Promise(resolve=>{release=resolve;});
  const advance=async f=>{
    const result=await f.command({kind:'advance',seconds:.05,steps:1,nightFastForward:false});
    for(const key of result.residency.missing){const [cx,cz]=key.split(',').map(Number);f.command({kind:'addChunk',cx,cz});}
    await f.present();
    assert.deepEqual(f.faults,[]);
    return JSON.parse(result.snapshot);
  };
  const paired=f=>{
    const frame=f.host.inspect().nativeRouteFrame;
    const home=frame?.bindings.find(row=>row.nativeHome?.actorId===21),crop=frame?.bindings.find(row=>row.nativeAnimalCrop?.actorId===22);
    return home&&crop&&{frame,home,crop};
  };
  const poses=state=>{
    const [w]=state.workers,[a]=state.raid.animals;
    return [w.x,w.z,w.heading,w.runPhase,w.walkPhase,w.carryPhase,w.runRemaining,a.x,a.z,a.heading,a.motionPhase];
  };
  try{
    await untilProduction(live,()=>live.records.some(row=>row.kind==='farm-arrival'&&row.committed));
    live.command({kind:'setNavigationView',view:{bounds:[24,-72,168,72],eye:{x:83,z:24},target:{x:83,z:0}}});
    let cut,current;
    for(let i=0;i<145&&!cut;i++){
      current=await advance(live);
      const clocks=paired(live);
      if(pending){
        const frame=live.host.inspect().nativeRouteFrame;
        const crop=frame?.bindings.find(row=>row.nativeAnimalCrop?.actorId===22&&row.relativeTime>0);
        if(sourceHome?.packet&&crop&&current.workers[0].nativeRouteAdmission==='pending-raid-flight-resources')cut={frame,crop};
      }else if(clocks?.home.relativeTime>0&&clocks.crop.relativeTime>0&&current.workers[0].status==='fleeing')cut=clocks;
    }
    assert(cut,'expected the flight cut in Draw');
    if(paused)live.command({kind:'pause',reason:'qa-flight-save'});
    const saving=live.command({kind:'snapshot',nativeAuthorityCheckpoint:true,visualTerrain:true});
    assert(saving.saveAvailable);
    const disk=prepareWorkerCheckpoint(saving,{slotId:initial.slotId,policy:{nativeAuthority:true},savedAt:0});
    assert(disk.saved);
    const marker=disk.state.workerNativeAuthorityCheckpoint.raidFlight;
    const raw=serialize(disk.state),options=savedNativeAuthorityOptions(raw),savedPose=poses(disk.state);
    assert.deepEqual(savedPose,poses(current));
    assert.equal(marker.spawnSequence,(pending?sourceHome.resources:cut.home.nativeHome).sourceRequest.raidSpawnSequence);
    assert(!disk.state.workers[0].nativeRouteAdmission);
    assert.equal(disk.state.raid.animals[0].targetId,target==='center'?'structure-2':'plant-5');
    if(pending){
      assert.equal(marker.homePending,true);
      assert.equal(marker.homePath,undefined);
      assert(marker.animalPose.phase>0);
      releaseSource();
    }else assert.deepEqual(marker.homePath.at(-1),{x:60,z:0});
    const invalid=structuredClone(disk.state);
    invalid.workers[0].runPhase+=.1;
    assert.throws(()=>savedNativeAuthorityOptions(serialize(invalid)),/checkpoint differs from the saved cohort/);
    if(target==='crops'&&!paused&&!pending){
      foreign=await nativeProductionAuthority(disk.state,{...options,attach:false});
      const post=foreign.controlPort.postMessage;
      foreign.controlPort.postMessage=message=>post(message.restoredFlight?
        {...message,restoredFlight:{...message.restoredFlight,raidSpawnSequence:marker.spawnSequence+1}}:message);
      const attaching=foreign.attach().catch(error=>error);
      for(let i=0;i<20&&!foreign.host.inspect().failed;i++)await foreign.present();
      assert.match(foreign.host.inspect().errors.join('\n'),/Invalid restored native flight cohort/);
      assert.equal(foreign.host.inspect().nativeRouteFrame,null);
      await foreign.close();foreign=null;
      assert(await attaching instanceof Error);
    }
    cold=await nativeProductionAuthority(disk.state,{...options,onCommit:(record,data)=>commits.set(record,data),async onReady(record){
      if(!held){held=record;await wait;}
    }});
    await untilProduction(cold,()=>held?.packet);
    assert.equal(held.kind,target==='center'||paused?'home-route':'animal-crop-route');
    assert(!held.committed);
    assert.deepEqual(poses(cold.snapshot()),savedPose);
    for(let i=0;i<3;i++)assert.deepEqual(poses(await advance(cold)),savedPose);
    release();
    if(paused){
      await untilProduction(cold,()=>held.committed);
      assert.deepEqual(poses(cold.snapshot()),savedPose);
      cold.command({kind:'resume',reason:'qa-flight-save'});
    }
    let newCut;
    for(let i=0;i<2200;i++){
      current=await advance(cold);
      newCut??=paired(cold);
      if(!current.raid&&current.workers[0].nativeRouteAdmission==='native-idle')break;
    }
    assert(newCut);
    assert.notEqual(newCut.frame.worldBoundary.authorityEpoch,cut.frame.worldBoundary.authorityEpoch);
    assert.equal(newCut.home.nativeHome.sourceRequest.raidSpawnSequence,marker.spawnSequence);
    assert.equal(newCut.crop.nativeAnimalCrop.targetId,cut.crop.nativeAnimalCrop.targetId);
    const home=commits.get(cold.records.find(row=>row.kind==='home-arrival'&&row.committed)).nativeHomeArrivalBinding;
    const farm=commits.get(cold.records.find(row=>row.kind==='farm-arrival'&&row.committed)).nativeFarmArrivalBinding.reference;
    assert.equal(farm.sourceRequest.refugeSequence,home.retiredSequence);
    assert.notEqual(farm.bodyId,home.reference.bodyId);
    const hits=current.events.filter(e=>e.type==='AnimalLogicalHit'&&e.simulationTime>=disk.elapsed);
    assert.deepEqual(hits.map(e=>e.targetId),target==='center'?['structure-2','structure-2']:['plant-5','plant-7']);
    assert.equal(new Set(hits.map(e=>e.attackId)).size,2);
    assert.equal(current.raid,null);
    assert.equal(current.workers[0].nativeRouteAdmission,'native-idle');
    assert.equal(current.workers[0].personId,marker.personId);
    assert.equal(current.workers[0].hits,0);
    assert.deepEqual(current.ledger,initial.ledger);
  }finally{release();releaseSource();await foreign?.close();await cold?.close();await live.close();}
});

for(const [profile,complete] of [['qualification',false],['qualification',true],['lifecycle',true]])test(`terminal Draw loss requires both Flight Home and crop clocks (${profile}): ${complete}`, async () => {
  const receipts=new Map();
  const nativeWorkerLifecycle=profile==='lifecycle';
  const f=await nativeProductionAuthority(source(),{nativeWorkerLifecycle,qualifyFarmFlee:!nativeWorkerLifecycle,qualifyAnimalCrop:!nativeWorkerLifecycle,chunkKeys,
    onCommit(record,receipt){receipts.set(record.kind,receipt);}});
  const ports=new MessageChannel();
  let replacement;
  try{
    await untilProduction(f,()=>f.records.some(row=>row.kind==='farm-arrival'&&row.committed));
    f.command({kind:'setNavigationView',view:{bounds:[24,-72,168,72],eye:{x:83,z:24},target:{x:83,z:0}}});
    const fields=['nativeHome','nativeAnimalCrop'];
    let original,rows;
    for(let i=0;i<165;i++){
      const step=f.command({kind:'advance',seconds:.05,steps:1,nightFastForward:false});
      for(const key of step.residency?.missing??[]){
        const [cx,cz]=key.split(',').map(Number);
        f.command({kind:'addChunk',cx,cz});
      }
      await f.present();
      original=f.host.inspect().nativeRouteFrame;
      rows=fields.map(field=>original?.bindings.find(row=>row[field]));
      if(rows.every(row=>row?.relativeTime>0))break;
    }
    assert(rows.every(row=>row?.relativeTime>0),'expected two clocks in the last original frame');
    const bindingFields=['nativeHomeRouteBinding','nativeAnimalCropRouteBinding'];
    const originals=['home-route','animal-crop-route'].map((kind,i)=>receipts.get(kind)[bindingFields[i]]);
    assert.notEqual(originals[0].reference.worldBoundary.ticket,originals[1].reference.worldBoundary.ticket);
    const before=f.snapshot();
    f.gpu.device.destroy();
    f.retireResourceEndpoint();
    const receipt=await f.authority.quiesceNativeIntentProduction();
    const retired=await f.authority.flushNativeResourcePreparation({allowRetired:true});
    assert(retired.terminal&&retired.callbacksSettled);
    const route=await f.authority.terminalWorkerRoute();
    assert.deepEqual(route,{version:2,members:[{kind:18,actorId:21},{kind:26,actorId:22}]});
    replacement=await fixture({capabilities:{nativeHomeRouteVersion:1,nativeAnimalCropVersion:1}},
      {intentControl:{port:ports.port2,session:'production-control',recoveryHold:30}});
    const {recoveredWorkerRoute:q}=await f.authority.attachHeldWorkerRoute(ports.port1,'production-control',30,receipt,route);
    assert.deepEqual(q.worldBoundary,original.worldBoundary);
    const at=before.elapsed;
    const ages=q.members.map(({execution,resources},i)=>{
      assert.equal(execution.executedThrough,at);
      assert.deepEqual(resources.presentation.worldBoundary,q.worldBoundary);
      const ref=resources[bindingFields[i]].reference,epoch=ref.worldBoundary.effectiveTime;
      assert.deepEqual(ref,originals[i].reference);
      if(complete||i===0)replacement.client.registerClockBinding(replacement.buffer,{byteOffset:i*4,epoch,semantic:'relative',
        resourceEnd:nativeClockResourceEnd(epoch,ref.endTime),[fields[i]]:ref});
      return floorFloat32(at-epoch);
    });
    await assert.rejects(f.authority.checkHeldDraw(30,receipt,route),/Missing submitted/);
    const submit=replacement.frame(0,{nativeWorldBoundary:q.worldBoundary,
      clock:{version:1,epoch:1,elapsed:at,safeUntil:at,anchorAbsoluteMs:0,paused:true,segments:[]}}).catch(error=>error);
    await flush();await replacement.host.idle();replacement.host.present();
    const rendered=await submit;
    if(!complete){
      assert.match(rendered.message,/Replacement requires its bound worker clock/);
      assert.equal(replacement.host.inspect().nativeRouteFrame,null);
      await assert.rejects(f.authority.checkHeldDraw(30,receipt,route),/Missing submitted|Native GPU fence closed: consumer-retired/);
      assert.equal(f.snapshot().elapsed,at);
      return;
    }
    assert(!(rendered instanceof Error),rendered.message);
    const witness=await f.authority.checkHeldDraw(30,receipt,route);
    assert.deepEqual(witness.members.map(row=>row.relativeTime),ages);
    assert.deepEqual(witness.members.map(row=>row.assignmentSequence),q.members.map(({execution})=>execution.binding.assignmentSequence));
    assert.deepEqual([...new Float32Array(replacement.gpu.buffers[0].data.buffer).subarray(0,2)],ages);
    f.authority.resumeNativeIntentProduction(receipt);
    f.command({kind:'advance',seconds:.05,steps:1,nightFastForward:false});
    const after=f.snapshot();
    assert.equal(after.elapsed,at+.05);
    assert.equal(after.workers[0].nativeRouteAdmission,'native-home');
    assert.notDeepEqual(after.workers.map(({x,z})=>[x,z]),before.workers.map(({x,z})=>[x,z]));
    assert.notDeepEqual(after.raid.animals.map(({x,z})=>[x,z]),before.raid.animals.map(({x,z})=>[x,z]));
    assert.deepEqual(after.raid.reservations,before.raid.reservations);
    assert.deepEqual(f.faults,[]);
  }finally{
    replacement?.client.dispose();
    await replacement?.host.dispose();
    ports.port1.close();ports.port2.close();
    await f.close();
  }
});

for(const [profile,mode] of [['qualification','exact'],['qualification','fractional refuge'],['qualification','foreign refuge'],['qualification','retired clock'],['lifecycle','exact']])test(`terminal Draw loss after Home19 (${profile}): ${mode}`,async()=>{
  const receipts=new Map();
  const initial=source();
  if(mode==='fractional refuge')initial.villages.find(v=>v.id==='village-1').entry.z=.2;
  const nativeWorkerLifecycle=profile==='lifecycle';
  const f=await nativeProductionAuthority(initial,{nativeWorkerLifecycle,qualifyFarmFlee:!nativeWorkerLifecycle,qualifyAnimalCrop:!nativeWorkerLifecycle,chunkKeys,
    onCommit(record,receipt){receipts.set(record.kind,receipt);}});
  const ports=new MessageChannel();
  let replacement;
  try{
    await untilProduction(f,()=>f.records.some(row=>row.kind==='farm-arrival'&&row.committed));
    f.command({kind:'setNavigationView',view:{bounds:[24,-72,168,72],eye:{x:83,z:24},target:{x:83,z:0}}});
    let refuge,original;
    for(let i=0;i<186;i++){
      const step=f.command({kind:'advance',seconds:.05,steps:1,nightFastForward:false});
      for(const key of step.residency?.missing??[]){
        const [cx,cz]=key.split(',').map(Number);
        f.command({kind:'addChunk',cx,cz});
      }
      await f.present();
      refuge=receipts.get('home-arrival')?.nativeHomeArrivalBinding;
      original=f.host.inspect().nativeRouteFrame;
      if(refuge&&original?.worldBoundary.ticket===refuge.reference.worldBoundary.ticket&&
         !original.bindings.some(b=>b.nativeHome)&&original.bindings.some(b=>b.nativeAnimalCrop?.actorId===22))break;
    }
    const proof=receipts.get('animal-crop-route')?.nativeAnimalCropRouteBinding;
    assert(proof&&refuge);
    assert.deepEqual(original.worldBoundary,refuge.reference.worldBoundary);
    assert.notEqual(proof.reference.worldBoundary.ticket,original.worldBoundary.ticket);
    const before=f.snapshot(),at=before.elapsed;
    assert.equal(before.workers[0].status,'home');
    if(mode==='fractional refuge'){
      assert.equal(before.workers[0].z,.2);
      assert.equal(refuge.reference.pose.z,Math.fround(.2));
    }
    f.gpu.device.destroy();
    f.retireResourceEndpoint();
    const hold=await f.authority.quiesceNativeIntentProduction();
    const retired=await f.authority.flushNativeResourcePreparation({allowRetired:true});
    assert(retired.terminal&&retired.callbacksSettled);
    const route=await f.authority.terminalWorkerRoute();
    assert.deepEqual(route,{version:2,refuge:true,members:[{kind:26,actorId:22}]});
    replacement=await fixture({capabilities:{nativeHomeRouteVersion:1,nativeAnimalCropVersion:1}},
      {intentControl:{port:ports.port2,session:'production-control',recoveryHold:30}});
    if(mode==='foreign refuge'){
      let releaseDrain,drainRequested=false,settled=false;
      const completion=new Promise(resolve=>{releaseDrain=resolve;});
      replacement.gpu.device.queue.onSubmittedWorkDone=()=>{drainRequested=true;return completion;};
      const accept=ports.port2.onmessage;
      ports.port2.onmessage=event=>{
        if(event.data.type!=='IntentBaseline')return accept(event);
        const data=structuredClone(event.data);
        data.recoveredWorkerRoute.refuge.reference.worldBoundary.ticket++;
        accept({data});
      };
      const attachment=f.authority.attachHeldWorkerRoute(ports.port1,'production-control',30,hold,route);
      attachment.finally(()=>{settled=true;}).catch(()=>{});
      try{
        for(let i=0;i<100&&!replacement.errors.length;i++)await new Promise(resolve=>setImmediate(resolve));
        assert(replacement.errors.some(error=>/Crop recovery differs from the acquired refuge cut/.test(error.message)));
        assert.equal(replacement.host.inspect().nativeRouteFrame,null);
        assert.equal(f.snapshot().elapsed,at);
        assert(drainRequested,'Rejected Draw must request actual GPU queue completion');
        assert.equal(settled,false);
        assert.equal(f.authority.nativeIntentProductionStatus().phase,'suspended');
      }finally{releaseDrain();}
      await assert.rejects(attachment,/Native intent control closed: consumer-retired/);
      assert.equal(f.authority.nativeIntentProductionStatus().phase,'suspended');
      return;
    }
    const {recoveredWorkerRoute:q}=await f.authority.attachHeldWorkerRoute(ports.port1,'production-control',30,hold,route);
    assert.deepEqual(q.refuge,refuge);
    assert.deepEqual(q.worldBoundary,refuge.reference.worldBoundary);
    const [{execution,resources}]=q.members,ref=resources.nativeAnimalCropRouteBinding.reference;
    assert.equal(execution.executedThrough,at);
    assert.deepEqual(resources.presentation.worldBoundary,q.worldBoundary);
    assert.deepEqual(ref,proof.reference);
    const epoch=ref.worldBoundary.effectiveTime,age=floorFloat32(at-epoch);
    replacement.client.registerClockBinding(replacement.buffer,{byteOffset:0,epoch,semantic:'relative',
      nativeAnimalCrop:ref,resourceEnd:nativeClockResourceEnd(epoch,ref.endTime)});
    if(mode==='retired clock'){
      const home=refuge.reference.sourceHome.reference,epoch=home.worldBoundary.effectiveTime;
      replacement.client.registerClockBinding(replacement.buffer,{byteOffset:4,epoch,semantic:'relative',
        nativeHome:home,resourceEnd:nativeClockResourceEnd(epoch,home.endTime)});
    }
    await assert.rejects(f.authority.checkHeldDraw(30,hold,route),/Missing submitted/);
    const submit=replacement.frame(0,{nativeWorldBoundary:q.worldBoundary,
      clock:{version:1,epoch:1,elapsed:at,safeUntil:at,anchorAbsoluteMs:0,paused:true,segments:[]}}).catch(error=>error);
    await flush();await replacement.host.idle();replacement.host.present();
    const rendered=await submit;
    if(mode==='retired clock'){
      assert.match(rendered.message,/Replacement requires its bound worker clock/);
      assert.equal(replacement.host.inspect().nativeRouteFrame,null);
      assert.equal(f.snapshot().elapsed,at);
      return;
    }
    assert(!(rendered instanceof Error),rendered.message);
    const {members}=await f.authority.checkHeldDraw(30,hold,route);
    assert.deepEqual(members,[{kind:26,assignmentSequence:proof.assignmentSequence,nativeAnimalCrop:ref,relativeTime:age}]);
    assert.equal(new Float32Array(replacement.gpu.buffers[0].data.buffer)[0],age);
    f.authority.resumeNativeIntentProduction(hold);
    f.command({kind:'advance',seconds:.05,steps:1,nightFastForward:false});
    const after=f.snapshot();
    assert.equal(after.elapsed,at+.05);
    assert.equal(after.workers[0].status,'home');
    assert.deepEqual(after.workers.map(({x,z})=>[x,z]),before.workers.map(({x,z})=>[x,z]));
    assert.notDeepEqual(after.raid.animals.map(({x,z})=>[x,z]),before.raid.animals.map(({x,z})=>[x,z]));
    assert.deepEqual(after.raid.reservations,before.raid.reservations);
    assert.deepEqual(f.faults,[]);
  }finally{
    replacement?.client.dispose();
    await replacement?.host.dispose();
    ports.port1.close();ports.port2.close();
    await f.close();
  }
});
for (const enabled of [false, true]) {
  test('Savanna Farm admission ' + (enabled ? 'retains the original body through the daytime Stop' : 'stays gated in the ordinary profile'), async () => {
    const initial = source();
    const f = await nativeProductionAuthority(initial, {qualifyFarmFlee: enabled, qualifyAnimalCrop: true, chunkKeys});
    try {
      if (!enabled) {
        await untilProduction(f, () => f.authority.nativeIntentProductionStatus().last?.status === 'blocked');
        assert.equal(f.records.length, 0);
        assert.deepEqual(f.faults, []);
        return;
      }
      await untilProduction(f, () => f.records.some(r => r.kind === 'farm-arrival' && r.committed));
      const farm = f.records.find(r => r.kind === 'farm-arrival');
      const view = {bounds: [24,-72,168,72], eye: {x: 83,z: 24}, target: {x: 83,z: 0}};
      f.command({kind: 'setNavigationView', view});
      const requests = [];
      const post = f.controlPort.postMessage;
      f.controlPort.postMessage = data => {
        if (data.homeRequest) requests.push(data.homeRequest);
        post(data);
      };
      let state;
      for (let i = 0; i < 100; i++) {
        const step = f.command({kind: 'advance', seconds: .05, nightFastForward: false, steps: 1});
        state = JSON.parse(step.snapshot);
        if (state.raid) break;
        for (const key of step.residency?.missing ?? []) {
          const [cx, cz] = key.split(',').map(Number);
          f.command({kind: 'addChunk', cx, cz});
        }
        await f.present();
      }
      const event = state.events.findLast(e => e.type === 'RaidSpawned');
      const worker = state.workers[0];
      assert.ok(event);
      assert.equal(worker.nativeRouteAdmission, 'pending-farm-flight-stop');
      assert.equal(worker.id, 'worker-21');
      assert.ok(Math.abs(worker.x - 64.32) < 1e-8);
      assert.equal(worker.z, 0);
      assert.deepEqual(state.ledger.balance, {n: '190', d: '1'});
      await untilProduction(f, () => {
        f.snapshot();
        return requests.length && f.records.some(r => r.kind === 'farm-arrival-stop' && r.committed);
      });
      const stop = f.records.find(r => r.kind === 'farm-arrival-stop');
      await f.present();
      await stop.packet.presented;
      const request = requests.at(-1);
      assert.equal(request.version, 2);
      assert.equal(request.bodyId, farm.resources.bodyId);
      assert.equal(request.raidSpawnSequence, Number(event.id.split('-').at(-1)));
      for (const field of ['x','z','walkPhase','runPhase','carryPhase','runRemaining']) assert.equal(request.pose[field], worker[field]);
      assert.equal(request.pose.yaw, worker.heading);
      assert.deepEqual([request.home.x,request.home.z], [60,0]);
      assert.equal(f.host.inspect().nativeRouteFrame.worldBoundary.effectiveTime, state.elapsed);
      assert.deepEqual(f.faults, []);
    } finally { await f.close(); }
  });
}

for(const nativeWorkerLifecycle of [false,true])test(`a moving Farm and a new crop share two submitted clocks through the Home absence (${nativeWorkerLifecycle?'lifecycle':'qualification'})`, async () => {
  let releaseStop, held;
  const hold = new Promise(resolve => { releaseStop = resolve; });
  const f = await nativeProductionAuthority(source(), {
    nativeWorkerLifecycle, qualifyFarmFlee:!nativeWorkerLifecycle, qualifyAnimalCrop:!nativeWorkerLifecycle, chunkKeys,
    async onReady(record) {
      if (record.kind === 'farm-arrival-stop' && !held) { held = record; await hold; }
    },
  });
  const events=[];
  const post=f.controlPort.postMessage;
  f.controlPort.postMessage = event => { if(event.actorId) events.push(event); post(event); };
  try {
    const acquired = kind => f.records.find(r => r.kind === kind && r.committed);
    await untilProduction(f, () => acquired('farm-arrival'));
    f.command({kind:'setNavigationView', view:{bounds:[24,-72,168,72],eye:{x:83,z:24},target:{x:83,z:0}}});
    let state;
    for(let i=0;i<100;i++){
      const step=f.command({kind:'advance',seconds:.05,steps:i===79?2:1,nightFastForward:false});
      state=JSON.parse(step.snapshot);
      if(state.raid)break;
      for(const key of step.residency?.missing??[]){
        const [cx,cz]=key.split(',').map(Number); f.command({kind:'addChunk',cx,cz});
      }
      await f.present();
    }
    assert.equal(state.workers[0].nativeRouteAdmission,'pending-farm-flight-stop');
    const spawn=state.events.findLast(e=>e.type==='RaidSpawned');
    assert.ok(spawn);
    await untilProduction(f,()=>held);
    const animalEvents=events.filter(e=>e.actorId===22);
    assert.equal(animalEvents.length,1);
    const [birth]=animalEvents;
    assert.equal(birth.type,'IntentChanged');assert.equal(birth.state,6);
    assert.equal(birth.routeHandle,null);
    assert.equal(birth.pendingAnimalCrop.targetId,5);
    assert.equal(birth.raidFlightBirth.raidSpawnSequence,Number(spawn.id.split('-').at(-1)));
    const resting=JSON.parse(f.command({kind:'advance',seconds:.05,steps:2,nightFastForward:false}).snapshot);
    const sample=resting.workers[0].nativeFarmFlightSample;
    assert.ok(sample,'moving Farm execution must publish its Stop24 sample');
    assert.throws(()=>validateSnapshot(resting),/Muestra de evacuación/);
    assert.equal(sample.at,resting.elapsed);
    assert.equal(sample.spawnTime,spawn.simulationTime);
    assert.equal(sample.eventId,Number(spawn.id.slice(6)));
    assert.equal(sample.nativeRoute.actorId,21);
    assert.equal(sample.bodyId,1);
    for(const [key,actual] of Object.entries(sample.pose))assert.equal(actual,resting.workers[0][key],key);
    assert.ok(resting.workers[0].x>state.workers[0].x);
    assert.equal(resting.raid.animals[0].x,state.raid.animals[0].x);
    assert.equal(resting.raid.animals[0].z,state.raid.animals[0].z);
    releaseStop();
    await untilProduction(f,()=>{f.snapshot();return acquired('farm-arrival-stop');});
    const ages=[];
    for(let i=0;i<150;i++){
      await f.present();
      const frame=f.host.inspect().nativeRouteFrame;
      const worker=frame?.bindings.find(b=>b.nativeHome?.actorId===21);
      const animal=frame?.bindings.find(b=>b.nativeAnimalCrop?.actorId===22);
      if(worker&&animal){
        assert.equal(worker.nativeHome.bodyId,1);assert.equal(animal.nativeAnimalCrop.bodyId,2);
        assert.equal(animal.nativeAnimalCrop.targetId,5);ages.push([worker.relativeTime,animal.relativeTime]);
      }
      state=f.advance(.05);
      if(state.workers[0].status==='home')break;
    }
    assert.ok(ages.some(([w,a],i)=>i>0&&w>ages[i-1][0]&&a>ages[i-1][1]));
    assert.equal(state.workers[0].status,'home');assert.equal(state.workers[0].hits,0);
    assert.equal(state.workers[0].nativeFarmFlightSample,undefined);
    assert.equal(state.raid.animals[0].targetId,'plant-5');
    assert.deepEqual([state.workers[0].x,state.workers[0].z],[60,0]);
    await untilProduction(f,()=>acquired('home-arrival'));
    await f.present();await acquired('home-arrival').packet.presented;
    const final=f.host.inspect().nativeRouteFrame;
    assert.ok(final.bindings.some(b=>b.nativeAnimalCrop?.bodyId===2));
    assert.ok(!final.bindings.some(b=>b.nativeHome));
    assert.equal(f.advance(.05).workers[0].status,'home');
    assert.deepEqual(f.faults,[]);
  } finally {releaseStop();await f.close();}
});

test('Farm corridor includes future positions, semantic tangency and the interval between ticks', () => {
  const state=source();
  const mod=new WebAssembly.Module(readFileSync(process.env.QA_BARRIER_WASM ?? new URL('../src/world/wild-engine/spatial-savanna.wasm',import.meta.url)));
const loaded=new Map(),session=createSpatialGameSession(mod,state,{loaded:()=>loaded,onData:d=>loaded.set(d.cx+','+d.cz,d)});
try {
 for(let z=-2;z<=2;z++)for(let x=0;x<5;x++){if(session.core.selectChunk(x,z)<0)session.core.addChunk(x,z);session.stream.onData(session.core.chunkPayload());}
 const planner=createEventDrivenTaskPlanner(session,{qualifyFarmFlee:true});planner.resetFromState(state);
 const w=session.core.wasm,worker=state.workers[0],actor=21,body=1;
 session.actorSectorRevision({worker:true});assert.equal(w.nav_intent_set_time(state.elapsed),1);
 assert.equal(w.spatial_body_upsert(body,worker.x,worker.z,.28,0,1),1);assert.equal(w.nav_gate_bind_worker(actor,body),1);
 const stop1=planner.observeTasks(state),stop2=planner.observeWorld(state);
 try{
 const q=planner.requestNativeFarmArrivalResources(state,worker);assert.ok(q);planner.commitNativeCausalClock();
 const sess=w.nav_intent_session();
 const req=planner.nativeFarmArrivalRequestReference(actor);
 assert.equal(w.nav_farm_arrival_route_proposal_stage_savanna(actor,sess,req.requestSequence,0),1);
 assert.equal(w.nav_intent_barrier_proposal_ticket(),1);
 const t=Array.from(new Float64Array(w.memory.buffer,w.nav_intent_barrier_proposal_ticket_ptr(),6));
 assert.equal(w.nav_farm_arrival_route_proposal_commit_bound(...t.slice(0,5),t[1]),1);
 assert.equal(w.nav_intent_execution_begin(),1);w.nav_intent_clock_commit(1,0);
 const seq=planner.nativeFarmArrivalRouteBinding(actor).assignmentSequence;
 const clear=(x,z)=>w.nav_flight_crop_origin_clear(sess,actor,seq,x,z,1.1);
 assert.ok(Math.hypot(worker.x-68,worker.z-2)>2.2);
 assert.equal(clear(68,2),0);assert.equal(clear(57.8,0),0);assert.equal(clear(57.7995,0),1);
 const halfStep=.05*1.08/2,offset=2.19995;assert.ok(Math.hypot(halfStep,offset)>2.2);assert.equal(clear(62+halfStep,offset),0);
 assert.equal(clear(83,27.1),1);assert.equal(w.nav_flight_crop_origin_clear(sess+1,actor,seq,83,27.1,1.1),-2);
 assert.equal(w.nav_flight_crop_origin_clear(sess,actor,seq+1,83,27.1,1.1),-2);
 }finally{stop2();stop1();}
}finally {session.dispose();}
});

for (const tampered of [null, 'body', 'event']) {
  test(tampered ? 'crop birth rejects a mismatched evacuation '+tampered :
      'late Farm readiness leaves the evacuation source and the new animal on separate bodies', async () => {
    let release, held;
    const wait = new Promise(resolve => { release = resolve; });
    const f = await nativeProductionAuthority(source(), {
      qualifyFarmFlee:true, qualifyAnimalCrop:true, chunkKeys,
      async onReady(record) {
        if (!tampered && record.kind === 'farm-arrival' && !held) { held=record; await wait; }
      },
    });
    try {
      await untilProduction(f,()=>tampered ? f.records.some(r=>r.kind==='farm-arrival'&&r.committed) : !!held);
      const post=f.controlPort.postMessage;
      const events=[];
      f.controlPort.postMessage=data=>{
        if(data.actorId)events.push(data);
        if(tampered&&data.raidFlightBirth)
          data={...data,raidFlightBirth:{...data.raidFlightBirth,...(tampered==='body'?{workerBody:data.pendingAnimalCrop.bodyId}:{raidSpawnSequence:data.raidFlightBirth.raidSpawnSequence+1})}};
        post(data);
      };
      f.command({kind:'setNavigationView',view:{bounds:[24,-72,168,72],eye:{x:83,z:24},target:{x:83,z:0}}});
      let state;
      for(let i=0;i<100;i++){
        const step=f.command({kind:'advance',seconds:.05,steps:1,nightFastForward:false});
        state=JSON.parse(step.snapshot);
        if(state.raid)break;
        for(const key of step.residency?.missing??[]){
          const [cx,cz]=key.split(',').map(Number); f.command({kind:'addChunk',cx,cz});
        }
        await f.present();
      }
      if(tampered){
        await assert.rejects(untilProduction(f,()=>{f.snapshot();return false;}),tampered==='body'?/Crop birth lacks its current raid flight peer/:/Animal crop preparation lacks its current native source/);
        assert.ok(!f.records.some(r=>r.kind==='animal-crop-route'&&r.committed));
        return;
      }
      release();
      await untilProduction(f,()=>held.aborted);
      assert.equal(held.committed,false);
      assert.equal(state.workers[0].nativeRouteAdmission,'pending-raid-flight-resources');
      assert.deepEqual([state.workers[0].x,state.workers[0].z],[60,0]);
      const request=events.find(e=>e.homeRequest)?.homeRequest;
      const animal=events.find(e=>e.pendingAnimalCrop);
      assert.equal(request.version,2);assert.equal(request.bodyId,1);
      assert.equal(animal.pendingAnimalCrop.bodyId,2);
      assert.equal(animal.raidFlightBirth.raidSpawnSequence,request.raidSpawnSequence);
      assert.equal(animal.raidFlightBirth.sourceSequence,request.requestSequence);
      assert.equal(animal.raidFlightBirth.farmTicket,null);
      for(let i=0;i<50&&!f.records.some(r=>r.kind==='home-arrival'&&r.committed);i++){await f.present();state=f.advance(.05);}
      assert.ok(f.records.some(r=>r.kind==='home-arrival'&&r.committed));assert.equal(state.workers[0].status,'home');
      assert.deepEqual(f.faults,[]);
    } finally { release();await f.close(); }
  });
}
import {copyNativeFarmArrivalRequestReference as copyFarmRequest} from '../src/world/native-farm-arrival-request-reference.js';

for(const [order,nativeWorkerLifecycle] of [['retired-active',false],['absence-first',false],['foreign-retirement',false],['retired-active',true],['foreign-retirement',true]]){
 test(`paid civilian returns after the actual RaidEnded (${nativeWorkerLifecycle?'lifecycle':'qualification'}): ${order}`,async()=>{
  const initial=source(),original=initial.workers[0],receipts=new Map();
  let release,ready,absent=false,firstHome,retreat,heldState;
  const wait=new Promise(resolve=>{release=resolve;});
  const f=await nativeProductionAuthority(initial,{nativeWorkerLifecycle,qualifyFarmFlee:!nativeWorkerLifecycle,qualifyAnimalCrop:!nativeWorkerLifecycle,chunkKeys,
   onCommit(record,data){receipts.set(record,data);},
   async onPrepare(record){
    if(record.kind!=='farm-arrival'||!firstHome||order!=='absence-first')return;
    // The ordinary render stream can remove the departed animal before the new 23.
    const at=f.snapshot().elapsed;
    f.client.beginFrame({nativeWorldBoundary:retreat.worldBoundary,clock:{...f.clock,elapsed:at,safeUntil:at,paused:true,segments:[]}});
    const encoder=f.client.device.createCommandEncoder();
    const pass=encoder.beginRenderPass({colorAttachments:[{view:f.client.context.getCurrentTexture().createView(),loadOp:'clear',storeOp:'store'}]});
    pass.end();f.client.device.queue.submit([encoder.finish()]);
    const drawn=f.client.endFrame();await f.present();await drawn;
    assert.equal(f.host.inspect().nativeRouteFrame.bindings.length,0);absent=true;
   },
   async onReady(record){
    if(record.kind==='farm-arrival'&&firstHome){ready=record;await wait;}
   }
  });
  try{
   const committed=kind=>f.records.findLast(r=>r.kind===kind&&r.committed);
   await untilProduction(f,()=>committed('farm-arrival'));
   const hire=receipts.get(committed('farm-arrival')).nativeFarmArrivalBinding.reference;
   f.command({kind:'setNavigationView',view:{bounds:[24,-72,168,72],eye:{x:83,z:24},target:{x:83,z:0}}});
   const post=f.controlPort.postMessage;
   f.controlPort.postMessage=e=>{
    if(order==='foreign-retirement'&&e.farmArrivalRequest?.version===2)e={...e,farmArrivalRequest:{...e.farmArrivalRequest,refugeSequence:e.farmArrivalRequest.refugeSequence-1}};
    post(e);
   };
   let state,advanceCount=0,atHome=false,ended,secondFarm,seenCivilDraw=false;
   for(;advanceCount<2400;advanceCount++){
    await f.present();
    if(order==='foreign-retirement'&&f.host.inspect().failed)break;
    if(committed('home-arrival'))firstHome=receipts.get(committed('home-arrival')).nativeHomeArrivalBinding;
    const crop=committed('animal-crop-route');
    if(crop){
     const binding=receipts.get(crop).nativeAnimalCropRouteBinding;
     if(binding.reference.purpose==='retreat')retreat=binding.reference;
    }
    if(ready&&heldState===undefined){
     heldState=f.snapshot();assert.equal(heldState.workers[0].nativeRouteAdmission,'pending-farm-arrival-resources');
     assert.equal(heldState.workers[0].nativeRefugeSequence,firstHome.retiredSequence);
     assert.equal(heldState.workers[0].raidReturn,true);
     assert.deepEqual([heldState.workers[0].x,heldState.workers[0].z],[60,0]);
     assert.throws(()=>validateSnapshot(heldState),/Invalid live Farm return/);
     for(let i=0;i<2;i++){const w=f.advance(.05).workers[0];assert.deepEqual([w.x,w.z,w.walkPhase],[60,0,heldState.workers[0].walkPhase]);}
     release();
    }
    if(ready?.committed){
     secondFarm=receipts.get(ready).nativeFarmArrivalBinding;
     const frame=f.host.inspect().nativeRouteFrame;
     if(frame?.worldBoundary?.ticket===secondFarm.reference.worldBoundary.ticket)seenCivilDraw=true;
    }
    if(seenCivilDraw&&state.workers[0].nativeRouteAdmission==='native-idle'&&committed('idle-cycle'))break;
    const step=f.command({kind:'advance',seconds:.05,steps:2,nightFastForward:false});state=JSON.parse(step.snapshot);
    for(const key of step.residency?.missing??[]){const [cx,cz]=key.split(',').map(Number);f.command({kind:'addChunk',cx,cz});}
    if(state.workers[0].status==='home')atHome=true;
    ended??=state.events.find(e=>e.type==='RaidEnded');
   }
   if(order==='foreign-retirement'){
    assert.match(f.host.inspect().errors.join('\n'),/Civil Farm request lacks its acquired Home absence/);
    assert.equal(f.records.filter(r=>r.kind==='farm-arrival'&&r.committed).length,1);return;
   }
   assert(atHome&&ended&&retreat&&seenCivilDraw&&secondFarm);
   assert.equal(absent,order==='absence-first');assert.equal(f.records.filter(r=>r.kind==='farm-arrival'&&r.committed).length,2);
   const r=secondFarm.reference,q=r.sourceRequest;
   assert.throws(()=>copyFarmRequest({...hire.sourceRequest,refugeSequence:undefined}),/Invalid native farm arrival source/);
   assert.throws(()=>copyFarmRequest({...q,refugeSequence:q.requestSequence}),/Invalid native farm arrival source/);
   assert.equal(q.version,2);assert.equal(q.refugeSequence,firstHome.retiredSequence);
   assert.equal(q.actorId,hire.actorId);assert.notEqual(r.bodyId,hire.bodyId);assert.notEqual(r.bodyId,retreat.bodyId);
   assert(q.requestedAt>=ended.simulationTime);assert.equal(r.motionFlags,0);
   assert.deepEqual([q.pose.x,q.pose.z],[60,0]);
   for(const key of ['yaw','walkPhase','runPhase','carryPhase','runRemaining'])assert.equal(q.pose[key],firstHome.reference.pose[key]);
   const last=state.workers[0];assert.equal(last.status,'idle');assert.equal(last.raidReturn,false);
   assert.equal(last.nativeRouteAdmission,'native-idle');assert.equal(last.nativeRefugeSequence,undefined);
   assert.equal(last.contractDay,original.contractDay);assert.equal(last.personId,original.personId);
   assert.deepEqual(state.ledger,initial.ledger);assert.deepEqual(f.faults,[]);
  }finally{release();await f.close();}
 });
}
