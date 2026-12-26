import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {Scene,MeshBasicMaterial} from 'three';
import {deserialize} from '../src/persistence/snapshots.js';
import {createSpatialGameSession} from '../src/world/wild-engine/spatial-game-session.js';
import {createSpatialNavigationMovement} from '../src/world/wild-engine/spatial-navigation-movement.js';
import {createSpatialCampaignOpening} from '../tools/experiments/spatial-campaign-opening.mjs';
import {centerServicePoint} from '../src/world/centers.js';
import {hire,pause} from '../src/simulation/game.js';
import {reachableApproach} from '../src/simulation/raids.js';
import {createEventDrivenTaskPlanner} from '../src/world/wild-engine/spatial-intent-bridge.js';
import {createThreadedSpatialWorld} from '../src/world/wild-engine/spatial-thread-runtime.js';
import {createWebGpuTerrainResidency} from '../src/rendering/webgpu-terrain-residency.js';
import {createConfirmedTerrainSupport} from '../src/rendering/confirmed-terrain-support.js';
import {createActorTerrainSampler} from '../src/rendering/webgpu-actor-terrain.js';
import {createNativeFarmArrivalGpuMotion} from '../src/rendering/native-gpu-motion.js';
import {createNativeRouteControl} from '../src/rendering/native-route-control.js';

const module=new WebAssembly.Module(readFileSync(new URL(
  '../src/world/wild-engine/spatial-savanna.wasm',import.meta.url)));
function fixture(biome='desierto'){
 const state=deserialize(gunzipSync(readFileSync(new URL(
  './fixtures/desierto983-d15-partial-state.json.gz',import.meta.url))).toString());
 state.biome=biome;
 const loaded=new Map(),session=createSpatialGameSession(module,state,{
  loaded:()=>loaded,onData:data=>loaded.set(`${data.cx},${data.cz}`,data)});
 for(let z=-1;z<=1;z++)for(let x=-1;x<=1;x++){
  if(session.core.selectChunk(x,z)<0)session.core.addChunk(x,z);
  loaded.set(`${x},${z}`,session.core.chunkPayload());
 }
 session.actorSectorRevision({worker:false,species:'warthog'});
 const wasm=session.core.wasm,clear=(a,b,radius=1.1)=>
  wasm.spatial_execution_segment_clear(a.x,a.z,b.x,b.z,radius);
 return {state,session,wasm,clear,nav:createSpatialNavigationMovement(session,state)};
}
function segment(f){
 for(let z=-10;z<=10;z++)for(let x=-10;x<=10;x++){
  const start={x:x+.2,z:z+.2},end={x:x+1.2,z:z+.2};
  if(f.clear(start,end)===1)return {start,end};
 }
 assert.fail('fixture requires a continuously clear native segment');
}

test('native execution sweep catches a polygon intrusion between old 0.2 m samples',()=>{
 const f=fixture();
 try{
  const {start,end}=segment(f),mid={x:start.x+.1,z:start.z},r=1.1;
  const polygon=f.session.core.addPolygon([
   {x:mid.x-.0001,z:mid.z+r-.0001},{x:mid.x+.0001,z:mid.z+r-.0001},
   {x:mid.x+.0001,z:mid.z+r+.5},{x:mid.x-.0001,z:mid.z+r+.5},
  ]);
  assert(polygon>0);
  f.session.actorSectorRevision({worker:false,species:'warthog'});
  assert.equal(f.wasm.spatial_local_clear(start.x,start.z,end.x,end.z),1,
   'regression must remain invisible to the existing fixed-distance samples');
  assert.equal(f.wasm.spatial_local_clear(mid.x,mid.z,mid.x,mid.z),0,
   'the old actual-landing guard would reject this precise position');
  assert.equal(f.clear(start,end),0,
   'the native execution owner must reject the entire connector before replay');
 }finally{f.session.dispose();}
});

