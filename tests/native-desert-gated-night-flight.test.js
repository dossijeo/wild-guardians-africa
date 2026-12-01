import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {prepareWorkerCheckpoint} from '../src/persistence/prepare-worker-checkpoint.js';
import {deserialize,serialize} from '../src/persistence/snapshots.js';
import {savedNativeAuthorityOptions} from '../src/simulation/native-authority-checkpoint.js';
import {planNight} from '../src/simulation/raids.js';
import {nativeProductionAuthority,untilProduction} from './helpers/native-production-authority.js';

const gateOf=state=>state.structures.find(s=>s.id==='structure-7');

async function open(save){
 return nativeProductionAuthority(deserialize(save),{...savedNativeAuthorityOptions(save),
  emptyBeastPhysics:true,drawFarmGate:true});
}

async function playNight(world,observe){
 const events=[];
 let current,shared;
 for(let i=0;i<1600;i++){
  let done=false;
  const command=Promise.resolve(world.command({kind:'advance',seconds:.05,steps:1,nightFastForward:true,
   captureClockSegments:true})).finally(()=>{done=true;});
  command.catch(()=>{});
  for(let turn=0;turn<2000&&!done;turn++)await world.present();
  assert(done,'advance must resolve while Draw presents');
  const result=await command;
  assert.equal(result.rejection,undefined);
  await world.present();
  for(const key of result.residency?.missing??[])await world.command({kind:'addChunk',key});
  current=JSON.parse(result.snapshot);
  const frame=world.host.inspect().nativeRouteFrame;
  const home=frame?.bindings.find(binding=>binding.nativeHome&&binding.semantic==='relative');
  const animal=frame?.bindings.find(binding=>binding.nativeAnimalCrop?.kind===26);
  if(home&&animal&&!shared)shared={home,animal};
  await observe?.({current,frame,home,animal});
  events.push(...result.events);
  if(events.some(event=>event.type==='RaidEnded'))break;
 }
 assert.deepEqual(world.faults,[]);
 assert.deepEqual(world.errors,[]);
 assert.equal(current.raid,null);
 assert.equal(current.workers[0].status,'home');
 assert.equal(current.workers[0].hits,0);
 assert.equal(gateOf(current).gateOpen,1);
 assert.deepEqual(events.filter(event=>event.type==='StructureHit').map(event=>event.structureHit.hp),[580,560]);
 const hits=events.filter(event=>event.type==='AnimalLogicalHit');
 assert.equal(hits.length,2);
 assert.notEqual(hits[0].attackId,hits[1].attackId);
 assert.equal(events.filter(event=>event.type==='RaidEnded').length,1);
 assert(shared,'the acquired Home and center approach must draw together');
 assert.equal(shared.animal.nativeAnimalCrop.purpose,'center');
 assert.equal(shared.animal.relativeTime,0);
 assert.notEqual(shared.home.nativeHome.bodyId,shared.animal.nativeAnimalCrop.bodyId);
 return {events,shared};
}

test('a Desert night raid reissues Home from its completed gate crossing and restores the shared flight',{timeout:90000},async()=>{
 const fixture=gunzipSync(readFileSync(new URL('./fixtures/desierto712-enclosure-before-home.json.gz',import.meta.url))).toString();
 const initial=deserialize(fixture);
 initial.time=299.80;
 initial.workers[0].profile='olderFemale';
 planNight(initial);
 initial.nightPlan.at=323;
 const world=await open(serialize(initial));
 const permits=[],invalidated=[];
 const send=world.controlPort.postMessage;
 world.controlPort.postMessage=message=>{
  if(message.type==='RouteInvalidated')invalidated.push(message);
  if(message.type==='IntentClock')permits.push(message);
  send(message);
 };
 let disk,firstEpoch,gatedDraw;
 try{
  await untilProduction(world,()=>world.records.some(row=>row.kind==='initial-idle-body'&&row.committed));
  const {events,shared}=await playNight(world,async({current,frame,home,animal})=>{
   if(!gatedDraw&&!current.raid&&home&&frame.bindings.some(binding=>binding.nativeGate?.gateId===7))gatedDraw=home;
   if(disk||!current.raid||!home?.nativeHome.sourceRequest.homeFlightSourceSequence||!animal)return;
   const snapshot=await world.command({kind:'snapshot',nativeAuthorityCheckpoint:true});
   disk=prepareWorkerCheckpoint(snapshot,{slotId:initial.slotId,policy:{nativeAuthority:true},savedAt:0});
   assert.equal(disk.saved,true,disk.reason);
  });
  const spawn=events.find(event=>event.type==='RaidSpawned'),end=events.find(event=>event.type==='RaidEnded');
  const normal=world.records.find(row=>row.kind==='home-route'&&row.committed).resources;
  const source=shared.home.nativeHome.sourceRequest;
  assert.deepEqual(normal.gates.map(gate=>gate.gateId),[7]);
  assert.equal(source.bodyId,normal.nativeHome.bodyId);
  assert.equal(gatedDraw?.nativeHome.bodyId,source.bodyId);
  assert.equal(source.requestedAt,spawn.simulationTime);
  assert.equal(source.raidSpawnSequence,Number(spawn.id.split('-').at(-1)));
  assert(invalidated.some(message=>message.actorId===source.actorId&&message.sequence===source.requestSequence));
  assert(permits.some(permit=>permit.rate===5&&permit.committedThrough<spawn.simulationTime));
  for(const [event,rate] of [[spawn,1],[end,5]])assert(permits.some(permit=>
   permit.rate===rate&&Math.abs(permit.committedThrough-event.simulationTime)<1e-8));
  assert.equal(world.records.filter(row=>row.kind==='home-arrival'&&row.committed).length,1);
  firstEpoch=shared.home.nativeHome.worldBoundary.authorityEpoch;
 }finally{await world.close();}

 assert(disk?.saved);
 const {raidFlight}=disk.state.workerNativeAuthorityCheckpoint;
 assert.deepEqual(raidFlight.gate,{id:'structure-7',opening:1,reservedByHome:false});
 const restored=await open(serialize(disk.state));
 try{
  const {events,shared}=await playNight(restored);
  assert.notEqual(shared.home.nativeHome.worldBoundary.authorityEpoch,firstEpoch);
  assert.equal(shared.home.nativeHome.worldBoundary.authorityEpoch,shared.animal.nativeAnimalCrop.worldBoundary.authorityEpoch);
  assert.equal(events.filter(event=>event.type==='RaidSpawned').length,0);
 }finally{await restored.close();}
});
