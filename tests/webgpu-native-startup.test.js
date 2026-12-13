import test from 'node:test';
import assert from 'node:assert/strict';
import {MessageChannel} from 'node:worker_threads';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {attachWebGpuNativeResources,publishSavedWaveStartup,savedWaveStartup,civilHomeStartup,pendingCivilFarmStartup,publishCivilFarmGateStartup,publishCivilHomeStartup,publishEncounterMotionStartup,publishPendingCivilFarmStartup,publishSettledMixedFlightStartup,publishShelteredCenterStrikeStartup,settledMixedFlightStartup} from '../src/app/webgpu-native-startup.js';
import {createNativeResourcePreparationConnection} from '../src/simulation/native-resource-preparation-connection.js';
import {attachNativeResourcePreparationEndpoint} from '../src/rendering/native-resource-preparation-receiver.js';

const deferred=()=>{let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});return {promise,resolve,reject};};

test('a pending civil Farm startup publishes at the saved clock until Draw submits its exact origin',async()=>{
 const worker={id:'worker-7',centerId:'structure-2',status:'arriving',
  nativeRouteAdmission:'pending-farm-arrival-resources',x:82.64,z:3};
 const state={elapsed:10,workerNativeAuthorityCheckpoint:{workerLifecycle:1},workers:[worker]};
 const cut=pendingCivilFarmStartup(state);
 assert.deepEqual(cut,{at:10,actorId:7,centerId:2,x:82.64,z:3});
 assert.equal(pendingCivilFarmStartup({...state,raid:{daytime:true}}),null);
 assert.equal(pendingCivilFarmStartup({...state,workers:[{...worker,nativeRouteAdmission:'native-farm-arrival'}]}),null);
 const boundary={authorityEpoch:'farm/1',nativeSession:1,effectiveTime:cut.at};
 const sourceRequest={centerId:cut.centerId,requestedAt:cut.at,pose:{x:cut.x,z:cut.z}};
 const route={actorId:cut.actorId,worldBoundary:boundary,sourceRequest};
 const acquired={nativeFarmArrival:route,semantic:'relative',relativeTime:0,executionEpoch:cut.at};
 const candidates=[[],[{...acquired,nativeFarmArrival:{...route,sourceRequest:{...sourceRequest,centerId:3}}}],
  [{...acquired,relativeTime:.02}],[acquired]];
 const commands=[];
 const result=await publishPendingCivilFarmStartup({cut,isCurrent:()=>true,
  runtime:{async submit(command){commands.push(command);return {elapsed:cut.at};}},
  client:{async inspect(){return {drawExecution:{consumer:{
   nativeCausalClock:{...boundary,committedThrough:cut.at},
   nativeRouteFrame:{sequence:commands.length,clockElapsed:cut.at,bindings:candidates[commands.length-1]}
  }}};}}
 });
 assert.equal(result.farm,acquired);
 assert.deepEqual(commands,Array.from({length:4},()=>({kind:'snapshot'})));
});

test('a saved civil Home publishes at the saved clock and waits for its own submitted origin',async()=>{
 const worker={id:'worker-7',centerId:'structure-2',villageId:'village-1',status:'returning',
  nativeRouteAdmission:'native-home',x:82.64,z:3,heading:-Math.PI/2,runPhase:0,walkPhase:75.5,carryPhase:0,runRemaining:105.8};
 const state={elapsed:319.8,workerNativeAuthorityCheckpoint:{workerLifecycle:1},workers:[worker],
  villages:[{id:'village-1',entry:{x:72,z:0}}]};
 const cut=civilHomeStartup(state);
 assert.equal(cut?.actorId,7);
 assert.equal(civilHomeStartup({...state,raid:{daytime:false}}),null);
 assert.equal(civilHomeStartup({...state,workers:[{...worker,nativeRouteAdmission:'pending-home-resources'}]}),null);
 const boundary={authorityEpoch:'home/1',nativeSession:1,effectiveTime:cut.at};
 const clock={...boundary,committedThrough:cut.at};
 const sourceRequest={requestedAt:cut.at,home:cut.home,pose:cut.pose};
 const home={nativeHome:{actorId:7,worldBoundary:boundary,sourceRequest},
  semantic:'relative',relativeTime:0,executionEpoch:cut.at};
 const commands=[];
 const result=await publishCivilHomeStartup({cut,isCurrent:()=>true,
  runtime:{async submit(command){commands.push(command);return {elapsed:cut.at};}},
  client:{async inspect(){
   const current=commands.length===1?{...home,nativeHome:{...home.nativeHome,
    sourceRequest:{...sourceRequest,pose:{...cut.pose,walkPhase:74}}}}:home;
   return {drawExecution:{consumer:{nativeCausalClock:clock,
    nativeRouteFrame:{sequence:commands.length,clockElapsed:cut.at,bindings:[current]}}}};
  }}});
 assert.equal(result.home,home);
 assert.deepEqual(commands,[{kind:'snapshot'},{kind:'snapshot'}]);
});

