import * as THREE from 'three';
import {createWebGpuGuardianAttack} from '../src/rendering/webgpu-guardian-attack.js';
import {createWebGpuAgricultureVfx} from '../src/rendering/webgpu-agriculture-vfx.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {deserialize,serialize} from '../src/persistence/snapshots.js';
import {emit,observePresentationGameEvents} from '../src/simulation/game.js';
import {createConfirmedPresentationStream} from '../src/rendering/confirmed-presentation-stream.js';
import {acceptLiveTerrainCheckpoint} from '../src/rendering/live-terrain-checkpoint.js';
import {createConfirmedMotionFeed} from '../src/rendering/confirmed-motion-feed.js';
import {serializeConfirmedState} from '../src/simulation/confirmed-live-state.js';
import {openVisualStream} from '../src/simulation/visual-publication-stream.js';
import {createPresentationRecoveryJournal} from '../src/simulation/presentation-recovery-journal.js';
import {createMainSnapshotEncoder} from '../src/simulation/main-thread-snapshot-transport.js';
import {MAX_PENDING_PRESENTATION_INPUTS} from '../src/rendering/presentation-input-limits.js';
import {createConfirmedPresentationClock} from '../src/rendering/confirmed-presentation-clock.js';
const fixture=()=>deserialize(gunzipSync(readFileSync('tests/fixtures/manglares-123-d10-raid-state.json.gz')).toString());
test('mutation phase brackets confirmed state and closes on callback errors or reentrancy',()=>{
 for(const mode of ['ok','throw','end-throw','reentrant']){
  const state=fixture(),next=deserialize(serialize(state)),phases=[],errors=[],port={postMessage(){},start(){},close(){}},publication={kind:'publication',session:'s',publication:{session:'s',sequence:1,snapshot:serializeConfirmedState(next),events:[]},tick:true};let stream;
  stream=createConfirmedPresentationStream({port,session:'s',state,allowRecovery:true,terrain:{confirm(){phases.push('terrain');}},onError:error=>errors.push(error.message),onMutationPhase:event=>{phases.push(`${event.kind}:${event.phase}:${event.sequence}`);if(event.phase==='start'&&mode==='throw'||event.phase==='end'&&mode==='end-throw')throw Error('phase failed');if(event.phase==='start'&&mode==='reentrant')stream.acceptRecovery(publication);}});
  try{if(mode==='ok'){stream.acceptRecovery(publication);assert.deepEqual(phases,['commit:start:1','terrain','commit:end:1']);assert.equal(stream.status().closed,false);}else{assert.throws(()=>stream.acceptRecovery(publication));assert.equal(stream.status().closed,true);assert.equal(phases[0],'commit:start:1');assert.equal(phases.at(-1),'commit:abort:1');assert.equal(errors.length,1);}}finally{stream.dispose();}
 }
});
test('a failing end phase closes the stream before acknowledging a publication',()=>{
 const state=fixture(),next=deserialize(serialize(state)),sent=[],errors=[],phases=[],port={postMessage:value=>sent.push(value),start(){},close(){}},stream=createConfirmedPresentationStream({port,session:'s',state,terrain:{confirm(){}},onError:error=>errors.push(error.message),onMutationPhase:({phase})=>{phases.push(phase);if(phase==='end')throw Error('end rejected');}});
 try{port.onmessage({data:{kind:'publication',session:'s',publication:{session:'s',sequence:1,snapshot:serializeConfirmedState(next),events:[]}}});assert.equal(stream.status().closed,true);assert.deepEqual(phases,['start','end','abort']);assert.deepEqual(errors,['end rejected']);assert.equal(sent.some(message=>message.kind==='publicationAck'),false);}finally{stream.dispose();}
});
test('live journal resumes after a transient watering profile failure without dropping events',async()=>{
 const oldFetch=globalThis.fetch,oldBitmap=globalThis.createImageBitmap,paths=JSON.parse(readFileSync('public/content/watering-emitters.json')),libraries=JSON.parse(readFileSync('public/content/worker-actions.json')),catalogue=JSON.parse(readFileSync('public/content/vfx.json'));let attempts=0,now=0;
 globalThis.fetch=async url=>{if(String(url).includes('watering-emitters')&&++attempts===1)throw Error('offline');return {ok:true,json:async()=>String(url).includes('watering-emitters')?paths:String(url).includes('worker-actions')?libraries:catalogue,blob:async()=>new Blob(['x'])};};globalThis.createImageBitmap=async()=>({width:4096,height:2048,close(){}});
 const state=fixture();for(const worker of state.workers)worker.status='idle';const authority=deserialize(serialize(state)),journal=createPresentationRecoveryJournal({capacity:8,highWatermark:2}),events=[],bases=[],errors=[],mesh={};
 const post=(target,message)=>queueMicrotask(()=>target.onmessage?.({data:structuredClone(message)})),senderPort={postMessage:m=>post(receiverPort,m),start(){},close(){}},receiverPort={postMessage:m=>post(senderPort,m),start(){},close(){}};let receiver;
 const vfx=createWebGpuAgricultureVfx({scene:new THREE.Scene(),state,residency:{get:()=>mesh,getVisible:()=>mesh,surface:()=>0},includeWork:true,authoritativeWorkTerrain:true,now:()=>now,onError:()=>{},onWorkCheckpointReady:()=>{if(vfx.workCheckpointInputsReady())receiver?.workCheckpointReady();}});
 const sender=openVisualStream(senderPort,'s',()=>{},{workRecovery:true,recoveryJournal:journal,onCheckpointAcknowledged:base=>bases.push(base.sequence)});
 receiver=createConfirmedPresentationStream({port:receiverPort,session:'s',state,terrain:{confirm(){}},onConfirmed:message=>{events.push(...message.events.map(event=>event.type));vfx.sync(message.events);},onError:error=>errors.push(error),prepareWorkCheckpoint:message=>vfx.tryPrepareWorkCheckpoint(message.sequence)});
 const flush=()=>new Promise(resolve=>setTimeout(resolve,0)),packet=(sequence,checkpoint=false)=>{if(sequence>1)emit(authority,'NightStarted');return {session:'s',sequence,snapshot:serializeConfirmedState(authority),events:sequence===1?[]:[authority.events.at(-1)],physicsPose:null,...(checkpoint?{terrainCheckpoint:{sequence,chunks:[]}}:{})};};
 try{sender.publish(packet(1,true),true);await flush();assert.deepEqual(bases,[1]);const worker=authority.workers[0];worker.status='acting';worker.taskId='water-checkpoint';worker.actionRemaining=1;authority.tasks.push({id:'water-checkpoint',kind:'water',targetId:authority.plants[0].id});sender.publish(packet(2),true);await flush();await flush();assert.match(vfx.status().workFailure,/offline/);sender.publish(packet(3,true),true);await flush();assert.equal(journal.status().checkpointDeferred,true);assert.deepEqual(bases,[1]);assert.deepEqual(errors,[]);sender.publish(packet(4),true);await flush();assert.equal(sender.blocked(),true);assert.deepEqual(events,['NightStarted','NightStarted','NightStarted']);now=1001;await new Promise(resolve=>setTimeout(resolve,1100));await flush();assert.equal(attempts,2);assert.equal(journal.status().checkpointRetry,true);assert.equal(sender.blocked(),false);sender.publish(packet(5,true),true);await flush();assert.deepEqual(bases,[1,5]);assert.deepEqual(events,['NightStarted','NightStarted','NightStarted','NightStarted']);assert.deepEqual(errors,[]);}finally{vfx.dispose();receiver.dispose();sender.close();journal.dispose();globalThis.fetch=oldFetch;globalThis.createImageBitmap=oldBitmap;}
});
test('confirmed clock, poses, events and motion observe the same committed time',()=>{
 const state=fixture(),next=deserialize(serialize(state)),old=state.elapsed,clock=createConfirmedPresentationClock(old),order=[],port={postMessage:()=>order.push('ack'),close(){},start(){}};next.elapsed=old+.05;emit(next,'Test');const event=next.events.at(-1),check=kind=>{assert.equal(state.elapsed,next.elapsed);assert.equal(clock.elapsed,next.elapsed);order.push(kind);},stop=observePresentationGameEvents(state,()=>check('event'));
 const stream=createConfirmedPresentationStream({port,session:'s',state,presentationClock:clock,allowPresentationHold:true,terrain:{confirm:()=>check('terrain')},onPhysics:()=>check('physics'),onMotion:()=>check('motion'),onConfirmed:()=>check('confirmed')});
 try{stream.holdPresentation();port.onmessage({data:{kind:'publication',session:'s',publication:{session:'s',sequence:1,snapshot:serializeConfirmedState(next),events:[event],physicsPose:null}}});assert.equal(state.elapsed,old);assert.equal(clock.elapsed,old);assert.deepEqual(order,[]);stream.releasePresentation();assert.deepEqual(order,['physics','event','terrain','motion','confirmed','ack']);}finally{stop();stream.dispose();clock.dispose();}
});
test('clock ignores rejected publications and does not advance for unchanged acknowledgements',()=>{
 const state=fixture(),authority=deserialize(serialize(state)),clock=createConfirmedPresentationClock(state.elapsed),port={postMessage(){},close(){},start(){}},errors=[];let commits=0;const observedClock={get elapsed(){return clock.elapsed;},commit(value){commits++;clock.commit(value);}},stream=createConfirmedPresentationStream({port,session:'s',state,presentationClock:observedClock,terrain:{confirm(){}},onPhysics(){},onError:error=>errors.push(error)});
 try{port.onmessage({data:{kind:'publication',session:'s',publication:{session:'s',sequence:1,snapshot:serializeConfirmedState(authority),events:[],physicsPose:null}}});assert.equal(commits,1);port.onmessage({data:{kind:'publication',session:'s',publication:{session:'s',sequence:2,unchanged:true,slotId:state.slotId,stateSequence:state.sequence,elapsed:state.elapsed,pauses:[...state.pauses],saveAvailable:true,events:[]}}});assert.equal(commits,1);const before=clock.elapsed;authority.elapsed+=1;port.onmessage({data:{kind:'publication',session:'s',publication:{session:'s',sequence:3,snapshot:serializeConfirmedState(authority),events:[],physicsPose:{actorId:'forged'}}}});assert.equal(commits,1);assert.equal(clock.elapsed,before);assert.equal(stream.status().closed,true);assert.equal(errors.length,1);}finally{stream.dispose();clock.dispose();}
});
test('a presentation clock must start at the same time as the confirmed state',()=>{
 const state=fixture(),clock=createConfirmedPresentationClock(state.elapsed+1),port={postMessage(){},close(){},start(){}};try{assert.throws(()=>createConfirmedPresentationStream({port,session:'s',state,presentationClock:clock,terrain:{confirm(){}}}),/Invalid presentation stream/);}finally{clock.dispose();}
});
test('a failure after reconciliation fails closed with the clock matching the reconciled state',()=>{
 const state=fixture(),next=deserialize(serialize(state)),clock=createConfirmedPresentationClock(state.elapsed),messages=[],errors=[],port={postMessage:value=>messages.push(value),close(){this.closed=true;},start(){}};next.elapsed+=.2;
 const stream=createConfirmedPresentationStream({port,session:'s',state,presentationClock:clock,terrain:{confirm(){throw Error('unexpected terrain');}},onPhysics(){throw Error('pose application failed');},onError:error=>errors.push(error.message)});
 try{port.onmessage({data:{kind:'publication',session:'s',publication:{session:'s',sequence:1,snapshot:serializeConfirmedState(next),events:[],physicsPose:null}}});assert.equal(stream.status().closed,true);assert.equal(port.closed,true);assert.equal(clock.elapsed,state.elapsed);assert.equal(state.elapsed,next.elapsed);assert.deepEqual(messages,[]);assert.deepEqual(errors,['pose application failed']);}finally{stream.dispose();clock.dispose();}
});
test('recovery commits confirmed time before replay observers without sending an acknowledgement',()=>{
 const state=fixture(),next=deserialize(serialize(state)),clock=createConfirmedPresentationClock(state.elapsed),order=[],port={postMessage:()=>order.push('ack'),close(){},start(){}};next.elapsed+=.25;emit(next,'Test');const stop=observePresentationGameEvents(state,()=>{assert.equal(clock.elapsed,next.elapsed);order.push('event');}),stream=createConfirmedPresentationStream({port,session:'s',state,presentationClock:clock,allowRecovery:true,terrain:{confirm:()=>{assert.equal(clock.elapsed,next.elapsed);order.push('terrain');}},onConfirmed:()=>order.push('confirmed')});
 try{stream.acceptRecovery({kind:'publication',session:'s',publication:{session:'s',sequence:1,snapshot:serializeConfirmedState(next),events:[next.events.at(-1)],physicsPose:null},tick:true});assert.deepEqual(order,['event','terrain','confirmed']);assert.equal(clock.elapsed,next.elapsed);}finally{stop();stream.dispose();clock.dispose();}
});
test('incremental graphical channel preserves checkpoints, poses and event order',()=>{
 const state=fixture(),authority=deserialize(serialize(state)),journal=createPresentationRecoveryJournal(),sent=[],acks=[],observed=[],errors=[],bases=[];
 const senderPort={postMessage:value=>sent.push(structuredClone(value)),start(){},close(){}},receiverPort={postMessage:value=>acks.push(structuredClone(value)),start(){},close(){}};
 const sender=openVisualStream(senderPort,'s',()=>{},{incrementalTransport:true,recoveryJournal:journal,onCheckpointAcknowledged:value=>bases.push(value)}),receiver=createConfirmedPresentationStream({port:receiverPort,session:'s',state,terrain:{confirm:n=>observed.push(['terrain',n])},onPhysics:poses=>observed.push(['poses',poses.size]),onConfirmed:message=>observed.push(['events',message.events.map(event=>event.type)]),onError:error=>errors.push(error)});
 const first={session:'s',sequence:1,snapshot:serializeConfirmedState(authority),events:[],physicsPose:null,terrainCheckpoint:{sequence:1,chunks:[]}};sender.publish(first,true);receiverPort.onmessage({data:sent.shift()});senderPort.onmessage({data:acks.shift()});assert.equal(bases[0].sequence,1);
 authority.raid.animals[0].x+=.25;emit(authority,'NightStarted');const event=authority.events.at(-1),second={session:'s',sequence:2,snapshot:serializeConfirmedState(authority),events:[event],physicsPose:null};sender.publish(second,true);const wire=sent.shift();assert.equal(wire.publication.snapshotDelta.version,3);receiverPort.onmessage({data:wire});senderPort.onmessage({data:acks.shift()});
 assert.deepEqual(state,authority);assert.deepEqual(observed,[['poses',0],['terrain',1],['events',[]],['poses',0],['terrain',2],['events',['NightStarted']]]);assert.equal(journal.snapshot().entries[0].publication.snapshot,second.snapshot);assert.deepEqual(errors,[]);receiver.dispose();sender.close();journal.dispose();
});
test('replayed recovery is followed by a fresh live baseline and incremental updates',()=>{
 const state=fixture(),authority=deserialize(serialize(state)),acks=[],errors=[],port={postMessage:value=>acks.push(value.sequence),start(){},close(){}},receiver=createConfirmedPresentationStream({port,session:'s',state,initialSequence:1,allowRecovery:true,terrain:{confirm(){}},onPhysics(){},onError:error=>errors.push(error)}),encoder=createMainSnapshotEncoder();
 const publication=n=>({kind:'publication',session:'s',publication:{session:'s',sequence:n,snapshot:serializeConfirmedState(authority),events:[],physicsPose:null}});
 authority.raid.animals[0].x+=.1;receiver.acceptRecovery(publication(2));authority.raid.animals[0].x+=.1;const first=encoder.encode(publication(3));assert.equal(typeof first.publication.snapshot,'string');port.onmessage({data:first});
 authority.raid.animals[0].x+=.1;const second=encoder.encode(publication(4));assert.equal(second.publication.snapshotDelta.version,3);port.onmessage({data:second});assert.deepEqual(state,authority);assert.deepEqual(acks,[3,4]);assert.deepEqual(errors,[]);receiver.dispose();
});
test('tracked state changes reach consumers after reconciliation and before acknowledgement',()=>{
 const state=fixture(),next=deserialize(serialize(state)),order=[],port={postMessage:m=>order.push(['ack',m.sequence]),close(){},start(){}};
 const stream=createConfirmedPresentationStream({port,session:'s',state,trackChangedKeys:true,terrain:{confirm:n=>order.push(['terrain',n])},onConfirmed:(message,keys)=>order.push(['confirmed',message.sequence,[...keys],state.suppressed.length])});
 next.suppressed.push('new-prop');port.onmessage({data:{kind:'publication',session:'s',publication:{session:'s',sequence:1,snapshot:serialize(next),events:[],physicsPose:null}}});assert.deepEqual(order,[['terrain',1],['confirmed',1,['suppressed'],next.suppressed.length],['ack',1]]);stream.dispose();
});
test('selective crate change tracking distinguishes unrelated state and real crate changes',()=>{
 const state=fixture(),next=deserialize(serialize(state)),seen=[],port={postMessage(){},close(){},start(){}},stream=createConfirmedPresentationStream({port,session:'s',state,trackChangedKeys:['suppressed','crates'],terrain:{confirm(){}},onConfirmed:(_message,keys)=>seen.push([...keys])});
 const send=sequence=>port.onmessage({data:{kind:'publication',session:'s',publication:{session:'s',sequence,snapshot:serialize(next),events:[],physicsPose:null}}});try{next.elapsed+=.05;send(1);next.suppressed.push('new-prop');send(2);next.crates[0].x+=1;send(3);assert.deepEqual(seen,[[],['suppressed'],['crates']]);assert.equal(state.crates[0].x,next.crates[0].x);}finally{stream.dispose();}
});
test('certified unchanged publications skip scene reconciliation while still confirming terrain and sequence',()=>{
 const state=fixture(),order=[],port={postMessage:m=>order.push(['ack',m.sequence]),close(){},start(){}},stream=createConfirmedPresentationStream({port,session:'s',state,terrain:{confirm:n=>order.push(['terrain',n])},onConfirmed:m=>order.push(['changed',m.sequence]),onUnchanged:m=>order.push(['unchanged',m.sequence])});
 port.onmessage({data:{kind:'publication',session:'s',publication:{session:'s',sequence:1,snapshot:serialize(state),events:[],physicsPose:null}}});
 port.onmessage({data:{kind:'publication',session:'s',publication:{session:'s',sequence:2,unchanged:true,slotId:state.slotId,stateSequence:state.sequence,elapsed:state.elapsed,pauses:[...state.pauses],saveAvailable:true,events:[]}}});
 assert.deepEqual(order,[['terrain',1],['changed',1],['ack',1],['terrain',2],['unchanged',2],['ack',2]]);assert.equal(stream.status().sequence,2);stream.dispose();
});
test('explicit recovery accepts ordered publications without emitting live acknowledgements',()=>{
 const state=fixture(),next=deserialize(serialize(state)),sent=[],confirmed=[],port={postMessage:value=>sent.push(value),close(){},start(){}};
 const stream=createConfirmedPresentationStream({port,session:'s',state,allowRecovery:true,terrain:{confirm:value=>confirmed.push(value)}});
 next.elapsed+=.05;stream.acceptRecovery({kind:'publication',session:'s',publication:{session:'s',sequence:1,snapshot:serialize(next),events:[],physicsPose:null},tick:true});
 assert.equal(state.elapsed,next.elapsed);assert.deepEqual(confirmed,[1]);assert.deepEqual(sent,[]);stream.dispose();
});
test('authority failure rejects pending visual input without manufacturing a result',async()=>{const state=fixture(),before=serialize(state),errors=[],port={postMessage(){},close(){},start(){}},stream=createConfirmedPresentationStream({port,session:'s',state,terrain:{confirm(){}},allowPresentationInputs:true,onError:error=>errors.push(error.message)}),pending=stream.submitInputForQa(1,{kind:'castAttack'});port.onmessage({data:{kind:'presentationFailure',session:'s',message:'authority lost'}});await assert.rejects(pending,/authority lost/);assert.deepEqual(errors,['authority lost']);assert.equal(serialize(state),before);assert.equal(stream.status().closed,true);});
test('recoverable visual detachment terminates pending inputs as unknown without reporting an authority failure',async()=>{
 const state=fixture(),errors=[],journal=createPresentationRecoveryJournal(),post=(target,message)=>queueMicrotask(()=>target.onmessage?.({data:structuredClone(message)}));
 const senderPort={postMessage:m=>post(receiverPort,m),start(){},close(){}},receiverPort={postMessage:m=>post(senderPort,m),start(){},close(){}};
 const sender=openVisualStream(senderPort,'s',()=>{},{recoveryJournal:journal,onCheckpointAcknowledged(){},onPresentationInput(){}}),receiver=createConfirmedPresentationStream({port:receiverPort,session:'s',state,terrain:{confirm(){}},allowPresentationInputs:true,onError:error=>errors.push(error)});
 sender.publish({session:'s',sequence:1,snapshot:serializeConfirmedState(state),events:[],physicsPose:null,terrainCheckpoint:{sequence:1,chunks:[]}},true);await new Promise(resolve=>setTimeout(resolve,0));assert.equal(journal.status().base,1);
 const pending=receiver.submitInput(1,{kind:'castAttack'}),rejected=assert.rejects(pending,/outcomes are unknown/);await new Promise(resolve=>setTimeout(resolve,0));sender.detachForRecovery();await rejected;assert.equal(receiver.status().closed,true);assert.deepEqual(errors,[]);assert.equal(sender.status().detached,true);
 sender.publish({session:'s',sequence:2,snapshot:serializeConfirmedState(state),events:[{id:'confirmed'}],physicsPose:null},true);assert.equal(journal.snapshot().entries[0].publication.events[0].id,'confirmed');receiver.dispose();sender.close();journal.dispose();
});
test('presentation input backpressure rejects before posting and releases slots on authority failure',async()=>{
 const sent=[],port={postMessage:m=>sent.push(m),close(){},start(){}},stream=createConfirmedPresentationStream({port,session:'s',state:fixture(),terrain:{confirm(){}},allowPresentationInputs:true});
 const pending=[];for(let i=1;i<=MAX_PENDING_PRESENTATION_INPUTS;i++)pending.push(stream.submitInput(i,{}));
 await assert.rejects(stream.submitInput(MAX_PENDING_PRESENTATION_INPUTS+1,{}),/capacity/);assert.equal(sent.length,MAX_PENDING_PRESENTATION_INPUTS);
 port.onmessage({data:{kind:'presentationInputFailure',session:'s',id:1,message:'rejected'}});await assert.rejects(pending[0],/rejected/);
 const resumed=stream.submitInput(MAX_PENDING_PRESENTATION_INPUTS+1,{});assert.equal(sent.at(-1).id,MAX_PENDING_PRESENTATION_INPUTS+1);
 for(let i=2;i<=MAX_PENDING_PRESENTATION_INPUTS+1;i++)port.onmessage({data:{kind:'presentationInputFailure',session:'s',id:i,message:'rejected'}});
 const results=await Promise.allSettled([...pending.slice(1),resumed]);assert.ok(results.every(result=>result.status==='rejected'));stream.dispose();
});
test('work checkpoint acknowledgement waits for asynchronous preparation after state and terrain',async()=>{
 const state=fixture(),order=[],port={postMessage:m=>order.push(['ack',m]),close(){},start(){}},stream=createConfirmedPresentationStream({port,session:'s',state,terrain:{confirm:()=>order.push(['terrain'])},onConfirmed:()=>order.push(['confirmed']),prepareWorkCheckpoint:async message=>{order.push(['work']);return {version:1,sequence:message.sequence,effects:[]};}});port.onmessage({data:{kind:'publication',session:'s',publication:{session:'s',sequence:1,snapshot:serialize(state),events:[],physicsPose:null,terrainCheckpoint:{sequence:1,chunks:[]}}}});assert.deepEqual(order,[['terrain'],['confirmed']]);await new Promise(resolve=>setTimeout(resolve,0));assert.deepEqual(order.map(x=>x[0]),['terrain','confirmed','work','ack']);assert.equal(order[3][1].workCheckpoint.sequence,1);stream.dispose();
});
test('failure transferring an asynchronous work checkpoint closes the stream and reports the error',async()=>{
 const state=fixture(),errors=[],port={postMessage(){throw Error('ack transfer failed');},close(){this.closed=true;},start(){}},stream=createConfirmedPresentationStream({port,session:'s',state,terrain:{confirm(){}},onError:error=>errors.push(error.message),prepareWorkCheckpoint:async message=>({version:1,sequence:message.sequence,effects:[]})});
 port.onmessage({data:{kind:'publication',session:'s',publication:{session:'s',sequence:1,snapshot:serialize(state),events:[],physicsPose:null,terrainCheckpoint:{sequence:1,chunks:[]}}}});await new Promise(resolve=>setImmediate(resolve));assert.deepEqual(errors,['ack transfer failed']);assert.equal(stream.status().closed,true);assert.equal(port.closed,true);stream.dispose();
});
test('a transfer error cannot be mistaken for a temporary checkpoint preparation error',async()=>{
 const state=fixture(),sent=[],errors=[],port={postMessage(message){sent.push(message);const error=Error('ack transfer failed');error.code='work-checkpoint-terrain-pending';throw error;},close(){},start(){}},stream=createConfirmedPresentationStream({port,session:'s',state,terrain:{confirm(){}},onError:error=>errors.push(error.message),prepareWorkCheckpoint:async message=>({version:1,sequence:message.sequence,effects:[]})});port.onmessage({data:{kind:'publication',session:'s',publication:{session:'s',sequence:1,snapshot:serialize(state),events:[],physicsPose:null,terrainCheckpoint:{sequence:1,chunks:[]}}}});await new Promise(resolve=>setImmediate(resolve));assert.equal(sent.length,1);assert.equal(sent[0].checkpointUnavailable,undefined);assert.deepEqual(errors,['ack transfer failed']);assert.equal(stream.status().closed,true);stream.dispose();
});
test('terrain readiness during checkpoint preparation rearms only after the deferred acknowledgement',async()=>{
 const state=fixture(),sent=[],errors=[],port={postMessage:m=>sent.push(m),close(){this.closed=true;},start(){}},stream=createConfirmedPresentationStream({port,session:'s',state,terrain:{confirm(){}},onError:error=>errors.push(error.message),prepareWorkCheckpoint:()=>{const error=Error('terrain not ready');error.code='work-checkpoint-terrain-pending';throw error;}});
 port.onmessage({data:{kind:'publication',session:'s',publication:{session:'s',sequence:1,snapshot:serialize(state),events:[],physicsPose:null,terrainCheckpoint:{sequence:1,chunks:[]}}}});assert.equal(stream.workCheckpointReady(),true);await new Promise(resolve=>setImmediate(resolve));assert.deepEqual(sent,[{kind:'publicationAck',session:'s',sequence:1,checkpointUnavailable:true},{kind:'checkpointReady',session:'s'}]);assert.equal(stream.workCheckpointReady(),false);assert.deepEqual(errors,[]);assert.equal(stream.status().closed,false);stream.dispose();
});
test('only the typed temporary terrain error defers the work checkpoint',async()=>{
 const state=fixture(),sent=[],errors=[],port={postMessage:m=>sent.push(m),close(){},start(){}},stream=createConfirmedPresentationStream({port,session:'s',state,terrain:{confirm(){}},onError:error=>errors.push(error.message),prepareWorkCheckpoint:async()=>{throw Error('broken checkpoint');}});port.onmessage({data:{kind:'publication',session:'s',publication:{session:'s',sequence:1,snapshot:serialize(state),events:[],physicsPose:null,terrainCheckpoint:{sequence:1,chunks:[]}}}});await new Promise(resolve=>setImmediate(resolve));assert.deepEqual(sent,[]);assert.deepEqual(errors,['broken checkpoint']);assert.equal(stream.status().closed,true);stream.dispose();
});
test('QA hold retains one confirmed publication without exposing events, terrain or its ACK',()=>{
 const state=fixture(),next=deserialize(serialize(state)),actor=state.raid.animals[0],before=serialize(state),order=[],port={postMessage:m=>order.push(['ack',m.sequence]),close(){},start(){}},stop=observePresentationGameEvents(state,event=>order.push(['event',event.id]));
 const stream=createConfirmedPresentationStream({port,session:'s',state,allowPresentationHold:true,terrain:{confirm:n=>order.push(['terrain',n])},onConfirmed:m=>order.push(['confirmed',m.sequence])});
 try{next.elapsed+=.05;next.raid.animals[0].x+=1;emit(next,'Test');const event=next.events.at(-1);stream.holdPresentation();port.onmessage({data:{kind:'publication',session:'s',publication:{session:'s',sequence:1,snapshot:serialize(next),events:[event]}}});
  assert.equal(serialize(state),before);assert.equal(state.raid.animals[0],actor);assert.deepEqual(order,[]);assert.equal(stream.status().sequence,0);assert.equal(stream.status().receivedSequence,1);assert.equal(stream.status().receivedElapsed,next.elapsed);assert.equal(stream.status().held,true);
  stream.releasePresentation();assert.equal(state.raid.animals[0],actor);assert.equal(serialize(state),serialize(next));assert.deepEqual(order,[['event',event.id],['terrain',1],['confirmed',1],['ack',1]]);assert.equal(stream.status().sequence,1);assert.equal(stream.status().held,false);
 }finally{stream.dispose();stop();}
});
test('QA hold cancellation before receipt resumes immediately; dispose with held state never acknowledges it',()=>{
 const state=fixture(),port={acks:[],postMessage(m){this.acks.push(m)},close(){this.closed=true},start(){}},stream=createConfirmedPresentationStream({port,session:'s',state,allowPresentationHold:true,terrain:{confirm(){}}});
 stream.holdPresentation();stream.releasePresentation();port.onmessage({data:{kind:'publication',session:'s',publication:{session:'s',sequence:1,snapshot:serialize(state),events:[]}}});assert.equal(port.acks.length,1);
 stream.holdPresentation();port.onmessage({data:{kind:'publication',session:'s',publication:{session:'s',sequence:2,snapshot:serialize(state),events:[]}}});stream.dispose();assert.equal(port.acks.length,1);assert.equal(port.closed,true);assert.throws(()=>stream.releasePresentation(),/not held/);
});
test('QA hold validates physical poses immediately but applies them only with their state',()=>{
 const state=fixture(),next=deserialize(serialize(state)),actor=next.raid.animals[0],order=[],port={postMessage:()=>order.push('ack'),close(){},start(){}},stop=observePresentationGameEvents(state,()=>order.push('event'));
 actor.magicDown={phase:'falling',since:next.elapsed,until:next.elapsed+2};emit(next,'Test');const transform=[0,0,0,0,0,0,1,1,1,1],pose={actorId:actor.id,active:true,root:transform,model:transform,bones:[]},stream=createConfirmedPresentationStream({port,session:'s',state,allowPresentationHold:true,terrain:{confirm:()=>order.push('terrain')},validatePhysics:()=>order.push('validate'),onPhysics:()=>order.push('physics')});
 try{stream.holdPresentation();port.onmessage({data:{kind:'publication',session:'s',publication:{session:'s',sequence:1,snapshot:serializeConfirmedState(next),events:[next.events.at(-1)],physicsPose:pose}}});assert.deepEqual(order,['validate']);stream.releasePresentation();assert.deepEqual(order,['validate','physics','event','terrain','ack']);}finally{stream.dispose();stop();}
});
test('QA hold fails closed on an unexpected second publication and never acknowledges either',()=>{
 const state=fixture(),errors=[],port={postMessage(){throw Error('unexpected ack')},close(){this.closed=true},start(){}},stream=createConfirmedPresentationStream({port,session:'s',state,allowPresentationHold:true,terrain:{confirm(){throw Error('unexpected terrain')}},onError:e=>errors.push(e)}),before=serialize(state);
 stream.holdPresentation();port.onmessage({data:{kind:'publication',session:'s',publication:{session:'s',sequence:1,snapshot:before,events:[]}}});port.onmessage({data:{kind:'publication',session:'s',publication:{session:'s',sequence:2,snapshot:before,events:[]}}});assert.match(errors[0].message,/Invalid presentation publication/);assert.equal(stream.status().closed,true);assert.equal(port.closed,true);assert.equal(serialize(state),before);
});
test('automatic checkpoint confirms terrain then acknowledges its exact sequence without rebuilding',()=>{
 const state=fixture(),order=[],port={postMessage:m=>order.push(['ack',m.sequence]),close(){},start(){}},stream=createConfirmedPresentationStream({port,session:'s',state,terrain:{confirm:n=>order.push(['terrain',n])},onConfirmed:m=>{const result=acceptLiveTerrainCheckpoint(m,'s',()=>{throw Error('unexpected rebuild');});order.push(['checkpoint',result.sequence]);}});
 port.onmessage({data:{kind:'publication',session:'s',publication:{session:'s',sequence:1,snapshot:serialize(state),events:[],physicsPose:null,terrainCheckpoint:{sequence:1,chunks:[],recoveryOnly:true}}}});
 assert.deepEqual(order,[['terrain',1],['checkpoint',1],['ack',1]]);stream.dispose();
});
test('reconciles state and events before releasing terrain and acknowledging',()=>{
 const state=fixture(),authority=deserialize(serialize(state)),order=[],port={postMessage:m=>order.push(['ack',m.sequence]),close(){},start(){}},stop=observePresentationGameEvents(state,e=>order.push(['event',e.id])),stream=createConfirmedPresentationStream({port,session:'s',state,terrain:{confirm:sequence=>order.push(['terrain',sequence])},onConfirmed:m=>order.push(['confirmed',m.sequence])});
 emit(authority,'Test');const event=authority.events.at(-1);port.onmessage({data:{kind:'publication',session:'s',tick:false,firstSequence:1,publication:{session:'s',sequence:1,snapshot:serialize(authority),events:[event]}}});
 assert.deepEqual(order,[['event',event.id],['terrain',1],['confirmed',1],['ack',1]]);assert.equal(stream.status().sequence,1);stream.dispose();stop();
});
test('invalid sequence closes only the presentation stream',()=>{
 const state=fixture();let failure;const port={postMessage(){throw Error('unexpected ack');},close(){this.closed=true;},start(){}},stream=createConfirmedPresentationStream({port,session:'s',state,terrain:{confirm(){throw Error('unexpected terrain');}},onError:error=>{failure=error;}});
 port.onmessage({data:{kind:'publication',session:'s',tick:true,firstSequence:2,publication:{session:'s',sequence:2,snapshot:serialize(state),events:[]}}});assert.match(failure.message,/gap/);assert.equal(stream.status().closed,true);assert.equal(port.closed,true);
});
test('validates movement against confirmed state before exposing it or releasing terrain',()=>{
 const state=fixture(),actor=state.raid.animals[0],seen=[],errors=[],port={postMessage:m=>seen.push(['ack',m.sequence]),close(){},start(){}},stream=createConfirmedPresentationStream({port,session:'s',state,terrain:{confirm:n=>seen.push(['terrain',n])},onMotion:e=>seen.push(['motion',e.trace.actorId]),onConfirmed:m=>seen.push(['trace',m.motionTrace?.actorId]),onError:e=>errors.push(e)});
 const point={at:state.elapsed,x:actor.x,z:actor.z},trace={actorId:actor.id,start:point,end:{...point},segments:[],continuous:true,timed:true},publication={session:'s',sequence:1,elapsed:state.elapsed,snapshot:serialize(state),events:[],physicsPose:null,motionTrace:trace};
 port.onmessage({data:{kind:'publication',session:'s',publication}});assert.deepEqual(seen,[['terrain',1],['motion',actor.id],['trace',actor.id],['ack',1]]);assert.equal(errors.length,0);stream.dispose();
});
test('rejects forged motion before presentation state or terrain changes',()=>{
 const state=fixture(),before=serialize(state),actor=state.raid.animals[0],errors=[],port={postMessage(){throw Error('unexpected ack');},close(){},start(){}},stream=createConfirmedPresentationStream({port,session:'s',state,terrain:{confirm(){throw Error('unexpected terrain');}},onError:e=>errors.push(e)});
 const point={at:state.elapsed,x:actor.x,z:actor.z},trace={actorId:actor.id,start:point,end:{...point,x:point.x+1},segments:[],continuous:true,timed:true};port.onmessage({data:{kind:'publication',session:'s',publication:{session:'s',sequence:1,elapsed:state.elapsed,snapshot:serialize(state),events:[],physicsPose:null,motionTrace:trace}}});assert.match(errors[0].message,/Invalid observed path motion/);assert.equal(serialize(state),before);assert.equal(stream.status().sequence,0);assert.equal(stream.status().closed,true);
});
test('delivers an invalidation in order and removes the previous track',()=>{
 const state=fixture(),actor=state.raid.animals[0],feed=createConfirmedMotionFeed(),errors=[],port={postMessage(){},close(){},start(){}},stream=createConfirmedPresentationStream({port,session:'s',state,terrain:{confirm(){}},onMotion:event=>feed.accept(event),onError:error=>errors.push(error)});
 const point={at:state.elapsed,x:actor.x,z:actor.z},trace={actorId:actor.id,start:point,end:{...point},segments:[],continuous:true,timed:true},packet={session:'s',sequence:1,elapsed:state.elapsed,snapshot:serialize(state),events:[],physicsPose:null,motionTrace:trace};
 port.onmessage({data:{kind:'publication',session:'s',publication:packet}});assert.equal(feed.get(actor.id).trace,trace);
 const invalidation={actorId:actor.id,...point,reason:'pause'};port.onmessage({data:{kind:'publication',session:'s',publication:{session:'s',sequence:2,elapsed:state.elapsed,snapshot:serialize(state),events:[],physicsPose:null,motionInvalidation:invalidation}}});assert.equal(feed.get(actor.id).trace,null);assert.equal(feed.get(actor.id).invalidation.reason,'pause');assert.equal(feed.status().lastSequence,2);assert.deepEqual(errors,[]);stream.dispose();feed.dispose();
});
test('forwards physical ownership even when the publication has no motion payload',()=>{
 const state=fixture(),actor=state.raid.animals[0],feed=createConfirmedMotionFeed(),errors=[],port={postMessage(){},close(){},start(){}},stream=createConfirmedPresentationStream({port,session:'s',state,terrain:{confirm(){}},onMotion:event=>feed.accept(event),onError:error=>errors.push(error)});
 const point={at:state.elapsed,x:actor.x,z:actor.z},trace={actorId:actor.id,start:point,end:{...point},segments:[],continuous:true,timed:true},packet={session:'s',sequence:1,elapsed:state.elapsed,snapshot:serialize(state),events:[],physicsPose:null,motionTrace:trace};port.onmessage({data:{kind:'publication',session:'s',publication:packet}});assert.ok(feed.get(actor.id).trace);
 port.onmessage({data:{kind:'publication',session:'s',publication:{session:'s',sequence:2,elapsed:state.elapsed,snapshot:serialize(state),events:[],physicsPose:{actorId:actor.id,active:true}}}});assert.equal(feed.get(actor.id).trace,null);assert.equal(feed.get(actor.id).physical,true);assert.equal(feed.get(actor.id).invalidation.reason,'physical-pose');assert.deepEqual(errors,[]);stream.dispose();feed.dispose();
});
test('validates all physical poses before reconciliation and installs them before confirmed events',()=>{
 const state=fixture(),next=deserialize(serialize(state)),actor=next.raid.animals[0],order=[],errors=[],port={postMessage:()=>order.push('ack'),close(){},start(){}},stop=observePresentationGameEvents(state,()=>order.push('event'));
 actor.magicDown={phase:'falling',since:next.elapsed,until:next.elapsed+2};emit(next,'Test');const transform=[0,0,0,0,0,0,1,1,1,1],pose={actorId:actor.id,active:true,root:transform,model:transform,bones:[]},stream=createConfirmedPresentationStream({port,session:'s',state,terrain:{confirm:()=>order.push('terrain')},validatePhysics:poses=>{assert.equal(poses.get(actor.id),pose);order.push('validate');},onPhysics:poses=>{assert.equal(poses.get(actor.id),pose);order.push('physics');},onError:error=>errors.push(error)});
 port.onmessage({data:{kind:'publication',session:'s',publication:{session:'s',sequence:1,snapshot:serializeConfirmedState(next),events:[next.events.at(-1)],physicsPose:pose}}});assert.deepEqual(order,['validate','physics','event','terrain','ack']);assert.equal(errors.length,0);stream.dispose();stop();
});
test('rejects a physical pose for an animal which is not down before mutating state',()=>{
 const state=fixture(),before=serialize(state),actor=state.raid.animals[0],errors=[],port={postMessage(){throw Error('unexpected ack');},close(){},start(){}},stream=createConfirmedPresentationStream({port,session:'s',state,terrain:{confirm(){throw Error('unexpected terrain');}},onPhysics(){throw Error('unexpected pose');},onError:error=>errors.push(error)}),transform=[0,0,0,0,0,0,1,1,1,1];
 port.onmessage({data:{kind:'publication',session:'s',publication:{session:'s',sequence:1,snapshot:serialize(state),events:[],physicsPose:{actorId:actor.id,active:true,root:transform,model:transform,bones:[]}}}});assert.match(errors[0].message,/lacks active animal/);assert.equal(serialize(state),before);assert.equal(stream.status().sequence,0);stream.dispose();
});