test('accepted continuous Desert sweeps preserve legacy terrain, fluid and point guards',()=>{
 const f=fixture();
 try{
  let accepted=0;
  for(let z=-10;z<=10&&accepted<12;z+=2)for(let x=-10;x<=10&&accepted<12;x+=2){
   const a={x:x+.13,z:z+.27},b={x:x+2.71,z:z+1.83};
   if(f.clear(a,b)!==1)continue;
   accepted++;
   for(let i=0;i<=240;i++){
    const point={x:a.x+(b.x-a.x)*i/240,z:a.z+(b.z-a.z)*i/240};
    assert(f.nav.terrainValid(point.x,point.z,1.1,false),'legacy slope/footprint guard');
    assert(!f.nav.field.fluidInside(point.x,point.z),'Desert remains dry');
    assert(f.nav.walkable(point.x,point.z,1.1,null,false),'legacy native landing guard');
   }
  }
  assert.equal(accepted,12,'exercise multiple native terrain cells and triangle boundaries');
 }finally{f.session.dispose();}
});

test('continuous execution clearance is a read-only admission operation, not a route planner',()=>{
 const f=fixture();
 try{
  const {start,end}=segment(f),before=f.session.core.snapshot(),
   queries=f.wasm.nav_intent_route_queries(),checks=f.wasm.spatial_execution_clearance_checks();
  assert.equal(f.clear(start,end),1);
  assert.equal(f.wasm.spatial_execution_clearance_checks(),checks+1);
  assert(f.wasm.spatial_execution_slope_samples()>0);
  assert.equal(f.wasm.nav_intent_route_queries(),queries);
  assert.deepEqual(f.session.core.snapshot(),before);
  assert.equal(f.clear({x:10000,z:10000},{x:10000,z:10000}),-1,'missing residence is unknown');
  assert.equal(f.clear(start,{x:Infinity,z:0}),-3);
  assert.equal(f.clear(start,end,.28),-3,'profile/radius mismatch cannot inherit a proof');
 }finally{f.session.dispose();}
});

test('retries reuse only proved terrain and stop at an unloaded region',()=>{
 const f=fixture();
 try{
  const {start,end}=segment(f),samples=()=>f.wasm.spatial_execution_slope_samples();
  const first=samples();
  assert(first>0);
  for(let i=0;i<32;i++)assert.equal(f.clear(start,end),1);
  assert.equal(samples(),first,'retrying a route must not resample identical terrain');
  const shifted={x:end.x-.001,z:end.z};
  assert.equal(f.clear(start,shifted),1);
  assert(samples()>first,'a different segment needs a new proof');
  assert.equal(f.session.core.removeChunk(0,0),1);
  f.session.actorSectorRevision({worker:false,species:'warthog'});
  assert.equal(f.clear(start,end),-1,'never reuse a successful proof across eviction');
  assert(f.session.core.addChunk(0,0)>=0);
  f.session.actorSectorRevision({worker:false,species:'warthog'});
  const before=samples();
  assert.equal(f.clear(start,end),1);
  assert(samples()>before,'restored terrain needs a fresh proof');
 }finally{f.session.dispose();}
});

test('unsupported execution classes are explicit rather than falsely authorized',()=>{
 const f=fixture('sabana');
 try{assert.equal(f.clear({x:0,z:0},{x:1,z:0}),-2);}
 finally{f.session.dispose();}
});

