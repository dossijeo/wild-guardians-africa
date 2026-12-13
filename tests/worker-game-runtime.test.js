import test from 'node:test';import assert from 'node:assert/strict';
import {createWorkerGameRuntime} from '../src/simulation/worker-game-runtime.js';
import {autosaveConfirmedEvents} from '../src/app/autosave-events.js';
const flush=()=>new Promise(resolve=>setImmediate(resolve));
test('quiescent pause stops new ticks, preserves queued ticks, and resumes clock at command admission',async()=>{let time=0,seq=0,wake;const sent=[],client={ready:Promise.resolve(),submit(command){let resolve;const result=new Promise(r=>{resolve=r;});sent.push({command,resolve,sequence:++seq});return {accepted:true,result};},dispose(){}},world={createConfirmedReceiver(){let sequence=0;return {accept(message){assert.equal(message.pausedQuiescent,undefined);sequence=message.sequence;return {accepted:true};},status(){return {sequence,lastElapsed:0};}};}},runtime=createWorkerGameRuntime({client,world,session:'s',now:()=>time,schedule:fn=>(wake=fn,1),cancel(){}}),complete=async(index,{quiet=false,pauses=[]}={})=>{const item=sent[index];item.resolve({sequence:item.sequence,residency:{missing:[]},events:[],pauses,...(quiet?{pausedQuiescent:true}:{})});await flush();};try{const started=runtime.start();await flush();await complete(0);await started;const pause=runtime.submit({kind:'pause',reason:'menu'});time=250;wake();assert.equal(runtime.status().pendingSteps,5);await complete(1,{quiet:true,pauses:['menu']});await pause;assert.equal(runtime.status().pausedQuiescent,true);time=600250;wake();assert.equal(runtime.status().pendingSteps,5);for(let i=2;i<7;i++)await complete(i,{quiet:true,pauses:['menu']});assert.equal(runtime.status().pendingSteps,0);const resume=runtime.submit({kind:'resume',reason:'menu'});assert.equal(runtime.status().pausedQuiescent,undefined);time=600350;wake();assert.equal(runtime.status().pendingSteps,2);await complete(7);await resume;await complete(8);await complete(9);assert.deepEqual(sent.map(item=>item.command.kind),['snapshot','pause','advance','advance','advance','advance','advance','resume','advance','advance']);}finally{runtime.dispose();}});
test('interleaved commands and a rejected resume with multiple pauses cannot lose time or events',async()=>{let time=0,seq=0,wake;const sent=[],seen=[],client={ready:Promise.resolve(),submit(command){let resolve;const result=new Promise(r=>{resolve=r;});sent.push({command,resolve,sequence:++seq});return {accepted:true,result};},dispose(){}},world={createConfirmedReceiver(){let sequence=0;return {accept(message){sequence=message.sequence;return {accepted:true};},status(){return {sequence,lastElapsed:0};}};}},runtime=createWorkerGameRuntime({client,world,session:'s',now:()=>time,schedule:fn=>(wake=fn,1),cancel(){},onConfirmedEvents:events=>seen.push(...events)}),complete=async(index,{quiet=false,events=[]}={})=>{const item=sent[index];item.resolve({sequence:item.sequence,residency:{missing:[]},events,pauses:['menu','hidden'],...(quiet?{pausedQuiescent:true}:{}),...(index===2?{rejection:'still paused'}:{})});await flush();};try{const started=runtime.start();await flush();await complete(0);await started;const pause=runtime.submit({kind:'pause',reason:'menu'});await complete(1,{quiet:true});await pause;assert.equal(runtime.status().pausedQuiescent,true);time=10000;const resume=runtime.submit({kind:'resume',reason:'menu'});time=10050;const action=runtime.submit({kind:'plant'});await complete(2,{quiet:true,events:[{id:'event-1'}]});await resume;assert.notEqual(runtime.status().pausedQuiescent,true);assert.equal(sent[3].command.kind,'advance');await complete(3,{quiet:true});assert.equal(sent[4].command.kind,'plant');await complete(4,{quiet:true});await action;assert.deepEqual(seen,[{id:'event-1'}]);assert.equal(runtime.status().pausedQuiescent,true);time=20000;wake();assert.equal(runtime.status().pendingSteps,0);}finally{runtime.dispose();}});
test('a command submitted by a pause confirmation callback prevents stale quiescence',async()=>{let time=0,seq=0,wake,follow,runtime;const sent=[],client={ready:Promise.resolve(),submit(command){let resolve;const result=new Promise(r=>{resolve=r;});sent.push({command,resolve,sequence:++seq});return {accepted:true,result};},dispose(){}},world={createConfirmedReceiver(){let sequence=0;return {accept(message){sequence=message.sequence;return {accepted:true};},status(){return {sequence,lastElapsed:0};}};}};runtime=createWorkerGameRuntime({client,world,session:'s',now:()=>time,schedule:fn=>(wake=fn,1),cancel(){},onConfirmedState(sequence){if(sequence===2)follow=runtime.submit({kind:'resume',reason:'menu'});}});const complete=async(index,quiet)=>{const item=sent[index];item.resolve({sequence:item.sequence,residency:{missing:[]},events:[],pauses:quiet?['menu']:[],...(quiet?{pausedQuiescent:true}:{})});await flush();};try{const started=runtime.start();await flush();await complete(0,false);await started;const paused=runtime.submit({kind:'pause',reason:'menu'});await complete(1,true);await paused;assert.equal(sent[2].command.kind,'resume');assert.equal(runtime.status().pausedQuiescent,undefined);time=100;wake();assert.equal(runtime.status().pendingSteps,2);await complete(2,false);await follow;await complete(3,false);await complete(4,false);assert.equal(runtime.status().pendingSteps,0);}finally{runtime.dispose();}});
test('recovery suspends real-time capture without dropping queued ticks, commands or fractional time',async()=>{let time=0,seq=0,wake,allow=true;const commands=[],client={ready:Promise.resolve(),submit(command){commands.push(command.kind);return {accepted:true,result:Promise.resolve({sequence:++seq,residency:{missing:[]},events:[]})};},dispose(){}},world={createConfirmedReceiver(){let sequence=0;return {accept(message){sequence=message.sequence;return {accepted:true};},status(){return {sequence,lastElapsed:0};}};}},runtime=createWorkerGameRuntime({client,world,session:'s',now:()=>time,schedule:fn=>(wake=fn,1),cancel(){},canDispatch:()=>allow});try{await runtime.start();allow=false;time=100;const first=runtime.submit({kind:'plant'});time=125;assert.equal(runtime.suspendClockCapture(),true);const second=runtime.submit({kind:'pause',reason:'menu'});assert.equal(runtime.status().pendingSteps,2);time=600125;wake();assert.equal(runtime.status().pendingSteps,2);assert.equal(runtime.status().clockCaptureSuspended,true);allow=true;assert.equal(runtime.resumeClockCapture(),true);runtime.resumeDispatch();await Promise.all([first,second]);assert.deepEqual(commands,['snapshot','advance','advance','plant','pause']);time=600150;wake();await flush();assert.deepEqual(commands,['snapshot','advance','advance','plant','pause','advance']);assert.equal(runtime.status().pendingSteps,0);}finally{runtime.dispose();}});
test('clock capture is requested only when explicitly enabled for the runtime',async()=>{
 for(const enabled of [false,true]){let time=0,wake,seq=0;const commands=[],client={ready:Promise.resolve(),submit(command){commands.push(command);return {accepted:true,result:Promise.resolve({sequence:++seq,residency:{missing:[]},events:[]})};},dispose(){}},world={createConfirmedReceiver(){let sequence=0;return {accept(message){sequence=message.sequence;return {accepted:true};},status(){return {sequence,lastElapsed:0};}};}};const runtime=createWorkerGameRuntime({client,world,session:'s',captureClockSegments:enabled,now:()=>time,schedule:fn=>(wake=fn,1),cancel:()=>{}});try{await runtime.start();time=60;wake();await flush();const advance=commands.find(command=>command.kind==='advance');assert.ok(advance);assert.equal(advance.captureClockSegments,enabled?true:undefined);}finally{runtime.dispose();}}
});
test('direct Worker publications dispatch confirmed events after state reconciliation',async()=>{
 let seq=0,confirmed=0;const seen=[],client={ready:Promise.resolve(),submit(command){const events=command.kind==='snapshot'?[]:[{id:`event-${seq+1}`,type:'unused'}];return {accepted:true,result:Promise.resolve({sequence:++seq,residency:{missing:[]},events})};},dispose(){}},world={createConfirmedReceiver(){return {accept(message){confirmed=message.sequence;return {accepted:true};},status(){return {sequence:confirmed,lastElapsed:0};}};}};
 const runtime=createWorkerGameRuntime({client,world,session:'s',now:()=>0,schedule:()=>1,cancel:()=>{},onConfirmedEvents:events=>seen.push([confirmed,...events.map(event=>event.id)])});await runtime.start();await runtime.submit({kind:'pause'});await runtime.submit({kind:'resume'});
 assert.equal(runtime.confirmedEventDelivery,true);assert.deepEqual(seen,[[2,'event-2'],[3,'event-3']]);runtime.dispose();
});
test('direct runtime exposes updated checkpoint availability before confirmed state notification',async()=>{let seq=0,runtime;const seen=[],client={ready:Promise.resolve(),submit(command){return {accepted:true,result:Promise.resolve({sequence:++seq,residency:{missing:[]},events:[],saveAvailable:command.kind==='snapshot'})};},dispose(){}},world={createConfirmedReceiver(){let sequence=0;return {accept(message){sequence=message.sequence;return {accepted:true};},status(){return {sequence,lastElapsed:0};}};}};runtime=createWorkerGameRuntime({client,world,session:'s',now:()=>0,schedule:()=>1,cancel:()=>{},onConfirmedState:sequence=>seen.push([sequence,runtime.status().saveAvailable])});await runtime.start();await runtime.submit({kind:'pause'});assert.deepEqual(seen,[[1,true],[2,false]]);runtime.dispose();});
test('confirmed Worker boundary requests one ordered checkpoint without a render frame',async()=>{
 let seq=0,confirmed=0,savedAt=null;const commands=[],client={ready:Promise.resolve(),submit(command){commands.push(command.kind);const events=command.kind==='pause'?[{id:'event-1',type:'RaidEnded'},{id:'event-2',type:'Dawn'}]:[];return {accepted:true,result:Promise.resolve({sequence:++seq,residency:{missing:[]},events})};},dispose(){}},world={createConfirmedReceiver(){return {accept(message){confirmed=message.sequence;return {accepted:true};},status(){return {sequence:confirmed,lastElapsed:0};}};}};
 let runtime;runtime=createWorkerGameRuntime({client,world,session:'s',now:()=>0,schedule:()=>1,cancel:()=>{},onConfirmedEvents:events=>autosaveConfirmedEvents(events,()=>{savedAt=confirmed;return runtime.submit({kind:'snapshot'});})});await runtime.start();await runtime.submit({kind:'pause'});await flush();assert.equal(savedAt,2);assert.deepEqual(commands,['snapshot','pause','snapshot']);assert.equal(confirmed,3);runtime.dispose();
});
test('diagnostic command counts distinguish tutorial actions without changing execution',async()=>{
 let seq=0;const client={ready:Promise.resolve(),submit(){return {accepted:true,result:Promise.resolve({sequence:++seq,residency:{missing:[]},saveAvailable:true})};},dispose(){}},world={createConfirmedReceiver(){let sequence=0;return {accept(message){sequence=message.sequence;return {accepted:true};},status(){return {sequence,lastElapsed:0};}};}};
 const runtime=createWorkerGameRuntime({client,world,session:'s',diagnostics:true,now:()=>0,schedule:()=>1,cancel:()=>{}});await runtime.start();await runtime.submit({kind:'tutorialCommand',action:'update'});await runtime.submit({kind:'tutorialCommand',action:'advance'});assert.deepEqual(runtime.status().completedKinds,{snapshot:1,'tutorialCommand:update':1,'tutorialCommand:advance':1});runtime.dispose();
});
test('runtime orders elapsed ticks, residency and pause commands without a render loop',async()=>{
 let time=0,nextTimer=0,nextSequence=0;const timers=new Map(),sent=[],accepted=[],client={ready:Promise.resolve(),submit(command){let resolve,reject;const result=new Promise((a,b)=>{resolve=a;reject=b;});sent.push({command,resolve,reject,sequence:++nextSequence});return {accepted:true,result};},dispose(){}};
 const world={createConfirmedReceiver(){let sequence=0;return {accept(message){if(message.sequence!==sequence+1)return {accepted:false,reason:'gap'};sequence=message.sequence;accepted.push(sequence);return {accepted:true,sequence};},status(){return {sequence,lastElapsed:0,fault:false};}};}};
 const runtime=createWorkerGameRuntime({client,world,session:'s',now:()=>time,schedule:fn=>{const id=++nextTimer;timers.set(id,fn);return id;},cancel:id=>timers.delete(id)});
 const complete=async(index,missing=[])=>{const item=sent[index];assert.ok(item);item.resolve({session:'s',sequence:item.sequence,residency:{missing},saveAvailable:true});await flush();};
 const started=runtime.start();await flush();assert.equal(sent[0].command.kind,'snapshot');await complete(0,['1,2']);await started;assert.deepEqual(sent[1].command,{kind:'addChunk',key:'1,2'});
 await assert.rejects(runtime.submit({kind:'advance',seconds:.5,nightFastForward:true}),/Invalid external/);assert.equal(runtime.status().fault,null);
 time=125;const wake=timers.values().next().value;timers.clear();wake();assert.equal(runtime.status().pendingSteps,2);time=130;const paused=runtime.submit({kind:'pause',reason:'menu'});await complete(1);assert.deepEqual(sent[2].command,{kind:'advance',seconds:.05,nightFastForward:true});assert.equal(runtime.status().pendingSteps,2);
 await complete(2);assert.equal(sent[3].command.kind,'advance');await complete(3);assert.deepEqual(sent[4].command,{kind:'pause',reason:'menu'});await complete(4);await paused;
 const resumed=runtime.submit({kind:'resume',reason:'menu'});assert.equal(sent[5].command.kind,'resume');time=155;const wake2=timers.values().next().value;timers.clear();wake2();await complete(5);await resumed;assert.equal(sent[6].command.kind,'advance');await complete(6);
 assert.deepEqual(accepted,[1,2,3,4,5,6,7]);assert.equal(runtime.status().confirmedSequence,7);runtime.dispose();assert.equal(runtime.status().closed,true);
});
test('disposing rejects an in-flight command even if its reply arrives later',async()=>{
 const sent=[],client={ready:Promise.resolve(),submit(command){let resolve;const result=new Promise(r=>{resolve=r;});sent.push({command,resolve});return {accepted:true,result};},dispose(){}};let sequence=0;
 const world={createConfirmedReceiver(){return {accept(message){sequence=message.sequence;return {accepted:true};},status(){return {sequence,lastElapsed:0,fault:false};}};}};
 const runtime=createWorkerGameRuntime({client,world,session:'s',now:()=>0,schedule:()=>1,cancel:()=>{}}),starting=runtime.start();await flush();sent[0].resolve({sequence:1,residency:{missing:[]},saveAvailable:true});await starting;
 const pending=runtime.submit({kind:'pause',reason:'menu'}),rejected=assert.rejects(pending,/disposed/);runtime.dispose();await rejected;sent[1].resolve({sequence:2,residency:{missing:[]},saveAvailable:true});await flush();assert.equal(sequence,1);
});
test('terminal discard certifies only tagged commands still waiting for their first dispatch',async()=>{
 const sent=[],client={ready:Promise.resolve(),submit(command){let resolve;const result=new Promise(r=>{resolve=r;});sent.push({command,resolve});return {accepted:true,result};},dispose(){}};
 let sequence=0;
 const world={createConfirmedReceiver(){return {accept(p){sequence=p.sequence;return {accepted:true};},status:()=>({sequence,lastElapsed:0})};}};
 const runtime=createWorkerGameRuntime({client,world,session:'s',now:()=>0,schedule:()=>1,cancel(){}});
 try{
  const started=runtime.start();await flush();sent[0].resolve({sequence:1,events:[],residency:{missing:[]}});await started;
  const active=runtime.submit({kind:'plant'},{hostCommandId:7});
  const queued=assert.rejects(runtime.submit({kind:'tutorialCommand',action:'update'},{hostCommandId:8}),/sealed/);
  const background=runtime.submit({kind:'setNavigationView'},{backgroundView:true});
  assert.deepEqual(runtime.discardUndispatchedHostCommands(Error('sealed')),[8]);await queued;
  sent[1].resolve({sequence:2,events:[],residency:{missing:[]}});await active;
  sent[2].resolve({sequence:3,events:[],residency:{missing:[]}});await background;
  assert.deepEqual(sent.map(({command})=>command.kind),['snapshot','plant','setNavigationView']);
 }finally{runtime.dispose();}
});