test('publication journal drives real WebGPU guardian after snapshot reconciliation and suppresses same-publication exit',()=>{
 const state=fixture(),authority=deserialize(serialize(state)),animal=authority.raid.animals[0],errors=[],acks=[],port={postMessage:m=>acks.push(m),close(){},start(){}},scene=new THREE.Scene();
 const guardian=createWebGpuGuardianAttack({scene,state,renderer:{backend:{isWebGPUBackend:true}},loadModel:()=>new Promise(()=>{})});
 const stream=createConfirmedPresentationStream({port,session:'s',state,terrain:{confirm(){}},onConfirmed:m=>guardian.sync(m.presentationJournal,m.events),onError:e=>errors.push(e)});
 const selection={origin:{x:0,y:2,z:0},contact:{x:1,y:1,z:0}};emit(authority,'SpellActivated',{kind:'attack',targetId:animal.id,commandId:'cast',presentation:{elapsed:authority.elapsed,...selection}});const event=authority.events.at(-1);animal.status='gone';
 port.onmessage({data:{kind:'publication',session:'s',tick:true,firstSequence:1,publication:{session:'s',sequence:1,snapshot:serialize(authority),events:[event],presentationJournal:[{kind:'event',eventId:event.id},{kind:'animalGone',actorId:animal.id}]}}});
 assert.deepEqual(errors,[]);assert.equal(guardian.status().active,null);assert.equal(acks[0].sequence,1);stream.dispose();guardian.dispose();
});