for(const {biome,threaded} of [{biome:'manglares'},{biome:'gran-canon'},{biome:'gran-canon',threaded:true}])test(`continuous civilian clearance preserves the authored ${biome} crossing and Farm source${threaded?' in pthread':''}`,async t=>{
 const runtimeFactory=threaded?async()=>createThreadedSpatialWorld((await import('../public/wild-engine/spatial-threaded.mjs')).default):null;
 const opening=await createSpatialCampaignOpening({biome,seed:712,runtimeFactory,...(biome==='manglares'?{mangroveNetwork:true,mangroveSettlementVersion:2}:{})});
 try{
  const {state,session,nav}=opening,canyon=biome==='gran-canon',w=session.core.wasm;
  const origin=state.villages[0].entry,target=centerServicePoint(state.structures.find(row=>row.kind==='center'),state,.8);
  const route=session.routeActorNative(origin,target,{worker:true,cached:true});assert.equal(route.status,'found');
  session.actorSectorRevision({worker:true});
  const clear=(a,b)=>w.spatial_worker_wading_segment_clear(a.x,a.z,b.x,b.z,.28);
  const points=[origin,...route.points],missing=[];
  for(let i=1;i<points.length;i++){
   const a=points[i-1],b=points[i],forward=clear(a,b);
   assert.equal(clear(b,a),forward);
   if(forward===-1)missing.push(i);else assert.equal(forward,1,`segment ${i}`);
  }
  if(canyon){
   assert.deepEqual(missing,[12,13,14,15,16]);
   assert.ok(session.core.addChunk(-1,1)>=0);
   session.stream.onData(session.core.chunkPayload());session.actorSectorRevision({worker:true});
  }else assert.deepEqual(missing,[]);
  assert.equal(clear({x:400,z:400},{x:401,z:400}),-1);
  assert.equal(w.spatial_execution_segment_clear(origin.x,origin.z,origin.x,origin.z,.28),-2);
  const offsets=[[0,0],[.28,0],[-.28,0],[0,.28],[0,-.28]];
  let wet=0,clamped=0;
  for(let i=1;i<points.length;i++){
   const a=points[i-1],b=points[i];assert.equal(clear(a,b),1,`resident segment ${i}`);
   for(let sample=0;sample<=16;sample++){
    const x=a.x+(b.x-a.x)*sample/16,z=a.z+(b.z-a.z)*sample/16;
    if(session.field.fluidInside(x,z))wet++;
    if(nav.workerSurface(x,z)>session.field.surface(x,z))clamped++;
    for(const [dx,dz] of offsets){
     const px=x+dx,pz=z+dz,at=nav.workerSurface;
     assert(Math.hypot(at(px+.8,pz)-at(px-.8,pz),at(px,pz+.8)-at(px,pz-.8))/1.6<=.5);
    }
   }
  }
  assert(clamped>0);
  if(canyon)assert(wet>0);else assert.equal(wet,0);
  session.actorSectorRevision({worker:false,species:'warthog'});
  assert.equal(w.spatial_worker_wading_segment_clear(origin.x,origin.z,origin.x,origin.z,1.1),-2);

  state.tutorial.step='done';pause(state,'hiring');hire(state,'native-wading-hire',{olderFemale:1});
  assert.ok(state.ledger.entries['native-wading-hire']);assert.equal(state.workers.length,1);
  const worker=state.workers[0],actor=Number(worker.id.split('-').at(-1));
  const planner=createEventDrivenTaskPlanner(session);planner.resetFromState(state);
  const stopTasks=planner.observeTasks(state),stopWorld=planner.observeWorld(state);
  try{
   assert.equal(w.spatial_body_upsert(1,worker.x,worker.z,.28,0,1),1);
   assert.equal(w.nav_gate_bind_worker(actor,1),1);
   const request=planner.requestNativeFarmArrivalResources(state,worker).request;
   assert.equal(planner.commitNativeCausalClock().status,'committed');
   const prepared=planner.prepareNativeFarmArrivalRouteProposal(request,{urgent:false});assert.equal(prepared.status,'proposed');
   const proposal=prepared.proposal;
   if(canyon)assert(proposal.points.some((x,i)=>i%2===0&&session.field.fluidInside(x,proposal.points[i+1])));
   const scene=new Scene(),material=new MeshBasicMaterial(),residency=createWebGpuTerrainResidency({scene,material,waterMaterial:material});
   const terrain=createConfirmedTerrainSupport({residency,biome}),chunks=[];
   let motion;
   try{
    for(const key of session.core.captureResidentChunks().keys){
     const [cx,cz]=key.split(',').map(Number);
     assert.ok(session.core.selectChunk(cx,cz)>=0);
     assert.ok(residency.replace(session.core.chunkPayload(),1,'wading'));
     chunks.push({cx,cz,revision:1});
    }
    const terrainManifest={epoch:'wading',chunks},support=terrain.prepareNativeFarmArrivalProposal(proposal,{terrainManifest});
    assert.ok(support?.valid(),'the visible terrain pair certifies the full Farm timetable');
    motion=createNativeFarmArrivalGpuMotion({actorId:worker.id,support,heightOffset:.025});
    const pointHeight=createActorTerrainSampler(residency,{workerBiome:biome});
    let lifted=0,maxLift=0;
    for(const part of support.actor.segments){
     for(const fraction of [.05,.31,.53,.85]){
      const at=part.t0+(part.t1-part.t0)*fraction,x=part.x0+(part.x1-part.x0)*fraction,z=part.z0+(part.z1-part.z0)*fraction;
      const y=part.y0+(part.y1-part.y0)*fraction,authoritative=nav.actorSurface(x,z);
      assert.ok(Math.abs(y-authoritative)<.0001,`native worker height at ${x},${z}`);
      assert.ok(Math.abs(pointHeight(x,z)-authoritative)<.0001,'ordinary pose uses the same support');
      const picked=motion.sample(at);
      assert.ok(Math.abs(picked.y-authoritative-.025)<.0001,'picking reads the submitted route table at the wet height');
      assert.ok(Math.abs(picked.x-x)<.0001&&Math.abs(picked.z-z)<.0001);
      const lift=y-residency.surface(x,z);
      if(lift>.05)lifted++;
      maxLift=Math.max(maxLift,lift);
     }
    }
    if(canyon)assert.ok(lifted>0&&maxLift>.5,`expected a submerged crossing, observed ${lifted} lifted samples at up to ${maxLift} m`);
    else assert.equal(lifted,0);
    t.diagnostic(JSON.stringify({biome,pthread:!!threaded,pieces:support.actor.segments.length,lifted,maxLift}));
   }finally{motion?.dispose();terrain.dispose();residency.dispose();material.dispose();}
   assert.equal(w.nav_intent_barrier_proposal_ticket(),1);
   const tuple=new Float64Array(w.memory.buffer,w.nav_intent_barrier_proposal_ticket_ptr(),6).slice();
   assert.equal(w.nav_farm_arrival_route_proposal_commit_bound(...tuple.subarray(0,5),proposal.ticket.ticket),1);
   assert.equal(planner.beginNativeRouteExecution().status,'started');
   assert.equal(planner.commitNativeCausalClock().status,'committed');
   const first=planner.nativeFarmArrivalRouteExecution(actor);
   assert.deepEqual([first.bodyId,first.x,first.z],[1,origin.x,origin.z]);
   state.elapsed=proposal.endTime;assert.equal(planner.advanceNativeRouteExecution(state.elapsed).status,'advanced');
   const end=planner.nativeFarmArrivalRouteExecution(actor);
   assert.equal(end.bodyId,first.bodyId);assert.equal(end.arrived,true);
   assert.deepEqual([end.x,end.z],[proposal.destination.x,proposal.destination.z]);
   if(canyon){
    const {assignmentSequence,routeHandle}=end.nativeRoute;
    assert.equal(w.nav_intent_farm_arrival_home_request(actor,w.nav_intent_session(),assignmentSequence,
      routeHandle.generation,1,origin.x,origin.z),1);
    assert.equal(planner.commitNativeCausalClock().status,'committed');
    const home=planner.prepareNativeHomeRouteProposal(planner.nativeHomeRequestReference(actor));
    assert.equal(home.status,'proposed');
    assert(home.proposal.points.some((x,i)=>i%2===0&&session.field.fluidInside(x,home.proposal.points[i+1])));
    const acquire=proposal=>{
     const boundary=new Float64Array(w.memory.buffer,w.nav_intent_barrier_proposal_ticket_ptr(),6).slice();
     assert.equal(w.nav_home_route_proposal_commit_bound(...boundary.subarray(0,5),proposal.ticket.ticket),1);
     assert.equal(planner.beginNativeRouteExecution().status,'started');
     assert.equal(planner.commitNativeCausalClock().status,'committed');
    };
    acquire(home.proposal);
    state.elapsed=home.proposal.startTime+.1;
    assert.equal(planner.advanceNativeRouteExecution(state.elapsed).status,'advanced');
    const walking=planner.nativeHomeRouteExecution(actor),old=walking.nativeRoute;
    assert.equal(walking.arrived,false);
    const originClear=(x,z)=>w.nav_flight_center_origin_clear(old.routeHandle.session,actor,old.assignmentSequence,x,z,1.1);
    assert.equal(originClear(walking.x,walking.z),0);
    assert.equal(originClear(walking.x+10,walking.z),1);
    assert.equal(w.nav_intent_home_flight_request(actor,old.routeHandle.session,old.assignmentSequence,old.routeHandle.generation+1,6),-2);
    assert.equal(planner.requestNativeMovingHomeFlight({...walking,walkPhase:walking.walkPhase+.1},6),null);
    assert.deepEqual(planner.nativeHomeRouteExecution(actor),walking);
    planner.intentChanges();
    assert.equal(planner.commitNativeCausalClock().status,'committed');
    const baseline=planner.nativeIntentControlBaseline();
    const control=createNativeRouteControl({authorityEpoch:baseline.authorityEpoch,initialSequence:baseline.sequence,initialTime:baseline.effectiveTime,routes:baseline.routes});
    control.acceptClock({...baseline.clock,anchorLogicalTime:baseline.clock.committedThrough,anchorAbsoluteMs:1000},{baseline:true});
    const syncClock=()=>{
     const clock=planner.nativeCausalClock(),previous=control.status().clock;
     if(clock.clockSequence!==previous.clockSequence)control.acceptClock({...clock,
      anchorLogicalTime:clock.reanchor?clock.committedThrough:previous.anchorLogicalTime,anchorAbsoluteMs:1000});
    };
    control.installHomes(baseline.worldBoundary,baseline.nativeHomes,{bootstrap:true});
    const lease=control.admitHome(walking.binding.reference);
    assert(lease.isCurrent());
    const source=planner.requestNativeMovingHomeFlight(walking,6);
    assert.equal(source.homeFlightSourceSequence,old.assignmentSequence);
    assert.equal(source.bodyId,walking.bodyId);
    assert.equal(source.requestedAt,state.elapsed);
    assert.equal(source.raidSpawnSequence,6);
    for(const key of ['x','z','yaw','runPhase','walkPhase','carryPhase','runRemaining'])assert.equal(source.pose[key],walking[key]);
    assert.equal(planner.nativeHomeRouteExecution(actor),null);
    assert.equal(w.nav_intent_home_flight_request(actor,old.routeHandle.session,old.assignmentSequence,old.routeHandle.generation,6),1);
    assert.equal(w.nav_intent_home_flight_request(actor,old.routeHandle.session,old.assignmentSequence,old.routeHandle.generation,7),-2);
    assert.equal(w.spatial_body_count(),1);
    assert.equal(planner.commitNativeCausalClock().status,'committed');
    const [handoff,...extra]=planner.intentChanges();
    assert.equal(extra.length,0);
    assert.equal(handoff.type,'RouteInvalidated');
    assert.deepEqual(handoff.revokedRouteHandle,old.routeHandle);
    assert.deepEqual(handoff.homeRequest,source);
    assert.throws(()=>control.accept({...handoff,homeRequest:{...source,bodyId:source.bodyId+1}}),/acquired Home source/);
    assert(lease.isCurrent());
    control.accept(handoff);
    assert.equal(lease.isCurrent(),false);
    syncClock();
    const flight=planner.prepareNativeHomeRouteProposal(source);
    assert.equal(flight.status,'proposed');
    assert.equal(lease.canQuiesceForHomeFlight(flight.proposal.nativeHome),true);
    assert.equal(lease.canQuiesceForHomeFlight(home.proposal.nativeHome),false);
    assert.equal(lease.canQuiesceForHomeFlight({...flight.proposal.nativeHome,sourceRequest:{...source,raidSpawnSequence:7}}),false);
    assert.equal(flight.proposal.runSpeed,1.6*1.5);
    assert.equal(flight.proposal.runDistance,flight.proposal.distance);
    assert.notEqual(flight.proposal.nativeHome.expectedRouteHandle.generation,old.routeHandle.generation);
    const fresh=control.admitHome(flight.proposal.nativeHome,{preparingWorldBoundary:flight.proposal.worldBoundary});
    assert.equal(fresh.isPrepared(),true);
    assert.equal(fresh.isCurrent(),false);
    acquire(flight.proposal);
    for(const event of planner.intentChanges())control.accept(event);
    syncClock();
    const binding=planner.nativeHomeRouteBinding(actor);
    assert.equal(control.installHomes(binding.reference.worldBoundary,[binding]),1);
    assert.equal(fresh.isCurrent(),true);
    assert.equal(lease.isCurrent(),false);
    assert.equal(lease.canQuiesceForHomeFlight(flight.proposal.nativeHome),false);
    control.dispose();
    state.elapsed=flight.proposal.startTime+.1;
    assert.equal(planner.advanceNativeRouteExecution(state.elapsed).status,'advanced');
    const executed=planner.nativeHomeRouteExecution(actor);
    assert.equal(executed.bodyId,walking.bodyId);
    assert.equal(executed.currentSpeed,flight.proposal.runSpeed);
    assert.equal(executed.runRemaining,walking.runRemaining);
   }
  }finally{stopWorld();stopTasks();}
  // A narrow obstacle still blocks the exact route even between samples.
  session.actorSectorRevision({worker:true});
  const a=points[6],b=points[7],x=(a.x+b.x)/2,z=(a.z+b.z)/2;
  assert.ok(session.core.addPolygon([{x:x-.01,z:z-.01},{x:x+.01,z:z-.01},{x:x+.01,z:z+.01},{x:x-.01,z:z+.01}])>0);
  session.actorSectorRevision({worker:true});assert.equal(clear(a,b),0);
 }finally{await opening.dispose();}
});