test('pause and save barriers retain ordered reserved capacity under saturation',async()=>{
 const sent=[],client={ready:Promise.resolve(),submit(command){let resolve;const result=new Promise(r=>{resolve=r;});sent.push({command,resolve});return {accepted:true,result};},dispose(){}};let sequence=0;
 const world={createConfirmedReceiver(){return {accept(message){sequence=message.sequence;return {accepted:true};},status(){return {sequence,lastElapsed:0};}};}};
 const runtime=createWorkerGameRuntime({client,world,session:'s',maxCommands:1,controlReserve:2,now:()=>0,schedule:()=>1,cancel:()=>{}}),complete=async()=>{const item=sent[sequence];item.resolve({sequence:sequence+1,residency:{missing:[]},saveAvailable:true});await flush();};
 const starting=runtime.start();await flush();await complete();await starting;
 const first=runtime.submit({kind:'plant',id:'1'}),second=runtime.submit({kind:'plant',id:'2'});
 await assert.rejects(runtime.submit({kind:'plant',id:'3'}),/queue is full/);
 const paused=runtime.submit({kind:'pause',reason:'menu'}),saved=runtime.submit({kind:'snapshot'});
 await assert.rejects(runtime.submit({kind:'resume',reason:'menu'}),/queue is full/);
 for(let i=0;i<4;i++)await complete();await Promise.all([first,second,paused,saved]);
 assert.deepEqual(sent.map(x=>x.command.kind),['snapshot','plant','plant','pause','snapshot']);runtime.dispose();
});
for(const [reason,modify] of [
 ['no progress',r=>{r.stepsExecuted=0;}],
 ['no remainder',r=>{r.stepsExecuted=5;}],
 ['future claim',r=>{r.motionDemand.at+=.05;}],
 ['missing request',r=>{delete r.motionDemand.requestSequence;}],
 ['missing owner',r=>{delete r.motionDemand.actorId;}],
 ['competing recovery',r=>{r.cropWaveRecoveryCut={};}],
])test('a batch cannot yield a motion request with '+reason,async()=>{
 let time=0,sequence=0;
 const client={ready:Promise.resolve(),dispose(){},submit(command){
  const result={sequence:++sequence,events:[],elapsed:0,residency:{missing:[]}};
  if(command.kind==='advance'){
   result.stepsExecuted=2;
   result.elapsed=.1;
   result.motionDemand={actorId:'animal-94',requestSequence:4,at:.1};
   modify(result);
  }
  return {accepted:true,result:Promise.resolve(result)};
 }};
 const world={createConfirmedReceiver(){return {
  accept(){return {accepted:true};},status(){return {sequence,lastElapsed:0};}
 };}};
 const runtime=createWorkerGameRuntime({client,world,session:'bad-demand',maxBatchSteps:8,now:()=>time,schedule:()=>1,cancel(){}});
 try{
  await runtime.start();
  time=250;
  await assert.rejects(runtime.submit({kind:'pause',reason:'menu'}),/Invalid motion demand/);
  assert.equal(sequence,2);
 }finally{runtime.dispose();}
});

