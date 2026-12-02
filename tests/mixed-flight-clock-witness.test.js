import test from 'node:test';
import assert from 'node:assert/strict';
import {instrumentMixedFlightClock,probeMixedFlightClock} from '../tools/guardian/mixed-flight-clock-witness.mjs';

function fixture({moveGateWhilePaused=false,rate=1,homeActorId=1,drawLead=0}={}){
 const state={elapsed:12,pauses:[],workers:[{id:'worker-1',status:'returning',x:1,z:2,heading:0,walkPhase:0}],
  raid:{animals:[{id:'animal-2',x:3,z:4,heading:0,motionPhase:0}]},structures:[{id:'structure-3',gateOpen:.4}]};
 const commands=[],motions=[{nativeHome:{actorId:homeActorId,bodyId:1,sourceRequest:{raidSpawnSequence:10}}},
  {nativeAnimalCrop:{actorId:2,purpose:'center',bodyId:2}},{nativeGate:{gateId:3}}];
 const runtime={async submit(command){commands.push(command);
  if(command.kind==='pause')state.pauses=[command.reason];
  if(command.kind==='snapshot'&&moveGateWhilePaused)state.structures[0].gateOpen+=.1;
  if(command.kind==='resume'){state.pauses=[];state.elapsed+=.05;}
 },setNightFastForward(value){commands.push({kind:'speed',value});}};
 const client={async inspect(){return {drawExecution:{consumer:{adapterInfo:{vendor:'nvidia'},
  nativeCausalClock:{paused:state.pauses.length>0,committedThrough:state.elapsed,rate},
  nativeRouteFrame:{clockElapsed:state.elapsed+drawLead,bindings:motions.map(ref=>({...ref,semantic:'relative',elapsed:state.elapsed,relativeTime:state.elapsed-10}))}}}};}};
 return {commands,opts:{client,runtime,state,actorId:'worker-1',gateId:3,wait:async ms=>assert.equal(ms,150),async until(read){const value=await read();assert.ok(value);return value;}}};
}

test('physical clock probe requires the mixed assignments and observes pause under both speed policies',async()=>{
 const {commands,opts}=fixture(),r=await probeMixedFlightClock(opts);
 assert.equal(r.held.length,2);
 assert.equal(r.paused.elapsed,12);
 assert.equal(r.resumed.elapsed,12.05);
 assert.deepEqual(commands.map(c=>[c.kind,c.nightFastForward??c.value]),[
  ['pause',undefined],['speed',false],['snapshot',undefined],['speed',true],['snapshot',undefined],['resume',undefined],['speed',false]]);
});

test('physical clock probe rejects a moving leaf under pause and releases the test pause',async()=>{
 const {commands,opts}=fixture({moveGateWhilePaused:true});
 await assert.rejects(probeMixedFlightClock(opts),/Paused mixed-flight clock advanced/);
 assert.equal(commands.at(-1).kind,'resume');
});

test('physical clock probe rejects fast-forward over an active raid',async()=>{
 const {opts}=fixture({rate:5});
 await assert.rejects(probeMixedFlightClock(opts),/same assignments at rate 1/);
});

test('physical clock probe does not pause on the Home of another worker',async()=>{
 const {commands,opts}=fixture({homeActorId:9});
 opts.until=async read=>{assert.equal(await read(),null);throw Error('No mixed cohort');};
 await assert.rejects(probeMixedFlightClock(opts),/No mixed cohort/);
 assert.deepEqual(commands,[]);
});

test('physical clock probe rejects a Draw sample ahead of authority',async()=>{
 const {opts}=fixture({drawLead:.05});
 await assert.rejects(probeMixedFlightClock(opts),/exceeded the committed clock/);
});

test('physical overlay refuses mismatched anchors',()=>{
 assert.throws(()=>instrumentMixedFlightClock(''),/QA anchor changed/);
 const source="async function run(){ stage = '';\n    stage = 'reach refuge and draw worker removal';\n    return {initialFrame, before, source, spawned, stop, home, drawnHome, after};}";
 const overlay=instrumentMixedFlightClock(source);
 assert.match(overlay,/drawnHome, mixedClock, after/);
 assert.doesNotThrow(()=>new Function(overlay));
});