test('compacted quiet recovery ticks preserve final state and ordered event against reference replay',async()=>{
 const {createPresentationRecoveryJournal}=await import('../src/simulation/presentation-recovery-journal.js');
 const authority=fixture(),reference=deserialize(serialize(authority)),compacted=deserialize(serialize(authority)),eventsA=[],eventsB=[],errors=[];
 const stopA=observePresentationGameEvents(reference,e=>eventsA.push(e.id)),stopB=observePresentationGameEvents(compacted,e=>eventsB.push(e.id));
 const portA={postMessage(){},close(){},start(){}},portB={postMessage(){},close(){},start(){}};
 const a=createConfirmedPresentationStream({port:portA,session:'s',state:reference,initialSequence:1,terrain:{confirm(){}},onError:e=>errors.push(e)}),b=createConfirmedPresentationStream({port:portB,session:'s',state:compacted,initialSequence:1,terrain:{confirm(){}},onError:e=>errors.push(e)});
 const journal=createPresentationRecoveryJournal({compactTicks:true});journal.begin(1);journal.confirm(1);
 for(let n=2;n<=4;n++){authority.elapsed+=.01;authority.time+=.01;let events=[];if(n===4){emit(authority,'Test');events=[authority.events.at(-1)];}const p={session:'s',sequence:n,snapshot:serialize(authority),events,physicsPose:null,pauses:[...authority.pauses]};journal.append(p,true);portA.onmessage({data:{kind:'publication',session:'s',publication:p,tick:true,firstSequence:n}});}
 for(const item of journal.snapshot().entries)portB.onmessage({data:{kind:'publication',session:'s',publication:item.publication,tick:item.tick,firstSequence:item.firstSequence??item.sequence}});
 assert.deepEqual(errors,[]);assert.equal(serialize(compacted),serialize(reference));assert.deepEqual(eventsB,eventsA);assert.equal(b.status().sequence,4);a.dispose();b.dispose();stopA();stopB();
});