test('batched steps stop for residency and preserve the pending pause order',async()=>{
 let time=0,seq=0,wake;const sent=[],client={ready:Promise.resolve(),submit(command){let resolve;const result=new Promise(r=>{resolve=r;});sent.push({command,resolve,sequence:++seq});return {accepted:true,result};},dispose(){}};
 const world={createConfirmedReceiver(){let sequence=0;return {accept(message){sequence=message.sequence;return {accepted:true};},status(){return {sequence,lastElapsed:0};}};}};
 const runtime=createWorkerGameRuntime({client,world,session:'s',maxBatchSteps:8,now:()=>time,schedule:fn=>(wake=fn,1),cancel:()=>{}});
 const complete=async(index,extra={})=>{sent[index].resolve({sequence:sent[index].sequence,residency:{missing:[]},...extra});await flush();};
 const starting=runtime.start();await flush();await complete(0);await starting;time=250;wake();assert.equal(sent[1].command.steps,5);
 const pause=runtime.submit({kind:'pause',reason:'menu'});await complete(1,{stepsExecuted:2,residency:{missing:['1,2']}});assert.deepEqual(sent[2].command,{kind:'addChunk',key:'1,2'});
 await complete(2);assert.equal(sent[3].command.steps,3);await complete(3,{stepsExecuted:3});assert.equal(sent[4].command.kind,'pause');await complete(4);await pause;assert.equal(runtime.status().pendingSteps,0);runtime.dispose();
});

test('a deferred chunk publishes its route source and retries before later chunks and steps',async()=>{
 let time=0,sequence=0,wake;
 const sent=[],published=[],client={ready:Promise.resolve(),submit(command){
  let resolve;
  const result=new Promise(done=>{resolve=done;});
  sent.push({command,sequence:++sequence,resolve});
  return {accepted:true,result};
 },dispose(){}},world={createConfirmedReceiver(){return {
  accept(message){assert.equal(message.deferredTerrainChunk,undefined);published.push(message);return {accepted:true};},
  status(){return {sequence:published.at(-1)?.sequence??0,lastElapsed:0};}
 };}};
 const runtime=createWorkerGameRuntime({client,world,session:'terrain',now:()=>time,schedule:fn=>(wake=fn,1),cancel(){}});
 async function complete(index,missing=[],extra={}){
  sent[index].resolve({sequence:sent[index].sequence,residency:{missing},...extra});
  await flush();
 }
 try{
  const started=runtime.start();
  await flush();
  await complete(0,['0,-2']);
  await started;
  time=50;wake();
  await complete(1,['0,-2','1,-2'],{deferredTerrainChunk:'0,-2',value:false});
  assert.equal(runtime.status().pendingChunks,2);
  assert.equal(runtime.status().pendingSteps,1);
  assert.deepEqual(published.map(x=>x.sequence),[1,2]);
  assert.deepEqual(sent[2].command,{kind:'addChunk',key:'0,-2'});
  await complete(2,['1,-2'],{value:true});
  assert.deepEqual(sent[3].command,{kind:'addChunk',key:'1,-2'});
  await complete(3,[],{value:true});
  assert.equal(sent[4].command.kind,'advance');
  await complete(4);
  assert.equal(runtime.status().pendingChunks,0);
  assert.equal(runtime.status().pendingSteps,0);
  assert.equal(runtime.status().fault,null);
 }finally{runtime.dispose();}
});