function settledFlight(){
 const cut={version:1,at:17,actorId:21,animalId:28,spawnSequence:4,homePath:[{}],gate:{opening:1}};
 const boundary={authorityEpoch:'flight/1',nativeSession:1};
 const clock={...boundary,committedThrough:17};
 const home={nativeHome:{actorId:21,worldBoundary:boundary,sourceRequest:{raidSpawnSequence:4}},semantic:'relative',relativeTime:0,executionEpoch:17};
 const animal={nativeAnimalCrop:{actorId:28,kind:26,purpose:'center',worldBoundary:boundary},semantic:'relative',relativeTime:0,executionEpoch:17};
 const frame={sequence:8,clockElapsed:17,bindings:[home,animal]};
 const consumer={nativeCausalClock:clock,nativeRouteFrame:frame};
 const commands=[];
 return {cut,frame,consumer,commands,options:{cut,isCurrent:()=>true,
  runtime:{async submit(command){commands.push(command);return {elapsed:17};}},
  client:{async inspect(){return {drawExecution:{consumer}};}}}};
}

test('only an already acquired settled Desert approach selects the startup wait',()=>{
 const {cut}=settledFlight(),state={biome:'desierto',raid:{daytime:false},workerNativeAuthorityCheckpoint:{raidFlight:cut}};
 assert.equal(settledMixedFlightStartup(state),cut);
 for(const edit of [{version:4},{homePending:true},{retreat:true},{strike:{}},{gate:{opening:.5}}])
  assert.equal(settledMixedFlightStartup({...state,workerNativeAuthorityCheckpoint:{raidFlight:{...cut,...edit}}}),null);
});

test('an acquired Desert flight with fixed passages must present both saved origins before starting',()=>{
 const {cut}=settledFlight();
 delete cut.gate;
 const gate={kind:'wall',gate:true,material:'piedra',status:'intact'};
 const state={biome:'desierto',raid:{daytime:false},structures:[{kind:'center'},gate],workerNativeAuthorityCheckpoint:{raidFlight:cut}};
 assert.equal(settledMixedFlightStartup(state),cut);
 assert.equal(settledMixedFlightStartup({...state,structures:[]}),null);
 assert.equal(settledMixedFlightStartup({...state,structures:[gate,{...gate,material:'zarzas'}]}),null);
 assert.equal(settledMixedFlightStartup({...state,workerNativeAuthorityCheckpoint:{raidFlight:{...cut,homePending:true}}}),null);
});

test('startup publishes Home before waiting for the exact age-zero animal on the same Draw',async()=>{
 const {frame,options,commands}=settledFlight(),[home,animal]=frame.bindings;
 const inspect=options.client.inspect;
 options.client.inspect=async()=>{frame.bindings=commands.length===1?[home]:[home,animal];return inspect();};
 const result=await publishSettledMixedFlightStartup(options);
 assert.equal(result.frame,8);assert.deepEqual(commands,[{kind:'snapshot'},{kind:'snapshot'}]);
});

