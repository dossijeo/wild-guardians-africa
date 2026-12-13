import test from 'node:test';
import assert from 'node:assert/strict';
import {copyNativeRecoveryGroup} from '../src/world/native-worker-route-recovery.js';
import {createNativeRouteControl} from '../src/rendering/native-route-control.js';
import {evaluateRemoteClock} from '../src/rendering/remote-presentation-clock.js';
import {centerRuinAnimalOwners,centerSource,sameCenter} from '../src/world/native-center-ruin-source.js';
import {CENTER_GEOMETRIES} from '../src/world/center-geometries.js';

const handle=(generation=1,authorityEpoch='authority-a')=>({authorityEpoch,
  session:1,slot:0,generation});
const assigned=(sequence=1,actorId=7,routeHandle=handle())=>({protocolVersion:2,
  authorityEpoch:'authority-a',type:'RouteAssigned',sequence,actorId,
  effectiveTime:10,routeHandle,revokedRouteHandle:null});
const revoked=(sequence=2,actorId=7,routeHandle=handle(),effectiveTime=12)=>({
  ...assigned(sequence,actorId),type:'RouteInvalidated',effectiveTime,
  routeHandle:null,revokedRouteHandle:routeHandle});
const descriptor=(assignmentSequence=1,actorId=7,routeHandle=handle())=>({
  actorId,routeHandle,assignmentSequence});

test('native revocation changes only its admitted version and rejects a late load',()=>{
  const control=createNativeRouteControl({authorityEpoch:'authority-a'});
  control.accept(assigned());
  const first=control.admit(descriptor());
  control.accept(assigned(2,8,{...handle(),slot:1}));
  const other=control.admit(descriptor(2,8,{...handle(),slot:1}));
  control.accept(revoked(3));
  assert.equal(first.safeUntil,12);
  assert.equal(other.safeUntil,Infinity);
  assert.throws(()=>control.admit(descriptor()),/obsolete or unauthorized/);
  control.accept({...assigned(4,7,handle(3)),effectiveTime:12});
  assert.throws(()=>control.admit(descriptor()),/obsolete or unauthorized/);
  assert.equal(control.admit(descriptor(4,7,handle(3))).safeUntil,Infinity);
  assert.equal(first.safeUntil,12,'new resources cannot extend a revoked version');
});

test('an old authority epoch cannot authorize a repeating native tuple',()=>{
  const control=createNativeRouteControl({authorityEpoch:'authority-b'});
  assert.equal(control.accept(assigned()),false);
  assert.equal(control.status().sequence,0);
  assert.throws(()=>control.admit(descriptor()),/unauthorized/);
});

test('order gaps, wrong handles and missing revocations change nothing',()=>{
  const control=createNativeRouteControl({authorityEpoch:'authority-a'});
  control.accept(assigned());
  const before=control.status(),record=control.admit(descriptor());
  assert.throws(()=>control.accept(revoked(3)),/order or time/);
  assert.throws(()=>control.accept(revoked(2,7,handle(99))),/active version/);
  assert.throws(()=>control.accept(assigned(2,7,handle(3))),/previous revocation/);
  assert.throws(()=>control.accept({...revoked(),type:'IntentChanged',
    revokedRouteHandle:null}),/active route revocation/);
  assert.equal(control.status().sequence,before.sequence);
  assert.equal(record.safeUntil,Infinity);
});

test('late critical revocation fails instead of cosmetically rewinding a route',()=>{
  const control=createNativeRouteControl({authorityEpoch:'authority-a'});
  control.accept(assigned());
  const record=control.admit(descriptor());
  record.lastDrawTime=12.5;
  assert.throws(()=>control.accept(revoked()),
    error=>error.code==='native-route-revocation-late');
  control.dispose();
  assert.equal(record.safeUntil,12.5);
  assert.equal(control.status().closed,true);
  assert.throws(()=>control.admit(descriptor()),/closed/);
});

test('a coherent native replacement revokes the old record and admits the new one',()=>{
  const control=createNativeRouteControl({authorityEpoch:'authority-a'});
  control.accept(assigned());
  const record=control.admit(descriptor());
  control.accept({...assigned(2,7,handle(3)),type:'RouteReplaced',
    effectiveTime:12,revokedRouteHandle:handle()});
  assert.equal(record.safeUntil,12);
  assert.equal(control.admit(descriptor(2,7,handle(3))).safeUntil,Infinity);
});