test('a forged world start is rejected before state, terrain or ACK mutate',()=>{const state=fixture(),before=serialize(state),errors=[],order=[],port={postMessage:m=>order.push(['ack',m.sequence]),close(){this.closed=true},start(){}},stream=createConfirmedPresentationStream({port,session:'s',state,terrain:{confirm:n=>order.push(['terrain',n])},onError:e=>errors.push(e)}),at=state.elapsed,actors=[...(state.raid?.animals??[]),...state.workers].map(actor=>({actorId:actor.id,start:{at,x:actor.x,z:actor.z},end:{at,x:actor.x,z:actor.z},startStatus:actor.status,endStatus:actor.status,radius:actor.radius??.28,segments:[],continuous:true,timed:true}));actors[0].startStatus='forged';port.onmessage({data:{kind:'publication',session:'s',publication:{session:'s',sequence:1,snapshot:serialize(state),elapsed:at,events:[],worldMotionTrace:{start:at,end:at,actors,rosterChanged:false,topologyChanged:false,chunkChanged:false,terrainChanged:false}}}});assert.equal(port.closed,true);assert.match(errors[0].message,/world actor start/);assert.equal(serialize(state),before);assert.deepEqual(order,[]);});

test('held world trace requires the same terrain epoch and generation at both boundaries',()=>{const state=fixture(),port={postMessage(){},close(){},start(){}},at=state.elapsed,actors=[...(state.raid?.animals??[]),...state.workers].map(actor=>({actorId:actor.id,start:{at,x:actor.x,z:actor.z},end:{at,x:actor.x,z:actor.z},startStatus:actor.status,endStatus:actor.status,radius:actor.radius??.28,segments:[],continuous:true,timed:true})),trace={start:at,end:at,actors,rosterChanged:false,topologyChanged:false,chunkChanged:false,terrainChanged:false,terrainManifest:{epoch:'a',chunks:[{cx:0,cz:0,revision:1}]}};let generation=1,epoch='a';const received=[],terrain={confirm(){},revisionGeneration:()=>generation,matchesManifest:m=>m?.epoch===epoch},stream=createConfirmedPresentationStream({port,session:'s',state,terrain,allowPresentationHold:true,onMotion:e=>received.push(e)}),send=sequence=>port.onmessage({data:{kind:'publication',session:'s',publication:{session:'s',sequence,snapshot:serialize(state),elapsed:at,events:[],physicsPose:null,worldMotionTrace:trace}}});stream.holdPresentation();send(1);generation++;stream.releasePresentation();assert.equal(received[0].terrainReady,false);assert.deepEqual(new Set(received[0].actorIds),new Set(actors.map(actor=>actor.actorId)));send(2);assert.equal(received[1].terrainReady,true);stream.holdPresentation();send(3);epoch='b';stream.releasePresentation();assert.equal(received[2].terrainReady,false);stream.dispose();});