test('a saved scheduled opening waits for the gate clock from the restored Home world',async()=>{
 const {cut,frame,options,commands}=settledFlight(),[home,animal]=frame.bindings;
 const workerPose={x:7,z:3,yaw:.5},animalPose={x:12,z:3,yaw:.25,phase:1.75,targetId:'structure-2'};
 const homeWorld={...home.nativeHome.worldBoundary,ticket:1,effectiveTime:cut.at};
 const civil={...home,nativeHome:{...home.nativeHome,bodyId:1,worldBoundary:homeWorld,
  sourceRequest:{...home.nativeHome.sourceRequest,pose:workerPose}}};
 const approach={...animal,nativeAnimalCrop:{...animal.nativeAnimalCrop,bodyId:2,targetId:2,
  x:animalPose.x,z:animalPose.z,yaw:animalPose.yaw,phase:animalPose.phase,worldBoundary:{...homeWorld,ticket:2}}};
 const gate={nativeGate:{gateId:14,worldBoundary:homeWorld},epoch:cut.at,elapsed:cut.at};
 options.cut={...cut,version:3,workerPose,animalPose,homeOpening:{motors:[{gateId:14,start:cut.at+1}]}};
 const candidates=[
  [civil,approach],
  [civil,approach,{...gate,nativeGate:{...gate.nativeGate,worldBoundary:{...homeWorld,ticket:2}}}],
  [civil,approach,{...gate,elapsed:cut.at+.05}],
  [civil,approach,gate],
 ];
 const inspect=options.client.inspect;
 options.client.inspect=()=>{frame.bindings=candidates[commands.length-1];return inspect();};
 const result=await publishSettledMixedFlightStartup(options);
 assert.equal(result.home,civil);
 assert.equal(result.animal,approach);
 assert.equal(commands.length,candidates.length);
});

test('a saved mixed crop strike waits for both exact origins from the same Draw',async()=>{
 const {cut,frame,options,commands}=settledFlight(),[home,animal]=frame.bindings;
 const workerPose={x:7,z:3,yaw:.5,runPhase:2,walkPhase:4,carryPhase:0,runRemaining:6};
 const animalPose={x:12,z:3,yaw:.25,phase:1.75,targetId:'plant-9'};
 const strike={attackId:75,clip:1,duration:3.2,remaining:3};
 options.cut={...cut,workerPose,animalPose,strike};
 const civil={...home,nativeHome:{...home.nativeHome,sourceRequest:{...home.nativeHome.sourceRequest,pose:workerPose}}};
 const {x,z,yaw,phase}=animalPose;
 const reference={...animal.nativeAnimalCrop,kind:27,purpose:undefined,targetId:9,x,z,yaw,phase,
  restore:{...strike,requestedAt:cut.at},worldBoundary:{...animal.nativeAnimalCrop.worldBoundary,effectiveTime:cut.at}};
 const exact={...animal,nativeAnimalCrop:reference};
 const candidates=[
  [exact],
  [civil,{...exact,nativeAnimalCrop:{...reference,restore:{...reference.restore,attackId:76}}}],
  [{...civil,relativeTime:.05},exact],
  [civil,{...exact,nativeAnimalCrop:{...reference,phase:phase+.05}}],
  [civil,exact],
 ];
 const inspect=options.client.inspect;
 options.client.inspect=()=>{frame.bindings=candidates[commands.length-1];return inspect();};
 const result=await publishSettledMixedFlightStartup(options);
 assert.equal(result.home,civil);
 assert.equal(result.animal,exact);
 assert.equal(result.frame,8);
 assert.deepEqual(commands,candidates.map(()=>({kind:'snapshot'})));
});

for(const owner of ['authority','Draw'])test(`mixed startup rejects time beyond the save in ${owner}`,async()=>{
 const {options,frame}=settledFlight();
 if(owner==='authority')options.runtime.submit=async()=>({elapsed:17.05});else frame.clockElapsed=17.05;
 await assert.rejects(publishSettledMixedFlightStartup(options),/saved clock|advanced before startup/);
});