const firstNightApproaches=[
 {biome:'gran-canon',bounds:[-168,24,72,264],origin:[-33.57818450927734,150.57230564951897],end:[-31.87076168700896,142.17926758526997]},
 {biome:'gran-rio',bounds:[-24,-120,216,120],origin:[95.39664958143923,36.458390492557335]},
 {biome:'volcanes',bounds:[-24,-120,216,120],origin:[95.39664958143923,36.458390492557335]}
];
for(const {biome,bounds,origin,end:expected} of firstNightApproaches)for(const threaded of [false,true])test(`the ${biome} first-night approach stages Route26 and still rejects a new solid${threaded?' in pthread':''}`,async()=>{
 const runtimeFactory=threaded?async()=>createThreadedSpatialWorld((await import('../public/wild-engine/spatial-threaded.mjs')).default):null;
 const opening=await createSpatialCampaignOpening({biome,seed:712,culture:'mapungubwe',runtimeFactory});
 try{
  const {state,session,nav}=opening,[center]=state.structures,w=session.core.wasm;
  nav.setActiveBounds(bounds);
  const animal={id:'animal-5',species:'warthog',x:origin[0],z:origin[1],radius:1.1};
  const approach=reachableApproach(animal,center,nav);
  assert(approach?.path.length);
  if(expected)assert.deepEqual([approach.point.x,approach.point.z],expected);
  const planner=createEventDrivenTaskPlanner(session);planner.resetFromState(state);
  session.actorSectorRevision({worker:false,species:animal.species});
  assert.equal(w.spatial_body_upsert(1,animal.x,animal.z,animal.radius,1,1),1);
  const input=new Float32Array(w.memory.buffer,w.nav_intent_attack_route_input_ptr(approach.path.length),approach.path.length*2);
  approach.path.forEach(({x,z},i)=>{input[i*2]=x;input[i*2+1]=z;});
  const nativeSession=w.nav_intent_session();
  assert.equal(w.nav_animal_plan_center_birth(nativeSession,5,2,1,approach.path.length,approach.point.x,approach.point.z,0,0),1);
  assert.equal(planner.commitNativeCausalClock().status,'committed');
  const request=planner.nativeAnimalCropState(animal.id);
  assert.equal(w.nav_animal_route_proposal_stage(5,nativeSession,request.requestSequence),1);
  assert.equal(w.nav_intent_barrier_proposal_ticket(),1);
  const tuple=new Float64Array(w.memory.buffer,w.nav_intent_barrier_proposal_ticket_ptr(),6).slice();
  assert.equal(w.nav_animal_route_proposal_cancel(nativeSession,tuple[1]),1);
  const [end]=approach.path,{x,z}={x:(animal.x+end.x)/2,z:(animal.z+end.z)/2};
  assert.ok(session.core.addPolygon([{x:x-.01,z:z-.01},{x:x+.01,z:z-.01},{x:x+.01,z:z+.01},{x:x-.01,z:z+.01}])>0);
  assert.equal(w.nav_animal_route_proposal_stage(5,nativeSession,request.requestSequence),-7);
  assert.equal(w.nav_intent_timing_rejection(),1);
 }finally{await opening.dispose();}
});