test('bootstrap accepts current native permissions without replaying retired assignments',()=>{
  const route={...descriptor(3),startTime:10};
  const control=createNativeRouteControl({authorityEpoch:'authority-a',
    initialSequence:9,initialTime:12,routes:[route]});
  const record=control.admit(route);
  assert.equal(record.startTime,10);
  assert.equal(control.status().sequence,9);
  control.accept(revoked(10,7,handle(),12));
  assert.equal(record.safeUntil,12);
  assert.throws(()=>control.accept(assigned(1)),/order or time/);
  assert.throws(()=>createNativeRouteControl({authorityEpoch:'authority-a',
    initialSequence:9,initialTime:12,routes:[route,route]}),/baseline/);
  assert.throws(()=>createNativeRouteControl({authorityEpoch:'authority-a',
    initialSequence:2,initialTime:12,routes:[route]}),/baseline/);
});

const clock=(clockSequence=1,committedThrough=10,extra={})=>({protocolVersion:2,clockVersion:1,authorityEpoch:'authority-a',
 nativeSession:1,clockSequence,intentSequence:1,committedThrough,rate:1,paused:false,reanchor:true,anchorLogicalTime:10,anchorAbsoluteMs:1000,...extra});
test('shared ruin proves the exact pending retreats separately from acquired Draw clocks',()=>{
 const pending=(actorId,bodyId,requestSequence)=>({version:1,authorityEpoch:'authority-a',nativeSession:1,
  purpose:'retreat',actorId,bodyId,requestSequence,x:actorId,z:60,yaw:0,phase:4,radius:1.1,
  targetX:actorId,targetZ:110,targetId:null,centerId:null,centerX:null,centerZ:null});
 const pendingRoutes=[pending(8,3,1),pending(9,4,2)];
 const previous={version:1,authorityEpoch:'authority-a',nativeSession:1,ticket:1,effectiveTime:10};
 const reference={...pending(7,2,3),worldBoundary:previous,sourceControlSequence:3,kind:26,slot:0,generation:4,endTime:15};
 const retreat={version:1,reference,preparedReference:reference,assignmentSequence:4};
 const input={boundary:{...previous,ticket:2},previous,initialClock:1,intent:4,center:'structure-4',polygon:9,
  end:10.02,footprint:Array(48).fill(1),revisions:[1,2,3],retreat,retreatPeers:[],pendingRoutes};
 const source=centerSource(input);
 assert.equal(centerRuinAnimalOwners(source).length,1);
 for(const {hull} of Object.values(CENTER_GEOMETRIES)){
  const footprint=hull.flat().map(Math.fround);
  const authored=centerSource({...input,footprint});
  assert.deepEqual(authored.footprint,footprint);
  assert(Object.isFrozen(authored.footprint));
  assert.throws(()=>centerSource({...input,footprint:[...footprint,0]}),/Invalid center removal evidence/);
  assert.throws(()=>centerSource({...input,footprint:[0.1,...footprint.slice(1)]}),/Invalid center removal evidence/);
 }
 assert(Object.isFrozen(source.pendingRoutes)&&source.pendingRoutes.every(Object.isFrozen));
 for(const bad of [{pendingRoutes:[]},{pendingRoutes:[pending(7,3,1)]},{pendingRoutes:[pending(8,2,1)]},
  {pendingRoutes:[pending(8,3,4)]},{pendingRoutes:[pending(8,3,5)]},{pendingRoutes:[...pendingRoutes].reverse()},
  {pendingRoutes:[{...pendingRoutes[0],nativeSession:2}]},{retreatPeers:undefined}])
   assert.throws(()=>centerSource({...input,...bad}),/Invalid center removal pending route/);
 const control=createNativeRouteControl({authorityEpoch:'authority-a',initialTime:10,initialSequence:4,initialNativeSession:1,
  pendingAnimalCropCohort:{version:2,at:10,requests:pendingRoutes}});
 control.acceptClock(clock(1,10,{intentSequence:4}));
 assert.equal(control.centerRuinStationaryMembersCurrent(source),true);
 for(const changed of [undefined,pendingRoutes.slice(1),[{...pendingRoutes[0],phase:5},pendingRoutes[1]],
  [{...pendingRoutes[0],targetZ:120},pendingRoutes[1]],[...pendingRoutes,pending(10,5,3)]]){
   const other=centerSource({...input,pendingRoutes:changed});
   assert.equal(sameCenter(source,other),false);
   assert.equal(control.centerRuinStationaryMembersCurrent(other),false);
 }
});
test('center removal keeps the waiting pose, its origin and exit separate from pending assignments',()=>{
 const body={actorId:7,bodyId:2,x:4,z:50,exitX:4,exitZ:55,radius:1.1,yaw:0,phase:0,at:9};
 const waiting={raidSpawnSequence:5,centerId:4,centerX:60,centerZ:0,bodies:[body]};
 const pending={version:1,authorityEpoch:'authority-a',nativeSession:1,purpose:'retreat',actorId:8,bodyId:3,
  requestSequence:1,x:8,z:60,yaw:0,phase:4,radius:1.1,targetX:8,targetZ:110,targetId:null,centerId:null,centerX:null,centerZ:null};
 const previous={version:1,authorityEpoch:'authority-a',nativeSession:1,ticket:1,effectiveTime:10};
 const proposal={boundary:{...previous,ticket:2},previous,initialClock:1,intent:1,center:'structure-4',polygon:9,
  end:10.02,footprint:Array(48).fill(1),revisions:[1,2,3],retreatPeers:[],pendingRoutes:[pending],
  waiting:{raidSpawnSequence:5,bodies:[{...body,since:9.02,quota:3}]}};
 const control=createNativeRouteControl({authorityEpoch:'authority-a',initialTime:10,initialSequence:1,initialNativeSession:1,
  pendingAnimalCropCohort:{version:2,at:10,requests:[pending],waiting}});
 control.acceptClock(clock());
 const matches=value=>control.centerRuinStationaryMembersCurrent(centerSource(value));
 assert(matches(proposal));
 assert(!matches({...proposal,waiting:undefined}));
 assert(!matches({...proposal,waiting:{...proposal.waiting,raidSpawnSequence:6}}));
 for(const change of [{actorId:9},{bodyId:5},{x:4.1},{at:8.99},{radius:1.2},{yaw:.1},{exitZ:56}]){
  const copy=structuredClone(proposal);
  Object.assign(copy.waiting.bodies[0],change);
  assert(!matches(copy));
 }
});