test('a changed world or aborted startup cannot admit a late inspection',async()=>{
 for(const abort of [false,true]){
  const {options,commands}=settledFlight(),pending=deferred(),controller=new AbortController();
  const inspect=options.client.inspect;
  let current=true;
  options.isCurrent=()=>current;options.signal=controller.signal;
  options.client.inspect=()=>pending.promise;
  const ready=publishSettledMixedFlightStartup(options);
  current=false;
  if(abort)controller.abort();
  pending.resolve(await inspect());
  await assert.rejects(ready,/World changed|aborted/);
  assert.equal(commands.length,1);
 }
});

test('a saved wave needs its acquired poses together before reveal, without waiting on unleased peers',async()=>{
 const state=JSON.parse(gunzipSync(readFileSync(new URL('./fixtures/desert-pressure-wall-strike.json.gz',import.meta.url))));
 const {frame,options,commands,consumer}=settledFlight();
 const cut=options.cut=savedWaveStartup(state);
 assert.deepEqual(cut.programs.map(p=>[p.actorId,p.purpose]),[[92,'center'],[94,'center'],[91,'wall']]);
 const clock=consumer.nativeCausalClock;
 const at=cut.at;
 clock.committedThrough=frame.clockElapsed=at;
 options.runtime.submit=async command=>{commands.push(command);return {elapsed:at};};
 const rows=cut.programs.map((p,i)=>({semantic:'relative',relativeTime:0,executionEpoch:at,nativeAnimalCrop:{
  kind:p.strike?27:26,actorId:p.actorId,bodyId:i+1,targetId:p.targetId,purpose:p.purpose,...p.pose,
  worldBoundary:{authorityEpoch:clock.authorityEpoch,nativeSession:clock.nativeSession,effectiveTime:at},
  ...(p.strike?{restore:{...p.strike,requestedAt:at}}:{})}}));
 const stale=structuredClone(rows),wrong=structuredClone(rows);
 stale[0].nativeAnimalCrop.x+=.1;
 wrong[2].nativeAnimalCrop.restore.attackId++;
 const sequence=[rows.slice(0,2),rows.slice(2),stale,wrong,rows];
 const inspect=options.client.inspect;
 options.client.inspect=()=>{frame.bindings=sequence[commands.length-1];return inspect();};
 assert.deepEqual((await publishSavedWaveStartup(options)).animals,rows);
 assert.deepEqual(commands,sequence.map(()=>({kind:'snapshot'})));
 const duplicate=structuredClone(rows);
 duplicate[1].nativeAnimalCrop.bodyId=duplicate[0].nativeAnimalCrop.bodyId;
 frame.bindings=duplicate;
 options.client.inspect=inspect;
 await assert.rejects(publishSavedWaveStartup(options),/shares a submitted body/);
 const controller=new AbortController(),pending=deferred();
 options.signal=controller.signal;
 options.client.inspect=()=>pending.promise;
 const waiting=publishSavedWaveStartup(options);
 await Promise.resolve();
 controller.abort();
 await assert.rejects(waiting,/aborted/i);
 pending.resolve(await inspect());
});

test('a saved center strike waits for its own submitted origin at the suspended clock',async()=>{
 const {cut,frame,options,commands,consumer}=settledFlight();
 options.cut={at:cut.at,actorId:28,targetId:2,strike:{attackId:75,clip:1,duration:3.2,remaining:3}};
 const reference={kind:27,purpose:'center',actorId:28,targetId:2,
  worldBoundary:{authorityEpoch:consumer.nativeCausalClock.authorityEpoch,nativeSession:1,effectiveTime:17},
  restore:{...options.cut.strike,requestedAt:17}};
 const exact={semantic:'relative',relativeTime:0,executionEpoch:17,nativeAnimalCrop:reference};
 const candidates=[
  [],
  [{...exact,relativeTime:.2}],
  [{...exact,nativeAnimalCrop:{...reference,restore:{...reference.restore,attackId:76}}}],
  [{...exact,nativeAnimalCrop:{...reference,worldBoundary:{...reference.worldBoundary,nativeSession:2}}}],
  [exact],
 ];
 const inspect=options.client.inspect;
 options.client.inspect=()=>{frame.bindings=candidates[commands.length-1];return inspect();};
 const result=await publishShelteredCenterStrikeStartup(options);
 assert.equal(result.animal,exact);
 assert.equal(result.frame,8);
 assert.deepEqual(commands,candidates.map(()=>({kind:'snapshot'})));
});

