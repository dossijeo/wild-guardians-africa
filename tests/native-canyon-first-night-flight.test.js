import test from 'node:test';
import assert from 'node:assert/strict';
import {createSpatialCampaignOpening} from '../tools/experiments/spatial-campaign-opening.mjs';
import {nativeProductionAuthority} from './helpers/native-production-authority.js';

const pose=actor=>[actor.x,actor.z,actor.heading,actor.runPhase,actor.walkPhase,actor.carryPhase,actor.runRemaining];

test('the paid Canyon worker flees from an acquired Home while the first-night warthog approaches the center',{timeout:90000},async()=>{
 const opening=await createSpatialCampaignOpening({seed:712,biome:'gran-canon',culture:'mapungubwe',slotId:'canyon-first-night-flight'});
 const center=opening.state.structures[0];
 const cx=Math.floor((center.x+24)/48),cz=Math.floor((center.z+24)/48);
 const bounds=[(cx-2)*48-24,(cz-2)*48-24,(cx+2)*48+24,(cz+2)*48+24];
 opening.nav.setActiveBounds(bounds);
 const navigationView={bounds,eye:opening.nav.raidView.eye,target:opening.nav.raidView.target};
 const chunkKeys=opening.session.core.captureResidentChunks().keys;
 await opening.dispose();

 let held,heldVerified=false;
 const control=[],events=[];
 const authority=await nativeProductionAuthority(opening.state,{chunkKeys,navigationView,nativeWorkerLifecycle:true,
  onReady(record){
   if(record.kind==='home-route'&&record.resources.nativeHome.sourceRequest?.homeFlightSourceSequence&&!held)
    return new Promise(resolve=>{held={record,release:resolve};});
  }});
 const post=authority.controlPort.postMessage;
 authority.controlPort.postMessage=message=>{
  if(message.type==='RouteInvalidated'||message.type==='ActorRetired')control.push(message);
  post(message);
 };
 const note=result=>{events.push(...result.events);return JSON.parse(result.snapshot);};
 try{
  note(await authority.command({kind:'pause',reason:'hiring'}));
  const hired=await authority.command({kind:'hire',id:'paid-canyon-flight',selection:{olderFemale:1}});
  let state=note(hired),mixedDraw=null,atRefuge;
  assert(hired.events.some(event=>event.type==='HiringConfirmed'));
  const workerId=state.workers[0].id,ledger=state.ledger;
  for(let i=0;i<1600&&state.day===1;i++){
   await authority.present();
   assert.deepEqual(authority.faults,[],JSON.stringify({records:authority.records.map(({kind,committed})=>({kind,committed})),host:authority.host.inspect().errors}));
   if(held&&!heldVerified){
    const before=authority.snapshot(),worker=before.workers[0],animal=before.raid.animals[0];
    const source=held.record.resources.nativeHome.sourceRequest;
    assert.equal(worker.nativeRouteAdmission,'pending-raid-flight-resources');
    assert.equal(animal.targetId,center.id);
    assert.deepEqual(pose(worker),['x','z','yaw','runPhase','walkPhase','carryPhase','runRemaining'].map(key=>source.pose[key]));
    const waiting=await authority.command({kind:'advance',seconds:.05,steps:2,nightFastForward:false});
    state=note(waiting);
    assert.equal(waiting.stepsExecuted,2);
    assert.equal(waiting.saveAvailable,false);
    assert.deepEqual(pose(state.workers[0]),pose(worker));
    assert.deepEqual(pose(state.raid.animals[0]),pose(animal));
    assert.equal(held.record.committed,false);
    heldVerified=true;
    held.release();
   }
   const draw=authority.host.inspect().nativeRouteFrame;
   const home=draw?.bindings.find(binding=>binding.nativeHome?.sourceRequest?.homeFlightSourceSequence&&binding.semantic==='relative');
   const crop=draw?.bindings.find(binding=>binding.nativeAnimalCrop?.kind===26&&binding.nativeAnimalCrop.purpose==='center');
   if(home&&crop&&!mixedDraw)mixedDraw={home,crop};

   const seconds=state.elapsed<1||state.raid?0.05:1;
   const advance=await authority.command({kind:'advance',seconds,steps:1,nightFastForward:true});
   state=note(advance);
   for(const key of advance.residency?.missing??[])assert.equal((await authority.command({kind:'addChunk',key})).rejection,undefined);
   if(state.raid&&state.workers[0]?.status==='home'&&!atRefuge)atRefuge=state.workers[0];
  }
  assert(heldVerified);
  const home=held.record.resources.nativeHome,source=home.sourceRequest;
  const revoked=control.find(event=>event.type==='RouteInvalidated'&&event.sequence===source.requestSequence);
  const spawn=events.find(event=>event.type==='RaidSpawned');
  assert.equal(revoked.actorId,source.actorId);
  assert.equal(source.raidSpawnSequence,Number(spawn.id.split('-').at(-1)));
  assert.equal(source.requestedAt,spawn.simulationTime);
  assert.equal(source.bodyId,1);
  assert.equal(held.record.resources.runSpeed,1.6*1.5);
  assert(mixedDraw,'a single Draw packet must contain both acquired clocks');
  assert.equal(mixedDraw.home.nativeHome.bodyId,source.bodyId);
  assert.notEqual(mixedDraw.crop.nativeAnimalCrop.bodyId,source.bodyId);
  assert.equal(mixedDraw.crop.relativeTime,0);
  assert.equal(atRefuge.id,workerId);
  assert.deepEqual([atRefuge.x,atRefuge.z,atRefuge.hits],[source.home.x,source.home.z,0]);
  assert.equal(atRefuge.runRemaining,source.pose.runRemaining);
  assert.equal(authority.records.filter(record=>record.kind==='home-arrival'&&record.committed).length,1);
  assert.deepEqual(authority.records.filter(record=>record.kind.startsWith('animal-crop-')&&record.committed)
   .map(({resources})=>[resources.reference.kind,resources.reference.purpose]),[[26,'center'],[27,'center'],[26,'center'],[27,'center'],[26,'retreat']]);
  const hits=events.filter(event=>event.type==='AnimalLogicalHit');
  assert.equal(hits.length,2);
  assert.notEqual(hits[0].attackId,hits[1].attackId);
  assert.deepEqual(events.filter(event=>event.type==='StructureHit').map(event=>event.structureHit.hp),[580,560]);
  assert.equal(events.filter(event=>event.type==='RaidEnded').length,1);
  assert.equal(state.day,2);
  assert.equal(state.raid,null);
  assert.equal(state.workers.length,0);
  assert.deepEqual(state.ledger,ledger);
  assert.deepEqual(authority.host.inspect().errors,[]);
 }finally{held?.release();await authority.close();}
});