test('deferred work checkpoint resumes across the live channel without losing ordered events',async()=>{
 const state=fixture(),authority=deserialize(serialize(state)),journal=createPresentationRecoveryJournal({capacity:8,highWatermark:2}),events=[],bases=[],errors=[];let terrainReady=false;
 const post=(target,message)=>queueMicrotask(()=>target.onmessage?.({data:structuredClone(message)})),senderPort={postMessage:m=>post(receiverPort,m),start(){},close(){}},receiverPort={postMessage:m=>post(senderPort,m),start(){},close(){}};
 const sender=openVisualStream(senderPort,'s',()=>{},{workRecovery:true,recoveryJournal:journal,onCheckpointAcknowledged:base=>bases.push(base)}),receiver=createConfirmedPresentationStream({port:receiverPort,session:'s',state,terrain:{confirm(){}},onConfirmed:message=>events.push(...message.events.map(event=>event.type)),onError:error=>errors.push(error),prepareWorkCheckpoint:message=>{if(!terrainReady){const error=Error('pending terrain');error.code='work-checkpoint-terrain-pending';throw error;}return {version:1,sequence:message.sequence,effects:[]};}});
 const flush=()=>new Promise(resolve=>setTimeout(resolve,0)),packet=(sequence,checkpoint=false)=>{if(sequence>1)emit(authority,'NightStarted');return {session:'s',sequence,snapshot:serializeConfirmedState(authority),events:sequence===1?[]:[authority.events.at(-1)],physicsPose:null,...(checkpoint?{terrainCheckpoint:{sequence,chunks:[]}}:{})};};
 try{sender.publish(packet(1,true),true);await flush();assert.equal(journal.status().checkpointDeferred,true);assert.equal(journal.status().base,null);sender.publish(packet(2),true);await flush();sender.publish(packet(3),true);await flush();assert.deepEqual(events,['NightStarted','NightStarted']);assert.equal(journal.status().entries,0);assert.equal(sender.blocked(),false);terrainReady=true;assert.equal(receiver.workCheckpointReady(),true);await flush();assert.equal(journal.status().checkpointRetry,true);assert.equal(sender.blocked(),false);sender.publish(packet(4,true),true);await flush();assert.equal(journal.status().base,4);assert.deepEqual(bases.map(base=>base.sequence),[4]);assert.deepEqual(events,['NightStarted','NightStarted','NightStarted']);assert.deepEqual(errors,[]);}finally{receiver.dispose();sender.close();journal.dispose();}
});