test('a saved center strike cannot clear startup after the authority clock has advanced',async()=>{
 const {options,cut}=settledFlight();
 options.runtime.submit=async()=>({elapsed:cut.at+.05});
 await assert.rejects(publishShelteredCenterStrikeStartup(options),/saved clock/);
});

for(const purpose of ['center','retreat',null])test(`an encounter restores its exact ${purpose??'wounded Home'} origin before startup completes`,async()=>{
 const {options,frame,commands,consumer}=settledFlight();
 const pose=purpose?{x:-3,z:2,yaw:1,phase:3}:{x:4,z:5,yaw:1,runPhase:2,walkPhase:3,carryPhase:4,runRemaining:6};
 options.cut={at:17,actorId:21,pose,...(purpose?{purpose}:{recoveryHit:60,exitRemaining:0.22})};
 const worldBoundary={...consumer.nativeCausalClock,effectiveTime:17,ticket:12};
 const field=purpose?'nativeAnimalCrop':'nativeHome';
 const reference={actorId:21,worldBoundary,...(purpose?{kind:26,purpose,...pose}:{sourceRequest:{recoveryHit:60,recoveryExit:.22,pose}})};
 const exact={semantic:'relative',relativeTime:0,executionEpoch:17,[field]:reference};
 const other={...reference,...(purpose?{phase:4}:{sourceRequest:{...reference.sourceRequest,recoveryExit:.24}})};
 const frames=[[],[{...exact,relativeTime:.02}],[{...exact,[field]:other}],[exact]];
 const inspect=options.client.inspect;
 options.client.inspect=()=>{assert(commands.length<=frames.length);frame.bindings=frames[commands.length-1];return inspect();};
 const submitted=await publishEncounterMotionStartup(options);
 assert.equal(submitted[purpose?'animal':'home'],exact);
 assert.deepEqual(commands,frames.map(()=>({kind:'snapshot'})));
});

test('a saved encounter strike completes startup only after Draw submits the same action and pose',async()=>{
 const {options,frame,commands,consumer}=settledFlight();
 const pose={x:-3,z:2,yaw:1,phase:3},strike={attackId:75,clip:1,duration:3.2,remaining:3};
 options.cut={at:17,actorId:21,targetId:2,purpose:'center',pose,strike};
 const worldBoundary={...consumer.nativeCausalClock,effectiveTime:17,ticket:12};
 const reference={kind:27,actorId:21,targetId:2,purpose:'center',worldBoundary,...pose,restore:{...strike,requestedAt:17}};
 const exact={semantic:'relative',relativeTime:0,executionEpoch:17,nativeAnimalCrop:reference};
 const frames=[
  [{...exact,nativeAnimalCrop:{...reference,kind:26,restore:undefined}}],
  [{...exact,nativeAnimalCrop:{...reference,restore:{...reference.restore,remaining:2.9}}}],
  [{...exact,nativeAnimalCrop:{...reference,x:-4}}],
  [exact],
 ];
 const inspect=options.client.inspect;
 options.client.inspect=()=>{assert(commands.length<=frames.length);frame.bindings=frames[commands.length-1];return inspect();};
 const result=await publishEncounterMotionStartup(options);
 assert.equal(result.animal,exact);
 assert.equal(commands.length,frames.length);
});