test('a live crop wave publishes its complete ordered census before the clock covers it',()=>{
  const control=createNativeRouteControl({authorityEpoch:'authority-a',initialTime:10});
  control.acceptClock(clock(1,10,{intentSequence:0}));
  const request=(actorId,bodyId,targetId,requestSequence)=>({version:1,actorId,bodyId,targetId,centerId:4,
    centerX:60,centerZ:0,targetX:60+bodyId,targetZ:3,x:110+bodyId*4,z:10,radius:1.1,yaw:0,phase:0,
    authorityEpoch:'authority-a',nativeSession:1,requestSequence});
  const first=request(7,2,12,1),second=request(8,3,13,2);
  const change=q=>({...assigned(q.requestSequence,q.actorId),type:'IntentChanged',state:6,
    targetId:q.targetId,routeHandle:null,pendingAnimalCrop:q});
  const born={version:1,raidSpawnSequence:65,at:10,requests:[first,second]};
  for(const cropWaveBirth of [{...born,requests:[first,{...second,bodyId:2}]},
    {...born,requests:[first,{...second,targetId:12}]},
    {...born,requests:[first,{...second,requestSequence:3}]}]){
    assert.throws(()=>control.accept({...change(first),cropWaveBirth}),/crop cohort|wave has another/);
    assert.equal(control.status().sequence,0);
  }
  assert.throws(()=>control.accept({...change({...first,bodyId:4}),cropWaveBirth:born}),/differs from the born cohort/);
  assert.equal(control.accept({...change(first),cropWaveBirth:born}),true);
  assert.throws(()=>control.acceptClock(clock(2,10,{reanchor:false})),/partial live crop wave/);
  assert.throws(()=>control.accept(change({...second,x:121})),/differs from the born cohort/);
  assert.equal(control.accept(change(second)),true);
  assert.equal(control.acceptClock(clock(2,10,{intentSequence:2,reanchor:false})),true);
  assert.equal(control.status().active,0);
  for(const q of [first,second]){
    const worldBoundary={version:1,authorityEpoch:'authority-a',nativeSession:1,ticket:1,effectiveTime:10};
    const permit=control.admitAnimalCrop({...q,kind:26,worldBoundary,sourceControlSequence:2,slot:q.bodyId,
      generation:2,endTime:12},{preparingWorldBoundary:worldBoundary});
    assert.equal(permit.isPrepared(),true);
    assert.equal(permit.isCurrent(),false);
  }
});
test('a live wave waiting body can request only its exact original body and pose',()=>{
 const control=createNativeRouteControl({authorityEpoch:'authority-a',initialTime:10});
 control.acceptClock(clock(1,10,{intentSequence:0}));
 const q={version:1,authorityEpoch:'authority-a',nativeSession:1,actorId:7,bodyId:2,targetId:12,centerId:4,
  centerX:60,centerZ:0,targetX:62,targetZ:3,x:118,z:10,radius:1.1,yaw:0,phase:0,requestSequence:1};
 const change=(request,time)=>({...assigned(request.requestSequence,request.actorId),type:'IntentChanged',state:6,
  targetId:request.targetId,routeHandle:null,pendingAnimalCrop:request,effectiveTime:time});
 const standing={actorId:8,bodyId:3,x:122,z:10,radius:1.1,yaw:0,phase:0,exitX:125,exitZ:10};
 const retiring={...standing,actorId:9,bodyId:4,z:14,exitZ:14};
 const birth={version:1,raidSpawnSequence:65,at:10,requests:[q],waiting:[standing,retiring]};
 assert.throws(()=>control.accept({...change(q,10),cropWaveBirth:{...birth,waiting:[{...standing,bodyId:q.bodyId}]}}),/invalid waiting body/);
 assert.equal(control.accept({...change(q,10),cropWaveBirth:birth}),true);
 assert.equal(control.acceptClock(clock(2,10,{intentSequence:1,reanchor:false})),true);
 const next={...q,...standing,requestSequence:2,targetId:13,targetX:64};
 for(const corrupt of [{bodyId:2},{x:standing.x+.1},{targetId:12},{phase:.1},{yaw:1}])
  assert.throws(()=>control.accept(change({...next,...corrupt},10.1)),/differs from its waiting body/);
 assert.equal(control.status().sequence,1);
 assert.equal(control.accept(change(next,10.1)),true);
 assert.equal(control.acceptClock(clock(3,10.1,{intentSequence:2,reanchor:false})),true);
 const worldBoundary={version:1,authorityEpoch:'authority-a',nativeSession:1,ticket:1,effectiveTime:10.1};
 const permit=control.admitAnimalCrop({...next,kind:26,worldBoundary,sourceControlSequence:2,slot:1,generation:3,endTime:12},
  {preparingWorldBoundary:worldBoundary});
 assert.equal(permit.isPrepared(),true);
 assert.equal(permit.isCurrent(),false);
 const retreat={...q,...retiring,requestSequence:3,purpose:'retreat',targetId:null,centerId:null,centerX:null,centerZ:null,
  targetX:retiring.exitX,targetZ:retiring.exitZ};
 assert.throws(()=>control.accept(change({...retreat,targetZ:10},10.2)),/differs from its waiting body/);
 assert.throws(()=>control.accept(change({...retreat,bodyId:standing.bodyId},10.2)),/differs from its waiting body/);
 assert.equal(control.accept(change(retreat,10.2)),true);
 assert.equal(control.acceptClock(clock(4,10.2,{intentSequence:3,reanchor:false})),true);
 const exitWorld={...worldBoundary,effectiveTime:10.2};
 const exitPermit=control.admitAnimalCrop({...retreat,kind:26,worldBoundary:exitWorld,sourceControlSequence:3,slot:2,generation:3,endTime:11},
  {preparingWorldBoundary:exitWorld});
 assert.equal(exitPermit.isPrepared(),true);
 assert.equal(exitPermit.isCurrent(),false);
});
test('a stationary wave with a center can prepare a route only from its published body',()=>{
 const control=createNativeRouteControl({authorityEpoch:'authority-a',initialTime:10});
 control.acceptClock(clock(1,10,{intentSequence:0}));
 const actorId=8,bodyId=3;
 const body={actorId,bodyId,x:122,z:10,radius:1.2,yaw:0,phase:0,exitX:125,exitZ:10};
 const center={centerId:4,centerX:60,centerZ:0};
 const cropWaveBirth={version:1,raidSpawnSequence:65,at:10,requests:[],waiting:[body],waitingCenter:center};
 const birth={...assigned(1,actorId,null),type:'IntentChanged',state:0,taskId:null,targetId:null,cropWaveBirth};
 const request={version:1,authorityEpoch:'authority-a',nativeSession:1,...body,...center,
  targetId:13,targetX:64,targetZ:3,requestSequence:2};
 const change=q=>({...assigned(2,actorId,null),type:'IntentChanged',state:6,
  targetId:q.targetId,pendingAnimalCrop:q,effectiveTime:10.1});
 assert.throws(()=>control.accept({...birth,cropWaveBirth:{...cropWaveBirth,waitingCenter:{...center,centerId:0}}}),/Invalid waiting crop wave center/);
 assert.throws(()=>control.accept({...birth,targetId:13}),/Stationary crop birth cannot authorize an intent/);
 assert.equal(control.accept(birth),true);
 assert.equal(control.status().active,0);
 assert.equal(control.acceptClock(clock(2,10,{intentSequence:1,reanchor:false})),true);
 for(const wrong of [{bodyId:2},{x:121},{phase:.01},{centerId:5},{centerZ:1}])
  assert.throws(()=>control.accept(change({...request,...wrong})),/differs from its waiting body/);
 assert.equal(control.accept(change(request)),true);
 assert.equal(control.acceptClock(clock(3,10.1,{intentSequence:2,reanchor:false})),true);
 const worldBoundary={version:1,authorityEpoch:'authority-a',nativeSession:1,ticket:1,effectiveTime:10.1};
 const permit=control.admitAnimalCrop({...request,kind:26,worldBoundary,sourceControlSequence:2,slot:1,generation:3,endTime:12},
  {preparingWorldBoundary:worldBoundary});
 assert.equal(permit.isPrepared(),true);
 assert.equal(permit.isCurrent(),false);
});