test('guardian guide release rearms a saturated deferred checkpoint without another publication',async()=>{
 const state=fixture(),authority=deserialize(serialize(state)),journal=createPresentationRecoveryJournal({capacity:8,highWatermark:2}),events=[],bases=[],errors=[];
 const post=(target,message)=>queueMicrotask(()=>target.onmessage?.({data:structuredClone(message)})),senderPort={postMessage:m=>post(receiverPort,m),start(){},close(){}},receiverPort={postMessage:m=>post(senderPort,m),start(){},close(){}};
 let receiver;const guardian=createWebGpuGuardianAttack({scene:new THREE.Scene(),state,renderer:{backend:{isWebGPUBackend:true}},loadModel:()=>new Promise(()=>{}),onCheckpointReady:()=>receiver.workCheckpointReady()});
 const sender=openVisualStream(senderPort,'s',()=>{},{workRecovery:true,recoveryJournal:journal,onCheckpointAcknowledged:base=>bases.push(base.sequence)});
 receiver=createConfirmedPresentationStream({port:receiverPort,session:'s',state,terrain:{confirm(){}},onConfirmed:message=>events.push(...message.events.map(event=>event.type)),onError:error=>errors.push(error),prepareWorkCheckpoint:message=>{try{guardian.exportRecoveryCheckpoint(message.sequence);}catch(error){error.code='work-checkpoint-terrain-pending';throw error;}return {version:1,sequence:message.sequence,effects:[]};}});
 const flush=()=>new Promise(resolve=>setTimeout(resolve,0)),packet=(sequence,checkpoint=false)=>{if(sequence>1)emit(authority,'NightStarted');return {session:'s',sequence,snapshot:serializeConfirmedState(authority),events:sequence===1?[]:[authority.events.at(-1)],physicsPose:null,...(checkpoint?{terrainCheckpoint:{sequence,chunks:[]}}:{})};};
 try{sender.publish(packet(1,true),true);await flush();assert.deepEqual(bases,[1]);guardian.setGuide({origin:{x:0,y:1,z:0},camera:{x:0,y:3,z:4},target:[1,0,0]});sender.publish(packet(2,true),true);await flush();assert.equal(journal.status().checkpointDeferred,true);sender.publish(packet(3),true);await flush();assert.equal(sender.blocked(),true);assert.deepEqual(events,['NightStarted','NightStarted']);guardian.setGuide(null);await flush();assert.equal(journal.status().checkpointRetry,true);assert.equal(sender.blocked(),false);sender.publish(packet(4,true),true);await flush();assert.deepEqual(bases,[1,4]);assert.deepEqual(events,['NightStarted','NightStarted','NightStarted']);assert.deepEqual(errors,[]);}finally{guardian.dispose();receiver.dispose();sender.close();journal.dispose();}
});