test('a saved Farm birth retreat waits for both routes in the same paused submit',async()=>{
 const {options,frame,commands,consumer}=settledFlight();
 const pose={x:-3,z:2,yaw:1,phase:3},worker={x:4,z:5,yaw:1,runPhase:2,walkPhase:3,carryPhase:4,runRemaining:6};
 const at=17,homeEnd=20,retreatEnd=18,exit={x:-8,z:2};
 options.cut={at,actorId:21,purpose:'retreat',pose,retreat:{endTime:retreatEnd,exit},
  home:{actorId:11,hit:61,spawn:60,endTime:homeEnd,exitRemaining:0,pose:worker}};
 consumer.nativeCausalClock.paused=true;
 const worldBoundary={...consumer.nativeCausalClock,effectiveTime:at,ticket:12};
 const age={semantic:'relative',relativeTime:0,executionEpoch:at};
 const home={...age,nativeHome:{actorId:11,bodyId:1,worldBoundary,endTime:homeEnd,
  sourceRequest:{flightRecoveryHit:61,raidSpawnSequence:60,recoveryExit:0,pose:worker}}};
 const r={kind:26,purpose:'retreat',actorId:21,bodyId:2,worldBoundary:{...worldBoundary,ticket:14},
  endTime:retreatEnd,targetX:exit.x,targetZ:exit.z,...pose};
 const animal={...age,nativeAnimalCrop:r};
 const frames=[[home],[animal],[home,{...animal,nativeAnimalCrop:{...r,targetX:-9}}],
  [home,{...animal,nativeAnimalCrop:{...r,endTime:retreatEnd+.01}}],
  [home,{...animal,nativeAnimalCrop:{...r,bodyId:1}}],[home,animal]];
 const inspect=options.client.inspect;
 options.client.inspect=()=>{assert(commands.length<=frames.length);frame.bindings=frames[commands.length-1];return inspect();};
 const result=await publishEncounterMotionStartup(options);
 assert.deepEqual([result.home,result.animal],[home,animal]);
 assert.equal(commands.length,frames.length);
});

test('a civil Farm gate resumes only after Draw submits every reserved motor with the saved route',async()=>{
 const {options,frame,commands,consumer}=settledFlight(),pose={x:7,z:3,yaw:0.5};
 options.cut={at:17,workerId:'worker-21',pose,gates:[{id:'structure-3',opening:.5},{id:'structure-4',opening:0},{id:'structure-5',opening:0}],
  program:{startTime:16,endTime:20,motors:[{gateId:3},{gateId:4}]}};
 const worldBoundary={...consumer.nativeCausalClock,effectiveTime:17,ticket:12};
 const farm={semantic:'relative',relativeTime:0,executionEpoch:17,
  nativeFarmArrival:{actorId:21,worldBoundary,sourceProgram:{startTime:16},sourceRequest:{pose},endTime:20}};
 const gate={nativeGate:{gateId:3,worldBoundary}};
 const nextGate={nativeGate:{gateId:4,worldBoundary}};
 const foreign={nativeGate:{gateId:4,worldBoundary:{...worldBoundary,ticket:11}}};
 const parked={nativeGate:{gateId:5,worldBoundary}};
 const frames=[[farm,parked],[farm,gate,foreign],[farm,gate,nextGate]],inspect=options.client.inspect;
 options.client.inspect=()=>{assert(commands.length<=frames.length,'An unreserved motor cannot hold startup');frame.bindings=frames[commands.length-1];return inspect();};
 const submitted=await publishCivilFarmGateStartup(options);
 assert.equal(submitted.farm,farm);
 assert.deepEqual(submitted.motors,[gate,nextGate]);
 assert.deepEqual(commands,frames.map(()=>({kind:'snapshot'})));
});

function setup(){const ports=[0,1].map(()=>({closed:0,close(){this.closed++;}})),ack=deferred(),calls=[];return {ports,ack,calls,options:{client:{attachNativeResourcePreparation:port=>calls.push(['graphics',port])},runtime:{attachNativeResourcePreparation:port=>{calls.push(['source',port]);return ack.promise;}},isCurrent:()=>true,channelFactory:()=>({port1:ports[0],port2:ports[1]})}};}