test('a live center birth requires a fresh actor in the same empty causal cohort',()=>{
  const config={authorityEpoch:'authority-a',initialTime:10};
  const request={version:1,purpose:'center',actorId:7,bodyId:2,targetId:4,centerId:4,
    centerX:60,centerZ:0,targetX:60,targetZ:0,x:110,z:10,radius:1.1,yaw:0,phase:0,
    authorityEpoch:'authority-a',nativeSession:1,requestSequence:1};
  const birth={...assigned(),type:'IntentChanged',state:6,targetId:4,routeHandle:null,pendingAnimalCrop:request};
  const empty=createNativeRouteControl(config);
  assert.throws(()=>empty.accept(birth),/empty causal cohort/);
  empty.acceptClock(clock(1,10,{intentSequence:0}));
  for(const change of [{nativeSession:2},{actorId:8},{requestSequence:2}]){
    const before=empty.status();
    assert.throws(()=>empty.accept({...birth,pendingAnimalCrop:{...request,...change}}),/empty causal cohort/);
    assert.deepEqual(empty.status(),before);
  }
  assert.equal(empty.accept(birth),true);
  assert.equal(empty.status().sequence,1);
  assert.equal(empty.status().active,0);
  assert.throws(()=>empty.accept({...birth,sequence:2,pendingAnimalCrop:{...request,requestSequence:2}}),/empty causal cohort/);
});