for(const acquired of [true,false])test(`cold raid demand ${acquired?'publishes one batch':'returns to ordered singleton requests'}`,async()=>{
 const keys=['-1,0','-1,1','-1,2','0,3'],sent=[],published=[];
 const client={ready:Promise.resolve(),submit(command){
  let complete;
  const result=new Promise(resolve=>{complete=resolve;});
  sent.push({command,complete});return {accepted:true,result};
 },dispose(){}},world={createConfirmedReceiver(){return {
  accept(message){assert.equal(message.deferredTerrainBatch,undefined);published.push(message.sequence);return {accepted:true};},
  status(){return {sequence:published.at(-1)??0,lastElapsed:0};}
 };}};
 const runtime=createWorkerGameRuntime({client,world,session:'wave',startupSuspended:true});
 async function complete(index,missing,extra={}){
  sent[index].complete({sequence:index+1,residency:{missing,...(missing.length>1?{coldWaveBatch:true}:{})},...extra});await flush();
 }
 try{
  const started=runtime.start();await flush();await complete(0,keys);await started;
  assert.deepEqual(sent[1].command,{kind:'addChunks',keys});
  await assert.rejects(runtime.submit({kind:'addChunks',keys}),/Invalid external/);
  const pause=runtime.submit({kind:'pause',reason:'menu'});
  if(acquired)await complete(1,[],{value:true});
  else{
   await complete(1,keys,{value:false,deferredTerrainBatch:true});
   for(const [index,key] of keys.entries()){
    assert.deepEqual(sent[index+2].command,{kind:'addChunk',key});
    await complete(index+2,keys.slice(index+1),{value:true});
   }
  }
  const next=acquired?2:keys.length+2;
  assert.equal(sent[next].command.kind,'pause');await complete(next,[]);await pause;
  assert.equal(runtime.status().pendingChunks,0);assert.equal(runtime.status().fault,null);
  assert.deepEqual(published,Array.from({length:next+1},(_,index)=>index+1));
 }finally{runtime.dispose();}
});

test('a held structure can use the FIFO while a demanded chunk and its remaining step wait',async()=>{
 let time=0,wake,sequence=0,canLoad=true;
 const sent=[],client={ready:Promise.resolve(),submit(command){
  let complete;
  const result=new Promise(resolve=>{complete=resolve;});
  sent.push({command,sequence:++sequence,complete});
  return {accepted:true,result};
 },dispose(){}},world={createConfirmedReceiver(){let confirmed=0;return {
  accept(message){confirmed=message.sequence;return {accepted:true};},status(){return {sequence:confirmed,lastElapsed:0};}
 };}};
 const runtime=createWorkerGameRuntime({client,world,session:'s',now:()=>time,schedule:fn=>(wake=fn,1),cancel(){},
  maxBatchSteps:4,canDispatchChunks:()=>canLoad});
 const complete=async(index,fields={})=>{
  const item=sent[index];
  item.complete({sequence:item.sequence,residency:{missing:[]},...fields});
  await flush();
 };
 try{
  const starting=runtime.start();await flush();await complete(0);await starting;
  time=100;wake();
  assert.equal(sent[1].command.steps,2);
  canLoad=false;
  await complete(1,{stepsExecuted:1,residency:{missing:['5,1']}});
  assert.equal(sent.length,2);
  assert.equal(runtime.status().pendingSteps,1);
  const placement=runtime.submit({kind:'placeStructure'});
  assert.equal(sent[2].command.kind,'placeStructure');
  await complete(2,{residency:{missing:['5,1']}});await placement;
  assert.equal(sent.length,3);
  assert.equal(runtime.status().pendingChunks,1);
  canLoad=true;runtime.resumeDispatch();
  assert.deepEqual(sent[3].command,{kind:'addChunk',key:'5,1'});
  await complete(3);
  assert.equal(sent[4].command.kind,'advance');
  await complete(4);
  assert.equal(runtime.status().pendingSteps,0);
  assert.equal(runtime.status().fault,null);
 }finally{runtime.dispose();}
});