test('startup awaits the actual same-port handshake and leaves successful owners alive',async()=>{
 const channel=new MessageChannel();let graphicsPort,connection,endpoint,settled=false;
 const ready=attachWebGpuNativeResources({client:{attachNativeResourcePreparation:port=>{graphicsPort=port;}},runtime:{attachNativeResourcePreparation:port=>{assert.equal(port,channel.port1);connection=createNativeResourcePreparationConnection({port,session:'startup'});return connection.ready;}},isCurrent:()=>true,channelFactory:()=>channel}).then(value=>{settled=true;return value;});
 try{
  assert.equal(graphicsPort,channel.port2);await new Promise(resolve=>setImmediate(resolve));assert.equal(settled,false);
  endpoint=attachNativeResourcePreparationEndpoint({port:graphicsPort,session:'startup',isRunning:()=>true,prepare:()=>{throw Error('Handshake must not prepare or publish an actor');}});
  assert.deepEqual(await ready,{version:1,session:'startup'});assert.equal(connection.status().phase,'running');await connection.flush();assert.equal(connection.status().phase,'running');
 }finally{connection?.dispose();endpoint?.dispose();channel.port1.close();channel.port2.close();await ready.catch(()=>{});}
});

test('source transfer waits for graphics attachment and startup waits for its existing acknowledgement',async()=>{
 const f=setup();let finished=false;const ready=attachWebGpuNativeResources(f.options).then(value=>{finished=true;return value;});
 assert.deepEqual(f.calls,[['graphics',f.ports[1]],['source',f.ports[0]]]);await Promise.resolve();assert.equal(finished,false);f.ack.resolve({version:1,session:'s'});assert.deepEqual(await ready,{version:1,session:'s'});assert.deepEqual(f.ports.map(p=>p.closed),[0,0]);
});

test('a remote startup opens preparation only after the initial authoritative publication draws',async()=>{
 const f=setup(),drawn=deferred();
 f.options.initialSequence=17;
 f.options.client.waitForCurrentFrame=options=>{assert.deepEqual(options,{minSequence:17});return drawn.promise;};
 const ready=attachWebGpuNativeResources(f.options);
 assert.deepEqual(f.calls,[]);
 drawn.resolve({sequence:17});
 await Promise.resolve();
 assert.deepEqual(f.calls,[['graphics',f.ports[1]],['source',f.ports[0]]]);
 f.ack.resolve({version:1,session:'s'});
 assert.deepEqual(await ready,{version:1,session:'s'});
});

const restoredHome={version:5,actorId:21,animalId:31,at:17,homeRecovery:{exitRemaining:.14}};

test('a restored GetUp exit waits for both resident rigs before starting timed preparation',async()=>{
 const f=setup(),checked=deferred(),confirmed=deferred();
 let inspections=0;
 f.options.restoredHome=restoredHome;
 f.options.client.inspect=options=>{
  assert.deepEqual(options,{restoredHomeSource:{actorId:21,animalId:31,at:17,exitRemaining:.14}});
  if(++inspections===1)return {restoredHomeSourceReady:false};
  checked.resolve();
  return confirmed.promise;
 };
 const ready=attachWebGpuNativeResources(f.options);
 await checked.promise;
 assert.deepEqual(f.calls,[]);
 confirmed.resolve({restoredHomeSourceReady:true});
 f.ack.resolve({version:1,session:'s'});
 assert.deepEqual(await ready,{version:1,session:'s'});
 assert.deepEqual(f.calls,[['graphics',f.ports[1]],['source',f.ports[0]]]);
});