test('live and recovered wave members can share a center or attack separate registered sites',()=>{
 const control=createNativeRouteControl({authorityEpoch:'authority-a',initialTime:10});
 assert.equal(control.acceptClock(clock(1,10,{intentSequence:0})),true);
 const first={version:1,authorityEpoch:'authority-a',nativeSession:1,purpose:'center',actorId:7,bodyId:2,
  targetId:4,centerId:4,targetX:60,centerX:60,targetZ:0,centerZ:0,x:116,z:10,radius:1.1,yaw:0,phase:0,requestSequence:1};
 const second={...first,actorId:8,bodyId:3,x:120,requestSequence:2};
 const waiting={actorId:9,bodyId:4,x:124,z:10,radius:1.1,yaw:0,phase:0,exitX:124,exitZ:13};
 const change=(q,at=10)=>({...assigned(q.requestSequence,q.actorId),type:'IntentChanged',state:6,
  routeHandle:null,targetId:q.targetId,effectiveTime:at,pendingAnimalCrop:q});
 const aside={...second,targetId:5,centerId:5,centerX:80,targetX:80};
 const birth={version:1,raidSpawnSequence:65,at:10,requests:[first,aside],waiting:[waiting]};
 const pending=q=>copyNativeRecoveryGroup({version:2,members:[],cropWave:{version:1,raidId:'raid-test',at:10,
   pending:[first,q],finished:[],unacquired:true}},null);
 assert.equal(pending(aside).cropWave.pending.length,2);
 assert.equal(pending(second).cropWave.pending.length,2);
 const foreign=q=>({...q,targetId:5,centerId:5});
 for(const forged of [foreign(second),{...second,centerX:80,targetX:80}]){
  assert.throws(()=>pending(forged),/another center/);
  assert.throws(()=>control.accept({...change(first),cropWaveBirth:{...birth,requests:[first,forged]}}),/another center/);
 }
 assert.equal(control.status().sequence,0);
 assert.equal(control.accept({...change(first),cropWaveBirth:birth}),true);
 assert.equal(control.accept(change(aside)),true);
 assert.equal(control.acceptClock(clock(2,10,{intentSequence:2,reanchor:false})),true);
 const third={...first,...waiting,requestSequence:3};
 assert.throws(()=>control.accept(change(foreign(third),10.05)),/differs from its waiting body/);
 assert.equal(control.status().sequence,2);
 assert.equal(control.accept(change(third,10.05)),true);
 assert.equal(control.status().active,0);
});
test('the first-impact checkpoint creates a stationary worker owner only at a fresh baseline',()=>{
 const impact={version:1,actorId:9,bodyId:1,spawn:31,hit:32,at:9.5};
 const request={version:1,purpose:'center',actorId:7,bodyId:2,targetId:4,centerId:4,
  centerX:60,centerZ:0,targetX:60,targetZ:0,x:110,z:10,radius:1.1,yaw:0,phase:3,
  authorityEpoch:'authority-a',nativeSession:1,requestSequence:1,restoredWorkerImpact:impact};
 const baseline={authorityEpoch:'authority-a',initialTime:10,initialSequence:1};
 for(const alteration of [{actorId:7},{bodyId:2},{hit:31},{at:11}]){
  assert.throws(()=>createNativeRouteControl({...baseline,pendingAnimalCrop:{...request,
   restoredWorkerImpact:{...impact,...alteration}}}),/restored worker impact|cohort or baseline/);
 }
 const control=createNativeRouteControl({...baseline,pendingAnimalCrop:request});
 control.acceptClock(clock());
 const worldBoundary={version:1,authorityEpoch:'authority-a',nativeSession:1,ticket:1,effectiveTime:10};
 const reference={...request,kind:26,worldBoundary,sourceControlSequence:1,slot:0,generation:2,endTime:12};
 const permit=control.admitAnimalCrop(reference,{preparingWorldBoundary:worldBoundary});
 assert.equal(permit.isPrepared(),true);
 assert.equal(permit.isCurrent(),false);
 assert.throws(()=>control.admit(descriptor(1,9)),/unauthorized/);
 const live=createNativeRouteControl({authorityEpoch:'authority-a',initialTime:10});
 live.acceptClock(clock(1,10,{intentSequence:0}));
 assert.throws(()=>live.accept({...assigned(),type:'IntentChanged',state:6,targetId:4,routeHandle:null,
  pendingAnimalCrop:request}),/requires a fresh baseline/);
});
test('causal control bounds time independently of prepared clocks and accepts pause/rate at non-rewinding native boundaries',()=>{
 const c=createNativeRouteControl({authorityEpoch:'authority-a'});c.accept(assigned());c.acceptClock(clock());
 assert.equal(evaluateRemoteClock(c.clockLease(0),9000),10);
 c.acceptClock(clock(2,11,{reanchor:false}));assert.equal(evaluateRemoteClock(c.clockLease(0),1300),10.3);
 assert.equal(evaluateRemoteClock(c.clockLease(0),9000),11);
 c.acceptClock(clock(3,11,{paused:true,anchorLogicalTime:11,anchorAbsoluteMs:1400}));
 assert.equal(evaluateRemoteClock(c.clockLease(0),9000),11);
 c.acceptClock(clock(4,11,{rate:2,anchorLogicalTime:11,anchorAbsoluteMs:1500}));
 c.acceptClock(clock(5,12,{rate:2,reanchor:false,anchorLogicalTime:11,anchorAbsoluteMs:1500}));
 assert.equal(evaluateRemoteClock(c.clockLease(0),1750),11.5);assert.equal(evaluateRemoteClock(c.clockLease(0),9000),12);
 c.accept(revoked(2,7,handle(),12));assert.equal(c.status().active,0);
});