for(const kind of [18,26,27])test('publishing native motion '+kind+' preserves every step before a pending pause',async()=>{
 let now=0,wake,sequence=0,elapsed=12;
 const sent=[],seen=[],client={ready:Promise.resolve(),submit(command){
  let resolve;
  const result=new Promise(done=>{resolve=done;});
  sent.push({command,resolve,sequence:sent.length+1});
  return {accepted:true,result};
 },dispose(){}};
 const world={createConfirmedReceiver(){return {
  accept(message){assert.equal(message.centerMotionPublication,undefined);sequence=message.sequence;elapsed=message.elapsed;seen.push(elapsed);return {accepted:true};},
  status(){return {sequence,lastElapsed:elapsed};}
 };}};
 const runtime=createWorkerGameRuntime({client,world,session:'s',maxBatchSteps:2,now:()=>now,schedule:fn=>(wake=fn,1),cancel(){}});
 async function reply(index,extra={}){
  const item=sent[index];assert(item);
  item.resolve({sequence:item.sequence,elapsed,residency:{missing:[]},events:[],...extra});
  await flush();
 }
 try{
  const startup=runtime.start();await flush();await reply(0);await startup;
  now=100;wake();
  const pause=runtime.submit({kind:'pause',reason:'menu'});
  pause.catch(()=>{});
  assert.equal(sent[1].command.steps,2);
  const worldBoundary={version:1,authorityEpoch:'s',nativeSession:1,ticket:27,effectiveTime:12};
  if(kind===18){
   await reply(1,{elapsed:12,stepsExecuted:0,centerMotionPublication:{version:1,kind,actorId:5,worldBoundary,remainingSeconds:.05}});
   assert.deepEqual(sent[2].command,sent[1].command);
   assert.equal(runtime.status().pendingSteps,2);
   await reply(2,{elapsed:12.1,stepsExecuted:2});
   assert.equal(sent[3].command.kind,'pause');
   await reply(3);await pause;
   assert.deepEqual(seen,[12,12,12.1,12.1]);
   assert.equal(runtime.status().pendingSteps,0);
   return;
  }
  await reply(1,{elapsed:12.02,stepsExecuted:0,centerMotionPublication:{version:1,kind,actorId:5,
   ...(kind===27?{attackId:10}:{}),worldBoundary,remainingSeconds:.03}});
  assert.deepEqual(sent[2].command,{kind:'advance',seconds:.03,nightFastForward:true});
  assert.equal(runtime.status().pendingSteps,2);
  await reply(2,{elapsed:12.05});
  assert.deepEqual(sent[3].command,{kind:'advance',seconds:.05,nightFastForward:true});
  await reply(3,{elapsed:12.1});
  assert.equal(sent[4].command.kind,'pause');
  await reply(4);await pause;
  assert.deepEqual(seen,[12,12.02,12.05,12.1,12.1]);
  assert.equal(runtime.status().pendingSteps,0);
 }finally{runtime.dispose();}
});
for(const [field,done,elapsed,remaining,batch=3,substepRemaining] of [
 ['encounterRecoveryCut',0,.02,.03],
 ['pendingRuinRecoveryCut',0,.02,.03],
 ['pendingRuinRecoveryCut',0,.02,.03,3,.01],
 ['pendingRuinRecoveryCut',1,.05,.05],
 ['cropWaveRecoveryCut',0,0,.05],
 ['cropWaveRecoveryCut',0,.02,.05],
 ['gateMotionRecoveryCut',0,0,.05],
 ['gateMotionRecoveryCut',0,0,.05,1],
 ['pendingFlightRecoveryCut',0,0,.05],
 ['pendingFlightRecoveryCut',0,0,.05,1],
 ['strikeEndpointRecoveryCut',0,.02,.05],
 ['strikeEndpointRecoveryCut',0,.02,.05,1],
 ['carryRaidRecoveryCut',1,.07,.03],
 ['carryRaidRecoveryCut',1,.05,0],
])test(`${field} preserves the interrupted timestep and later FIFO work (${remaining}s remaining in a ${batch}-step batch${substepRemaining?' with a retained substep':''})`,async()=>{
 let now=0,wake,allow=true,confirmed=0;
 const sent=[],publications=[];
 const client={ready:Promise.resolve(),submit(command){
  let resolve;
  const result=new Promise(done=>{resolve=done;});
  sent.push({command,resolve});
  return {accepted:true,result};
 },dispose(){}};
 const world={createConfirmedReceiver(){return {
  accept(message){confirmed=message.sequence;publications.push(message);return {accepted:true};},
  status(){return {sequence:confirmed,lastElapsed:publications.at(-1)?.elapsed??0};}
 };}};
 const runtime=createWorkerGameRuntime({client,world,session:'s',stepSeconds:.05,maxBatchSteps:batch,
  now:()=>now,schedule:callback=>(wake=callback,1),cancel(){},canDispatch:()=>allow,
  acceptNativeRecoveryCut(cut,sequence){
   assert.equal(sequence,2);assert.equal(cut.holdId,7);
   allow=false;runtime.suspendClockCapture();return true;
  }});
 const complete=async(index,extra={})=>{
  sent[index].resolve({sequence:index+1,events:[],residency:{missing:[]},...extra});
  await flush();
 };
 try{
  const started=runtime.start();await flush();await complete(0);await started;
  now=150;wake();assert.equal(sent[1].command.steps,batch===1?undefined:batch);
  const pause=runtime.submit({kind:'pause',reason:'menu'});
  const worldBoundary={version:1,authorityEpoch:'authority',nativeSession:1,ticket:11,effectiveTime:field==='encounterRecoveryCut'?elapsed:0};
  await complete(1,{elapsed,...(batch===1?{}:{stepsExecuted:done}),[field]:{version:1,holdId:7,
   ...(field==='pendingFlightRecoveryCut'?{pendingAt:elapsed,worldBoundary:null}:
     field==='strikeEndpointRecoveryCut'||field==='cropWaveRecoveryCut'&&elapsed>0?{pendingAt:elapsed,worldBoundary}:{worldBoundary}),
   ...(field==='carryRaidRecoveryCut'?{at:elapsed}:{}),remainingSeconds:remaining,
   ...(substepRemaining?{substepRemainingSeconds:substepRemaining}:{})}});
  assert.equal(runtime.status().confirmedElapsed,elapsed);
  assert.equal(runtime.status().pendingSteps,3-done+Number(!!substepRemaining));
  assert.equal(publications[1][field],undefined);
  now=5000;wake();assert.equal(sent.length,2);
  allow=true;runtime.resumeClockCapture();runtime.resumeDispatch();
  let cursor=2;
  if(substepRemaining){
   assert.deepEqual(sent[cursor].command,{kind:'advance',seconds:substepRemaining,nightFastForward:true});
   await complete(cursor++,{elapsed:elapsed+substepRemaining});
  }
  if(remaining>0&&remaining<.05){
   assert.deepEqual(sent[cursor].command,{kind:'advance',seconds:remaining-(substepRemaining??0),nightFastForward:true});
   await complete(cursor++,{elapsed:(done+1)*.05});
  }
  let remainingSteps=3-done-Number(remaining>0&&remaining<.05);
  while(remainingSteps){
   const next=Math.min(remainingSteps,batch);
   assert.deepEqual(sent[cursor].command,{kind:'advance',seconds:.05,...(next>1?{steps:next}:{}),nightFastForward:true});
   remainingSteps-=next;
   await complete(cursor++,{elapsed:(3-remainingSteps)/20,...(next>1?{stepsExecuted:next}:{})});
  }
  assert.equal(sent[cursor].command.kind,'pause');
  await complete(cursor,{elapsed:.15});await pause;
  assert.equal(runtime.status().pendingSteps,0);
 }finally{runtime.dispose();}
});
for(const {done,remaining,elapsed,nextCount,kind=4,tail} of [
 {done:1,remaining:.017,elapsed:.083,nextCount:1},
 {done:1,remaining:0,elapsed:.05,nextCount:2},
 {done:1,remaining:.017,elapsed:.083,nextCount:1,kind:2,tail:.007}
])test(`Hosted publishes a ${kind===4?'center':'wall'} ruin and requeues ${remaining}s of its interrupted step`,async()=>{
 let now=0,wake;
 const sent=[],accepted=[];
 const client={ready:Promise.resolve(),submit(command){
  let resolve;const result=new Promise(done=>{resolve=done;});
  sent.push({command,resolve});return {accepted:true,result};
 },dispose(){}};
 const world={createConfirmedReceiver(){return {
  accept(result){accepted.push(result);return {accepted:true};},
  status(){return {sequence:accepted.length,lastElapsed:accepted.at(-1)?.elapsed??0};}
 };}};
 const runtime=createWorkerGameRuntime({client,world,session:'s',stepSeconds:.05,maxBatchSteps:3,
  now:()=>now,schedule:callback=>(wake=callback,1),cancel(){}});
 const reply=async(index,extra={})=>{
  sent[index].resolve({sequence:index+1,elapsed:0,events:[],residency:{missing:[]},...extra});
  await flush();
 };
 try{
  const started=runtime.start();await flush();await reply(0);await started;
  now=150;wake();assert.equal(sent[1].command.steps,3);
  const pause=runtime.submit({kind:'pause',reason:'menu'});
  const worldBoundary={version:1,authorityEpoch:'authority',nativeSession:1,ticket:5,effectiveTime:elapsed};
  const at=elapsed-.008;
  const preparedReference={kind:'native-barrier-addition-reference',version:8,
   worldBoundary:{...worldBoundary,effectiveTime:at},sourceControlSequence:1,
   removal:{entityId:'structure-7',nativeIds:[4],proxy:{x:1,z:2,halfX:1,halfZ:.25,yaw:0,passMask:0}},
   collapse:{at,end:elapsed,clockSequence:9,previous:null}};
  const nativeWorldResources=kind===4?[{kind,worldBoundary,nativeCenterRuin:{acquired:worldBoundary}}]:
   [{version:1,kind,worldBoundary,chunks:[],removed:[],nativeBarrierAdditionBinding:{
    kind:'native-barrier-addition-attestation',version:1,preparedReference,
    reference:{...preparedReference,worldBoundary},nativeIds:[4]}}];
  await reply(1,{elapsed,stepsExecuted:done,nativeWorldResources,
   centerMotionPublication:{kind,version:1,worldBoundary,remainingSeconds:remaining,...(tail?{substepTailSeconds:tail}:{})}});
  assert.equal(accepted[1].centerMotionPublication,undefined);
  assert.deepEqual(accepted[1].nativeWorldResources,nativeWorldResources);
  let cursor=2;
  if(tail){
   assert.deepEqual(sent[cursor].command,{kind:'advance',seconds:tail,nightFastForward:true});
   await reply(cursor++,{elapsed:elapsed+tail});
  }
  if(remaining){
   assert.deepEqual(sent[cursor].command,{kind:'advance',seconds:remaining-(tail??0),nightFastForward:true});
   await reply(cursor++,{elapsed:.10});
  }
  assert.deepEqual(sent[cursor].command,{kind:'advance',seconds:.05,nightFastForward:true,...(nextCount>1?{steps:nextCount}:{})});
  await reply(cursor++,{elapsed:.15,stepsExecuted:nextCount});
  assert.equal(sent[cursor].command.kind,'pause');
  await reply(cursor,{elapsed:.15});await pause;
  assert.equal(runtime.status().pendingSteps,0);
 }finally{runtime.dispose();}
});
for(const [kind,name] of [[19,'Night Home'],[26,'center successor'],[27,'center Strike']])test(`Hosted publishes the ${name} boundary and preserves the partial step ahead of later commands`,async()=>{
 let now=0,wake;
 const sent=[],accepted=[];
 const client={ready:Promise.resolve(),submit(command){
  let resolve;
  sent.push({command,result:new Promise(done=>{resolve=done;}),resolve});
  return {accepted:true,result:sent.at(-1).result};
 },dispose(){}};
 const world={createConfirmedReceiver(){return {
  accept(result){accepted.push(result);return {accepted:true};},
  status(){return {sequence:accepted.length,lastElapsed:accepted.at(-1)?.elapsed??0};}
 };}};
 const runtime=createWorkerGameRuntime({client,world,session:'s',stepSeconds:.05,maxBatchSteps:2,
  now:()=>now,schedule:callback=>(wake=callback,1),cancel(){}});
 const reply=async(index,extra={})=>{
  sent[index].resolve({sequence:index+1,elapsed:12,events:[],residency:{missing:[]},...extra});
  await flush();
 };
 try{
  const started=runtime.start();await flush();await reply(0);await started;
  now=100;wake();assert.equal(sent[1].command.steps,2);
  const pause=runtime.submit({kind:'pause',reason:'menu'});
  const strike=kind===27,successor=kind===26;
  const worldBoundary={version:1,authorityEpoch:'authority',nativeSession:1,ticket:2,effectiveTime:11};
  await reply(1,{elapsed:12.02,stepsExecuted:0,centerMotionPublication:{version:1,kind,phase:successor?'successor':'endpoint',actorId:7,
   worldBoundary,remainingSeconds:.03,...(strike||successor?{at:12.02}:{}),...(strike?{substepTailSeconds:.01}:{})}});
  assert.equal(accepted[1].centerMotionPublication,undefined);
  let head=2;
  if(strike){
   assert.deepEqual(sent[head].command,{kind:'advance',seconds:.01,nightFastForward:true});
   await reply(head++,{elapsed:12.03});
  }
  if(successor){
   assert.deepEqual(sent[head].command,{kind:'advance',seconds:.03,nightFastForward:true});
   await reply(head++,{elapsed:12.02,stepsExecuted:0,centerMotionPublication:{version:1,kind,phase:'successor-acquired',
    actorId:7,worldBoundary:{...worldBoundary,ticket:3,effectiveTime:12.02},remainingSeconds:.03}});
  }
  assert.deepEqual(sent[head].command,{kind:'advance',seconds:strike?.03-.01:.03,nightFastForward:true});
  await reply(head++,{elapsed:12.05});
  assert.deepEqual(sent[head].command,{kind:'advance',seconds:.05,nightFastForward:true});
  await reply(head++,{elapsed:12.10});
  assert.deepEqual(sent[head].command,{kind:'pause',reason:'menu'});
  await reply(head,{elapsed:12.10});await pause;
  assert.equal(runtime.status().fault,null);
 }finally{runtime.dispose();}
});
for(const [kind,badHold] of [['crop',false],['Task',false],['Task',true]])test(
 `Hosted ${badHold?'rejects a foreign hold for':'can journal'} an acquired ${kind} while ordinary dispatch is frozen`,async()=>{
 let allow=true;
 const crop=kind==='crop',field=crop?'cropWaveRecoveryCut':'taskRecoveryCut';
 const submitted=[],received=[];
 const world={createConfirmedReceiver(){return {
  accept(message){received.push(message);return {accepted:true};},
  status(){return {sequence:received.length,lastElapsed:received.at(-1)?.elapsed??0};}
 };}};
 const client={ready:Promise.resolve(),submit(command){
  let resolve;
  const result=new Promise(done=>{resolve=done;});
  submitted.push({command,resolve});
  return {accepted:true,result};
 },dispose(){}};
 const boundary={version:1,authorityEpoch:'authority',nativeSession:1,ticket:6,effectiveTime:10};
 const expected={version:1,holdId:7,worldBoundary:boundary,...(crop?{remainingSeconds:0}:{})};
 const runtime=createWorkerGameRuntime({client,world,session:'s',startupSuspended:true,canDispatch:()=>allow,
  acceptNativeRecoveryCut(cut,sequence){
   assert.deepEqual(cut,expected);
   assert.equal(sequence,2);
   return true;
  }});
 const complete=(index,extra={})=>submitted[index].resolve({sequence:index+1,elapsed:10,events:[],residency:{missing:[]},...extra});
 try{
  const started=runtime.start();await flush();complete(0);await started;
  allow=false;
  const pause=runtime.submit({kind:'pause',reason:'menu'});
  pause.catch(()=>{});
  const captured=crop?runtime.captureNativeCropLoss(7):runtime.captureNativeTaskLoss(7);
  assert.deepEqual(submitted[1].command,{kind:'snapshot',[crop?'nativeCropLossHold':'nativeTaskLossHold']:7});
  complete(1,{[field]:{...expected,holdId:badHold?8:7}});
  if(badHold){
   await assert.rejects(captured,/Invalid acquired Task loss publication/);
   assert.equal(received.length,1);
   assert.equal(submitted.length,2);
   await assert.rejects(pause,/Invalid acquired Task loss publication/);
   return;
  }
  await captured;
  assert.equal(received[1][field],undefined);
  assert.equal(runtime.status().confirmedSequence,2);
  assert.equal(submitted.length,2);
  allow=true;runtime.resumeDispatch();
  assert.equal(submitted[2].command.kind,'pause');
  complete(2);await pause;
 }finally{runtime.dispose();}
});
test('Hosted retries the tutorial command that journaled Guardian loss and skips the redundant snapshot',async()=>{
 const pending=[];
 const received=[];
 const client={ready:Promise.resolve(),submit(command){
  let resolve;
  const result=new Promise(done=>{resolve=done;});
  pending.push({command,resolve});
  return {accepted:true,result};
 },dispose(){}};
 const world={createConfirmedReceiver(){return {
  accept(publication,meta){received.push({publication,meta});return {accepted:true};},
  status(){return {sequence:received.length,lastElapsed:10};}
 };}};
 const tutorial={kind:'tutorialCommand',action:'update',narrating:'mechanic.first-raid'};
 const cut={version:1,holdId:7,worldBoundary:{version:1,authorityEpoch:'authority',nativeSession:1,ticket:6,effectiveTime:10},
  remainingSeconds:0,retryCommand:true};
 let allow=true,journaled=false;
 const runtime=createWorkerGameRuntime({client,world,session:'s',startupSuspended:true,canDispatch:()=>allow,
  acceptNativeRecoveryCut(actual,sequence){
   assert.deepEqual(actual,cut);
   assert.equal(sequence,2);
   journaled=true;
   return true;
  }});
 const complete=(index,extra={})=>pending[index].resolve({sequence:index+1,elapsed:10,events:[],residency:{missing:[]},...extra});
 try{
  const started=runtime.start();await flush();complete(0);await started;
  const command=runtime.submit(tutorial);command.catch(()=>{});
  const next=runtime.submit({kind:'pause',reason:'menu'});next.catch(()=>{});
  assert.deepEqual(pending[1].command,tutorial);
  allow=false;
  const captured=runtime.captureNativeCropLoss(7,()=>!journaled);captured.catch(()=>{});
  complete(1,{cropWaveRecoveryCut:cut,value:null});
  await captured;
  assert.equal(received[1].meta.kind,'snapshot');
  assert.equal(received[1].publication.cropWaveRecoveryCut,undefined);
  assert.equal(pending.length,2);
  allow=true;
  runtime.resumeDispatch();
  assert.deepEqual(pending[2].command,tutorial);
  complete(2);
  assert.equal((await command).sequence,3);
  assert.equal(pending[3].command.kind,'pause');
  complete(3);
  await next;
  assert.equal(runtime.status().fault,null);
 }finally{runtime.dispose();}
});
test('batch window groups elapsed steps and commands flush earlier without losing order',async()=>{
 let time=0,seq=0,wake,delay;const sent=[],client={ready:Promise.resolve(),submit(command){let resolve;const result=new Promise(r=>{resolve=r;});sent.push({command,resolve,sequence:++seq});return {accepted:true,result};},dispose(){}};
 const world={createConfirmedReceiver(){let sequence=0;return {accept(message){sequence=message.sequence;return {accepted:true};},status(){return {sequence,lastElapsed:0};}};}};
 const runtime=createWorkerGameRuntime({client,world,session:'s',maxBatchSteps:8,batchWindowSteps:2,now:()=>time,schedule:(fn,ms)=>(wake=fn,delay=ms,1),cancel:()=>{}});
 const complete=async(index,extra={})=>{sent[index].resolve({sequence:sent[index].sequence,residency:{missing:[]},...extra});await flush();};
 const starting=runtime.start();await flush();await complete(0);await starting;assert.equal(delay,100);
 time=100;wake();assert.equal(sent[1].command.steps,2);await complete(1,{stepsExecuted:2});
 time=150;const paused=runtime.submit({kind:'pause',reason:'menu'});assert.equal(sent[2].command.kind,'advance');assert.equal(sent[2].command.steps,undefined);await complete(2);assert.equal(sent[3].command.kind,'pause');await complete(3);await paused;runtime.dispose();
});
test('background camera views coalesce only between simulation and command boundaries',async()=>{
 let time=0,seq=0;const sent=[],client={ready:Promise.resolve(),submit(command){let resolve;const result=new Promise(r=>{resolve=r;});sent.push({command,resolve,sequence:++seq});return {accepted:true,result};},dispose(){}};
 const world={createConfirmedReceiver(){let sequence=0;return {accept(message){sequence=message.sequence;return {accepted:true};},status(){return {sequence,lastElapsed:0};}};}};
 const runtime=createWorkerGameRuntime({client,world,session:'s',now:()=>time,schedule:()=>1,cancel:()=>{}}),complete=async(index)=>{sent[index].resolve({sequence:sent[index].sequence,residency:{missing:[]}});await flush();};
 const starting=runtime.start();await flush();await complete(0);await starting;
 const blocker=runtime.submit({kind:'pause',reason:'menu'}),view=x=>runtime.submit({kind:'setNavigationView',view:{x}},{backgroundView:true});
 const a=view(1),b=view(2);assert.equal(a,b);const action=runtime.submit({kind:'plant',id:'crop'});const c=view(3),d=view(4);assert.equal(c,d);
 time=50;const e=view(5),f=view(6);assert.equal(e,f);assert.notEqual(d,e);
 await complete(1);assert.equal(sent[2].command.view.x,2);await complete(2);assert.equal(sent[3].command.kind,'plant');await complete(3);assert.equal(sent[4].command.view.x,4);await complete(4);assert.equal(sent[5].command.kind,'advance');await complete(5);assert.equal(sent[6].command.view.x,6);await complete(6);
 await Promise.all([blocker,a,b,action,c,d,e,f]);runtime.dispose();
});
test('presentation backpressure keeps ticks compact and commands ordered until acknowledgement',async()=>{
 let time=0,allowed=true,seq=0,timer;const sent=[],client={ready:Promise.resolve(),submit(command){sent.push(command.kind);return {accepted:true,result:Promise.resolve({sequence:++seq,stepsExecuted:command.steps??1,residency:{missing:[]},saveAvailable:true})};},dispose(){}},world={createConfirmedReceiver(){let sequence=0;return {accept(message){sequence=message.sequence;return {accepted:true};},status(){return {sequence,lastElapsed:0};}};}};const runtime=createWorkerGameRuntime({client,world,session:'s',maxBatchSteps:100,canDispatch:()=>allowed,now:()=>time,schedule:fn=>(timer=fn,1),cancel:()=>{}});await runtime.start();allowed=false;time=50000;timer();const command=runtime.submit({kind:'pause',reason:'menu'});await flush();assert.deepEqual(sent,['snapshot']);assert.equal(runtime.status().pendingSteps,1000);assert.equal(runtime.status().queued,2);allowed=true;runtime.resumeDispatch();await command;assert.deepEqual(sent,['snapshot',...Array(10).fill('advance'),'pause']);assert.equal(runtime.status().pendingSteps,0);runtime.dispose();
});