test('preflight rejects an oversized recovery base before asking presentation for a work checkpoint',async()=>{
 const state=fixture(),authority=deserialize(serialize(state)),journal=createPresentationRecoveryJournal({incrementalSnapshots:true}),events=[],errors=[],bases=[];let captures=0;const post=(target,message)=>queueMicrotask(()=>target.onmessage?.({data:structuredClone(message)})),senderPort={postMessage:m=>post(receiverPort,m),start(){},close(){}},receiverPort={postMessage:m=>post(senderPort,m),start(){},close(){}};
 const sender=openVisualStream(senderPort,'s',()=>{},{workRecovery:true,incrementalTransport:true,recoveryJournal:journal,onCheckpointCandidate:c=>c.sequence===1,onCheckpointAcknowledged:c=>bases.push(c.sequence)}),receiver=createConfirmedPresentationStream({port:receiverPort,session:'s',state,terrain:{confirm(){}},onConfirmed:message=>events.push(...message.events.map(event=>event.type)),onError:error=>errors.push(error),prepareWorkCheckpoint:message=>{captures++;return {version:1,sequence:message.sequence,effects:[]};}}),flush=()=>new Promise(resolve=>setTimeout(resolve,0)),packet=sequence=>({session:'s',sequence,snapshot:serializeConfirmedState(authority),events:sequence===1?[]:[authority.events.at(-1)],physicsPose:null,terrainCheckpoint:{sequence,chunks:[]}});
 try{sender.publish(packet(1),true);await flush();assert.deepEqual(bases,[1]);emit(authority,'NightStarted');sender.publish(packet(2),true);await flush();assert.equal(captures,1);assert.deepEqual(events,['NightStarted']);assert.equal(journal.status().base,1);assert.equal(journal.snapshot().entries.length,1);assert.equal(sender.status().checkpointCapacityDeferred,true);assert.deepEqual(errors,[]);}finally{receiver.dispose();sender.close();journal.dispose();}
});

test('checkpoint preparation skip is rejected outside a checkpoint publication',()=>{
 const errors=[],port={postMessage(){},start(){},close(){}},state=fixture(),stream=createConfirmedPresentationStream({port,session:'s',state,terrain:{confirm(){}},prepareWorkCheckpoint:()=>{throw Error('must not run');},onError:error=>errors.push(error.message)});
 try{port.onmessage({data:{kind:'publication',session:'s',skipWorkCheckpoint:true,publication:{session:'s',sequence:1,snapshot:serializeConfirmedState(state),events:[],physicsPose:null}}});assert.deepEqual(errors,['Invalid checkpoint preparation option']);assert.equal(stream.status().closed,true);}finally{stream.dispose();}
});