test('causal clock gaps, old epochs, rewinds and forged reanchors are rejected atomically',()=>{
 for(const extra of [{clockSequence:3},{authorityEpoch:'other'},{nativeSession:2},{intentSequence:2},{committedThrough:9},
  {reanchor:true},{anchorLogicalTime:9},{anchorAbsoluteMs:500},{paused:true,reanchor:false}]){
  const c=createNativeRouteControl({authorityEpoch:'authority-a'});c.accept(assigned());c.acceptClock(clock());const before=c.status();
  assert.throws(()=>c.acceptClock(clock(2,11,{reanchor:false,...extra})),/clock boundary/);assert.deepEqual(c.status(),before);
 }
 const c=createNativeRouteControl({authorityEpoch:'authority-a'});c.accept(assigned());c.admit(descriptor()).lastDrawTime=12;
 assert.throws(()=>c.acceptClock(clock()),/after presented time/);
});

test('only the exact revoked approach makes a late strike obsolete after crop loss',()=>{
 const control=createNativeRouteControl({authorityEpoch:'authority-a',initialTime:10});
 control.acceptClock(clock(1,10,{intentSequence:0}));
 const q={version:1,authorityEpoch:'authority-a',nativeSession:1,actorId:7,bodyId:2,targetId:12,
  centerId:4,centerX:60,centerZ:0,targetX:64,targetZ:3,x:110,z:10,radius:1.1,yaw:0,phase:0,requestSequence:1};
 const peer={...q,actorId:8,bodyId:3,targetId:13,targetX:67,x:116,requestSequence:2};
 const change=r=>({...assigned(r.requestSequence,r.actorId),type:'IntentChanged',state:6,
  targetId:r.targetId,routeHandle:null,pendingAnimalCrop:r});
 control.accept({...change(q),cropWaveBirth:{version:1,raidSpawnSequence:65,at:10,requests:[q,peer]}});
 control.accept(change(peer));
 control.acceptClock(clock(2,10,{intentSequence:2,reanchor:false}));
 const worldBoundary={version:1,authorityEpoch:'authority-a',nativeSession:1,ticket:1,effectiveTime:10};
 const route={...q,kind:26,worldBoundary,sourceControlSequence:2,slot:0,generation:1,endTime:12};
 const terminal={x:65,z:3,phase:2};
 control.accept({...assigned(3),state:1,targetId:12,nativeAnimalCrop:{...route,assignmentSequence:3,routeHandle:handle(),
  center:{x:60,z:0},origin:q,terminal,preparedWorldBoundary:worldBoundary,preparedEndTime:12}});
 control.acceptClock(clock(3,10,{intentSequence:3,reanchor:false}));
 control.installAnimalCrop(worldBoundary,{version:1,reference:route,preparedReference:route,assignmentSequence:3});
 control.acceptClock(clock(4,12,{intentSequence:3,reanchor:false}));
 const strike={...route,...terminal,kind:27,worldBoundary:{...worldBoundary,ticket:2,effectiveTime:12},
  sourceControlSequence:3,routeTicket:1,routeAssignment:3,clip:2,duration:1,endTime:13};
 const prepare=ref=>control.admitAnimalCrop(ref,{preparingWorldBoundary:ref.worldBoundary});
 const permit=prepare(strike);
 assert(permit.isPrepared());
 control.accept({...revoked(4,7,handle(),12.01),state:5,targetId:12,
  waveCropLoss:{version:1,actorId:7,bodyId:2,radius:1.1,at:12.01,handle:handle(),assignmentSequence:3,
   event:65,...terminal,yaw:0,exitX:122,exitZ:11}});
 control.acceptClock(clock(5,12.01,{intentSequence:4,reanchor:false}));
 assert(!permit.isPrepared());
 assert.throws(()=>prepare(strike),{code:'native-route-admission-obsolete'});
 for(const forged of [{targetId:13},{generation:2},{bodyId:3},{phase:1.9},{sourceControlSequence:4}])
  assert.throws(()=>prepare({...strike,...forged}),/lacks its current native source/);
});