test('a pending visual checkpoint waits for acknowledgement without reordering later commands',async()=>{
 let pending=true,sequence=0;const sent=[],client={ready:Promise.resolve(),submit(command){sent.push(command);return {accepted:true,result:Promise.resolve({sequence:++sequence,residency:{missing:[]},saveAvailable:true})};},dispose(){}},world={createConfirmedReceiver(){let n=0;return {accept(message){n=message.sequence;return {accepted:true}},status(){return {sequence:n,lastElapsed:0}}}}};
 const runtime=createWorkerGameRuntime({client,world,session:'s',now:()=>0,schedule:()=>1,cancel:()=>{},canDispatch:command=>!(pending&&command.visualTerrain)});await runtime.start();const checkpoint=runtime.submit({kind:'snapshot',visualTerrain:true}),pause=runtime.submit({kind:'pause',reason:'menu'});await flush();assert.deepEqual(sent.map(c=>c.kind),['snapshot']);pending=false;runtime.resumeDispatch();await Promise.all([checkpoint,pause]);assert.deepEqual(sent.map(c=>c.kind),['snapshot','snapshot','pause']);assert.equal(sent[1].visualTerrain,true);runtime.dispose();
});

test('cancelling a queued gate removal preserves earlier steps and the other commands',async()=>{
 let allowed=true,sequence=0;
 const sent=[];
 const client={ready:Promise.resolve(),submit(command){
  sent.push(command);
  return {accepted:true,result:Promise.resolve({sequence:++sequence,stepsExecuted:command.steps??1,residency:{missing:[]}})};
 },dispose(){}};
 const world={createConfirmedReceiver(){let received=0;return {
  accept(message){received=message.sequence;return {accepted:true};},
  status(){return {sequence:received,lastElapsed:0};}
 };}};
 let time=0,wake;
 const runtime=createWorkerGameRuntime({client,world,session:'s',now:()=>time,schedule:fn=>(wake=fn,1),cancel(){},canDispatch:()=>allowed});
 try{
  await runtime.start();
  allowed=false;time=50;wake();
  const command={kind:'removeWall',id:'cancel-gate',targetId:'structure-7'};
  const removed=runtime.submit(command,{nativeTerrainOwner:true});
  const checked=assert.rejects(removed,/lost Draw/);
  const pause=runtime.submit({kind:'pause',reason:'hidden'});
  const error=Error('lost Draw');
  assert.equal(runtime.cancelQueuedNativeStructureCommand({...command,targetId:'structure-8'},error),false);
  assert.equal(runtime.cancelQueuedNativeStructureCommand(command,error),true);
  assert.equal(runtime.cancelQueuedNativeStructureCommand(command,error),false);
  await checked;
  assert.equal(runtime.status().pendingSteps,1);
  allowed=true;runtime.resumeDispatch();
  await pause;
  assert.deepEqual(sent.map(entry=>entry.kind),['snapshot','advance','pause']);
 }finally{runtime.dispose();}
});