test('a restored Home and Retreat pair also waits before transferring the resource ports',async()=>{
 const f=setup(),checked=deferred(),confirmed=deferred();
 f.options.restoredRetreat={at:21.06,actorId:31,home:{actorId:21,exitRemaining:0}};
 f.options.client.inspect=options=>{
  assert.deepEqual(options,{restoredHomeSource:{actorId:21,animalId:31,at:21.06,exitRemaining:0,retreat:true}});
  checked.resolve();
  return confirmed.promise;
 };
 const ready=attachWebGpuNativeResources(f.options);
 await checked.promise;
 assert.deepEqual(f.calls,[]);
 confirmed.resolve({restoredHomeSourceReady:true});
 f.ack.resolve({version:1,session:'s'});
 assert.deepEqual(await ready,{version:1,session:'s'});
 assert.deepEqual(f.calls,[['graphics',f.ports[1]],['source',f.ports[0]]]);
});

test('cancelling the restored rig wait leaves the resource ports unallocated',async()=>{
 const f=setup(),controller=new AbortController(),inspection=deferred();
 f.options.restoredHome=restoredHome;
 f.options.signal=controller.signal;
 f.options.client.inspect=()=>inspection.promise;
 f.options.channelFactory=()=>{throw Error('Unexpected allocation');};
 const waiting=attachWebGpuNativeResources(f.options);
 controller.abort();
 await assert.rejects(waiting,{name:'AbortError'});
 inspection.resolve({restoredHomeSourceReady:true});
 assert.deepEqual(f.calls,[]);
});

test('an initial draw for a replaced world cannot transfer the preparation port',async()=>{
 const f=setup(),drawn=deferred();
 let current=true;
 f.options.initialSequence=17;f.options.isCurrent=()=>current;
 f.options.client.waitForCurrentFrame=()=>drawn.promise;
 f.options.channelFactory=()=>{throw Error('Unexpected allocation');};
 const ready=attachWebGpuNativeResources(f.options);
 current=false;drawn.resolve({sequence:17});
 await assert.rejects(ready,/World changed/);
 assert.deepEqual(f.calls,[]);
});

test('an obsolete world allocates and transfers nothing',async()=>{
 const f=setup();let created=0;f.options.isCurrent=()=>false;f.options.channelFactory=()=>{created++;throw Error('Unexpected allocation');};await assert.rejects(attachWebGpuNativeResources(f.options),/World changed/);assert.equal(created,0);assert.deepEqual(f.calls,[]);
});

test('a world replaced while awaiting the real acknowledgement cannot activate startup',async()=>{
 const f=setup();let current=true;f.options.isCurrent=()=>current;const ready=attachWebGpuNativeResources(f.options);current=false;f.ack.resolve({version:1,session:'s'});await assert.rejects(ready,/World changed/);assert.deepEqual(f.ports.map(p=>p.closed),[1,1]);
});

test('graphics transfer failure closes both local ends without attempting source attachment',async()=>{
 const f=setup(),error=Error('GPU transfer failed');f.options.client.attachNativeResourcePreparation=()=>{throw error;};await assert.rejects(attachWebGpuNativeResources(f.options),e=>e===error);assert.deepEqual(f.calls,[]);assert.deepEqual(f.ports.map(p=>p.closed),[1,1]);
});

for(const asynchronous of [false,true])test(`source attachment failure closes local ends and preserves the error (async=${asynchronous})`,async()=>{
 const f=setup(),error=Error('Source attachment failed');if(!asynchronous)f.options.runtime.attachNativeResourcePreparation=()=>{throw error;};const ready=attachWebGpuNativeResources(f.options);if(asynchronous)f.ack.reject(error);await assert.rejects(ready,e=>e===error);assert.deepEqual(f.ports.map(p=>p.closed),[1,1]);
});

test('cleanup failure does not mask the attachment error or skip the other end',async()=>{
 const f=setup(),error=Error('Source closed');f.ports[0].close=()=>{throw Error('Local close failed');};const ready=attachWebGpuNativeResources(f.options);f.ack.reject(error);await assert.rejects(ready,e=>e===error);assert.equal(f.ports[1].closed,1);
});

test('missing endpoints fail before allocating a channel',async()=>{
 const f=setup();f.options.client={};let created=0;f.options.channelFactory=()=>{created++;};await assert.rejects(attachWebGpuNativeResources(f.options),/Invalid native resource startup/);assert.equal(created,0);
});