test('incremental presentation remains ordered after the first recovery base is rejected',async()=>{
 const state=fixture(),authority=deserialize(serialize(state)),journal=createPresentationRecoveryJournal({incrementalSnapshots:true}),events=[],errors=[],bases=[];let captures=0;const post=(target,message)=>queueMicrotask(()=>target.onmessage?.({data:structuredClone(message)})),senderPort={postMessage:m=>post(receiverPort,m),start(){},close(){}},receiverPort={postMessage:m=>post(senderPort,m),start(){},close(){}};
 const sender=openVisualStream(senderPort,'s',()=>{},{workRecovery:true,incrementalTransport:true,recoveryJournal:journal,onCheckpointCandidate:c=>c.sequence!==1,onCheckpointAcknowledged:c=>bases.push(c.sequence)}),receiver=createConfirmedPresentationStream({port:receiverPort,session:'s',state,terrain:{confirm(){}},onConfirmed:message=>events.push(...message.events.map(event=>event.type)),onError:error=>errors.push(error),prepareWorkCheckpoint:message=>{captures++;return {version:1,sequence:message.sequence,effects:[]};}}),flush=()=>new Promise(resolve=>setTimeout(resolve,0)),packet=(sequence,checkpoint=false)=>({session:'s',sequence,snapshot:serializeConfirmedState(authority),events:sequence===2?[authority.events.at(-1)]:[],physicsPose:null,...(checkpoint?{terrainCheckpoint:{sequence,chunks:[]}}:{})});
 try{sender.publish(packet(1,true),true);await flush();assert.equal(journal.status().base,null);assert.equal(captures,0);emit(authority,'NightStarted');sender.publish(packet(2),true);await flush();assert.deepEqual(events,['NightStarted']);assert.equal(journal.status().checkpointRetry,true);sender.publish(packet(3,true),true);await flush();assert.deepEqual(bases,[3]);assert.equal(captures,1);assert.equal(receiver.status().sequence,3);assert.deepEqual(errors,[]);}finally{receiver.dispose();sender.close();journal.dispose();}
});

test('early recovery-only rejection keeps incremental presentation synchronized',async()=>{
 const state=fixture(),authority=deserialize(serialize(state)),journal=createPresentationRecoveryJournal({incrementalSnapshots:true}),events=[],errors=[],bases=[];let captures=0;const post=(target,message)=>queueMicrotask(()=>target.onmessage?.({data:structuredClone(message)})),senderPort={postMessage:m=>post(receiverPort,m),start(){},close(){}},receiverPort={postMessage:m=>post(senderPort,m),start(){},close(){}};
 const sender=openVisualStream(senderPort,'s',()=>{},{workRecovery:true,incrementalTransport:true,recoveryJournal:journal,onCheckpointMinimum:c=>c.sequence!==1,onCheckpointAcknowledged:c=>bases.push(c.sequence)}),receiver=createConfirmedPresentationStream({port:receiverPort,session:'s',state,terrain:{confirm(){}},onConfirmed:message=>events.push(...message.events.map(event=>event.type)),onError:error=>errors.push(error),prepareWorkCheckpoint:message=>{captures++;return {version:1,sequence:message.sequence,effects:[]};}}),flush=()=>new Promise(resolve=>setTimeout(resolve,0)),packet=(sequence,checkpoint=false)=>({session:'s',sequence,snapshot:serializeConfirmedState(authority),events:sequence===2?[authority.events.at(-1)]:[],physicsPose:null,...(checkpoint?{terrainCheckpoint:{sequence,recoveryOnly:true,chunks:[]}}:{})});
 try{sender.publish(packet(1,true),true);await flush();assert.equal(captures,0);assert.equal(journal.status().base,null);emit(authority,'NightStarted');sender.publish(packet(2),true);await flush();assert.deepEqual(events,['NightStarted']);assert.equal(journal.status().checkpointRetry,true);sender.publish(packet(3,true),true);await flush();assert.deepEqual(bases,[3]);assert.equal(captures,1);assert.deepEqual(errors,[]);}finally{receiver.dispose();sender.close();journal.dispose();}
});

test('confirmed recovery exit is superseded by a new physical pose in order',()=>{
 const state=fixture(),next=deserialize(serialize(state)),actor=next.raid.animals[0],events=[],errors=[],port={postMessage(){},close(){},start(){}};
 delete actor.magicDown;actor.status='walking';const transform=[0,0,0,0,0,0,1,1,1,1],pose={actorId:actor.id,active:true,visualTransition:'recovery-exit',root:transform,model:transform,bones:[]};
 const stream=createConfirmedPresentationStream({port,session:'s',state,terrain:{confirm(){}},onPhysics:poses=>events.push(poses.get(actor.id)?.visualTransition??'physical'),onError:error=>errors.push(error.message)});
 try{
  port.onmessage({data:{kind:'publication',session:'s',publication:{session:'s',sequence:1,snapshot:serializeConfirmedState(next),events:[],physicsPose:pose}}});
  actor.magicDown={phase:'falling',since:next.elapsed,until:next.elapsed+2};const physical={...pose};delete physical.visualTransition;
  port.onmessage({data:{kind:'publication',session:'s',publication:{session:'s',sequence:2,snapshot:serializeConfirmedState(next),events:[],physicsPose:physical}}});
  assert.deepEqual(events,['recovery-exit','physical']);assert.deepEqual(errors,[]);assert.equal(stream.status().sequence,2);
 }finally{stream.dispose();}
});

test('a late live viewer gets current state, timed events and retirements once on an incremental channel',()=>{
 const state=fixture(),game=deserialize(serialize(state)),sent=[],acks=[],observed=[],errors=[],confirmed=[];
 const up={postMessage:m=>sent.push(structuredClone(m)),start(){},close(){}};
 const down={postMessage:m=>acks.push(structuredClone(m)),start(){},close(){}};
 const sender=openVisualStream(up,'s',()=>{},{passive:true,diagnostics:true,incrementalTransport:true});
 const receiver=createConfirmedPresentationStream({port:down,session:'s',state,terrain:{confirm:n=>confirmed.push(n)},
  onConfirmed:m=>observed.push(m),onError:e=>errors.push(e)});
 const publish=(sequence,events=[],journal=[])=>sender.publish({session:'s',sequence,elapsed:game.elapsed,
  physicsPose:null,snapshot:serializeConfirmedState(game),events,presentationJournal:journal,
  ...(events.length?{presentationJournalVersion:2}:{}),terrainChanged:sequence===4},sequence!==3);
 try{
  publish(1);
  down.onmessage({data:sent.shift()});
  const expected=[];
  for(let n=2;n<=12;n++){
   game.elapsed+=.1;
   if(n===4){publish(n,[],[{kind:'animalGone',actorId:'former',at:game.elapsed}]);continue;}
   if(n!==2&&n!==9){publish(n);continue;}
   emit(game,'NightStarted');
   const event=game.events.at(-1);
   expected.push(event);
   publish(n,[event],[{kind:'event',eventId:event.id,at:event.simulationTime}]);
  }
  assert.equal(sent.length,0);
  assert.equal(sender.status().queued,1);
  assert.equal(sender.status().retained.eventFacts,5);
  up.onmessage({data:acks.shift()});
  const wire=sent.shift();
  assert.equal(wire.firstSequence,2);
  assert.equal(wire.publication.sequence,12);
  assert.ok(wire.publication.snapshotDelta);
  down.onmessage({data:wire});
  assert.deepEqual(errors,[]);
  assert.deepEqual(confirmed,[1,12]);
  assert.deepEqual(observed[1].events,expected);
  assert.deepEqual(observed[1].presentationJournal.map(f=>f.kind),['event','animalGone','event']);
  assert.ok(observed[1].terrainChanged);
  assert.deepEqual(state,game);
  up.onmessage({data:acks.shift()});
  assert.equal(sender.status().retained.bytes,0);
  assert.equal(sender.status().acknowledged,12);
 }finally{receiver.dispose();sender.close();}
});