test('paused advance acknowledgements pass through the runtime without relaxing other commands',async()=>{
 let time=0,seq=0,wake;const seen=[],client={ready:Promise.resolve(),submit(command){const sequence=++seq;return {accepted:true,result:Promise.resolve({sequence,residency:{missing:[]},events:[],...(command.kind==='advance'?{unchanged:true,pausedAdvance:true}:{})})};},dispose(){}};
 const world={createConfirmedReceiver(){return {accept(message){seen.push(['full',message.sequence]);return {accepted:true};},acceptUnchanged(message){seen.push(['unchanged',message.sequence]);return {accepted:true};},status(){return {sequence:seq,lastElapsed:0};}};}};
 const runtime=createWorkerGameRuntime({client,world,session:'s',now:()=>time,schedule:fn=>(wake=fn,1),cancel:()=>{}});await runtime.start();time=50;wake();await flush();assert.deepEqual(seen,[['full',1],['unchanged',2]]);assert.equal(runtime.status().fault,null);runtime.dispose();
});

test('rejecting queued commands retains pending simulation steps and the authority',async()=>{
 let time=0,wake,allowed=true,seq=0;const client={ready:Promise.resolve(),submit(){return {accepted:true,result:Promise.resolve({sequence:++seq,residency:{missing:[]},events:[]})}},dispose(){}},world={createConfirmedReceiver(){return {accept:()=>({accepted:true}),status:()=>({sequence:seq,lastElapsed:0})}}};const runtime=createWorkerGameRuntime({client,world,session:'s',now:()=>time,schedule:fn=>(wake=fn,1),cancel:()=>{},canDispatch:()=>allowed});await runtime.start();allowed=false;time=100;wake();const pending=runtime.submit({kind:'pause',reason:'test'}),check=assert.rejects(pending,/recovery failed/);assert.equal(runtime.status().pendingSteps,2);runtime.rejectQueuedCommands(Error('recovery failed'));await check;assert.equal(runtime.status().pendingSteps,2);assert.equal(runtime.status().closed,false);runtime.dispose();
});

test('suspended startup preserves visibility commands without generating elapsed ticks',async()=>{
 let time=0,seq=0,wake=null;const sent=[],client={ready:Promise.resolve(),submit(command){let resolve;const result=new Promise(r=>resolve=r);sent.push({command,sequence:++seq,resolve});return {accepted:true,result};},dispose(){}},world={createConfirmedReceiver(){let sequence=0;return {accept(m){sequence=m.sequence;return {accepted:true};},status(){return {sequence,lastElapsed:0};}};}},runtime=createWorkerGameRuntime({client,world,session:'s',startupSuspended:true,startupCommand:{kind:'pause',reason:'hidden'},now:()=>time,schedule:fn=>(wake=fn,1),cancel:()=>{}}),finish=async i=>{sent[i].resolve({sequence:sent[i].sequence,residency:{missing:[]}});await flush();};
 const started=runtime.start();await flush();assert.deepEqual(sent[0].command,{kind:'pause',reason:'hidden'});time=10000;await finish(0);await started;assert.equal(wake,null);const resume=runtime.submit({kind:'resume',reason:'hidden'}),pause=runtime.submit({kind:'pause',reason:'hidden'});time=20000;await finish(1);await finish(2);await Promise.all([resume,pause]);assert.deepEqual(sent.map(x=>x.command.kind),['pause','resume','pause']);runtime.activateClock();assert.ok(wake);assert.throws(()=>runtime.activateClock(),/cannot activate/);time=20050;wake();assert.equal(sent[3].command.kind,'advance');await finish(3);runtime.dispose();
});

test('queue barrier drains only prior work without issuing a simulation command and supports cancellation',async()=>{
 let seq=0,allow=true;const sent=[],client={ready:Promise.resolve(),submit(command){let resolve;const result=new Promise(r=>{resolve=r;});sent.push({command,resolve,sequence:++seq});return {accepted:true,result};},dispose(){}},world={createConfirmedReceiver(){let sequence=0;return {accept(value){sequence=value.sequence;return {accepted:true};},status(){return {sequence,lastElapsed:0};}};}},runtime=createWorkerGameRuntime({client,world,session:'s',now:()=>0,schedule:()=>1,cancel(){},canDispatch:()=>allow}),complete=async index=>{const item=sent[index];item.resolve({sequence:item.sequence,residency:{missing:[]},events:[],pauses:[]});await flush();};try{const starting=runtime.start();await flush();await complete(0);await starting;allow=false;const before=runtime.submit({kind:'pause',reason:'hidden'}),barrier=runtime.queueBarrier(),after=runtime.submit({kind:'resume',reason:'hidden'});assert.deepEqual(sent.map(value=>value.command.kind),['snapshot']);allow=true;runtime.resumeDispatch();assert.equal(sent[1].command.kind,'pause');await complete(1);await before;await barrier;assert.deepEqual(sent.map(value=>value.command.kind),['snapshot','pause'],'the barrier pauses further dispatch until its owner continues');runtime.resumeDispatch();assert.equal(sent[2].command.kind,'resume');await complete(2);await after;allow=false;const blocked=runtime.submit({kind:'pause',reason:'menu'}),controller=new AbortController(),cancelled=runtime.queueBarrier({signal:controller.signal});controller.abort();await assert.rejects(cancelled,{name:'AbortError'});allow=true;runtime.resumeDispatch();await complete(3);await blocked;assert.deepEqual(sent.map(value=>value.command.kind),['snapshot','pause','resume','pause']);}finally{runtime.dispose();}
});

test('far query diagnostics identify queued view and player command blockers',async()=>{
 const client={ready:Promise.resolve(),submit:()=>({accepted:true,result:new Promise(()=>{})}),dispose(){}},world={createConfirmedReceiver:()=>({status:()=>({sequence:0,lastElapsed:0})})},runtime=createWorkerGameRuntime({client,world,session:'s',now:()=>0,schedule:()=>1,cancel:()=>{}});
 const starting=runtime.start();starting.catch(()=>{});await flush();const view=runtime.submit({kind:'setNavigationView'},{backgroundView:true}),action=runtime.submit({kind:'plant'});view.catch(()=>{});action.catch(()=>{});
 try{assert.equal(runtime.canDispatchFarQuery(),false);assert.deepEqual(runtime.farQueryBlockers(),{'background-view':1,plant:1});}finally{runtime.dispose();}
});


for(const kind of ['plant','foundVillage'])for(const reason of ['regions','owner'])
 test(`only the reserved world command may pass ${kind} waiting for ${reason}`,async()=>{
  const [retryField,regionsField]=kind==='plant'?['plantTerrainRetry','plantPlacementRegions']:
   ['villageTerrainRetry','villagePlacementRegions'];
  let canLoad=true,nextSequence=0;
  const sent=[],inputs=[];
  const client={ready:Promise.resolve(),submit(command){
   let resolve;
   const result=new Promise(done=>{resolve=done;});
   sent.push({command,sequence:++nextSequence,resolve});
   return {accepted:true,result};
  },dispose(){}};
  const world={createConfirmedReceiver(){
   let sequence=0;
   return {accept(message,meta){
    assert.equal(message.sequence,++sequence);
    assert.equal(message[regionsField],undefined);
    assert.equal(message[retryField],undefined);
    if(meta.presentationInput!==undefined)inputs.push([sequence,meta.presentationInput]);
    return {accepted:true};
   },status(){return {sequence,lastElapsed:0};}};
  }};
  const runtime=createWorkerGameRuntime({client,world,session:'placement-ordered',startupSuspended:true,
   canDispatchChunks:()=>canLoad});
  const complete=async(index,extra={})=>{
   sent[index].resolve({sequence:sent[index].sequence,residency:{missing:[]},...extra});
   await flush();
  };
  try{
   const start=runtime.start();await flush();await complete(0);await start;
   canLoad=false;
   const purchase=runtime.submit({kind,id:'same-purchase'},{presentationInput:17});
   purchase.catch(()=>{});
   const later=runtime.submit({kind:'snapshot'});
   later.catch(()=>{});
   await complete(1,{value:null,...(reason==='owner'?{[retryField]:'owner'}:{[regionsField]:['5,1']})});
   assert.equal(sent.length,2);
   assert.deepEqual(inputs,[]);
   const owner=runtime.submit({kind:'buildWallChain',id:'ready-wall'},{nativeTerrainOwner:true});
   owner.catch(()=>{});
   assert.deepEqual(sent[2].command,{kind:'buildWallChain',id:'ready-wall'});
   await complete(2,{value:true});
   assert.equal((await owner).value,true);
   assert.equal(sent.length,3);
   canLoad=true;runtime.resumeDispatch();
   let index=3;
   if(reason==='regions'){
    assert.deepEqual(sent[index].command,{kind:'addChunk',key:'5,1'});
    await complete(index++,{value:true});
   }
   assert.deepEqual(sent[index].command,{kind,id:'same-purchase'});
   await complete(index,{value:true});await purchase;
   assert.deepEqual(inputs,[[sent[index].sequence,17]]);
   assert.equal(sent[++index].command.kind,'snapshot');
   await complete(index);await later;
   assert.equal(runtime.status().fault,null);
  }finally{runtime.dispose();}
 });
