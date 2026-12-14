import {createPresentationRecoveryReplay} from '../src/simulation/presentation-recovery-replay.js';
import {preparePresentationRecoveryRetry} from '../src/simulation/presentation-recovery-journal.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {openVisualStream} from '../src/simulation/visual-publication-stream.js';
import {createPresentationRecoveryJournal} from '../src/simulation/presentation-recovery-journal.js';
test('a pending temporal checkpoint does not block authority and keeps later events for replay',()=>{
 const journal=createPresentationRecoveryJournal(),sent=[],bases=[],port={postMessage:value=>sent.push(value),start(){},close(){}},stream=openVisualStream(port,'s',()=>{},{receiptAcknowledgements:true,timelineHandshake:true,workRecovery:true,presentationCheckpoint:true,recoveryJournal:journal,onCheckpointAcknowledged:value=>bases.push(value)}),packet=(sequence,events=[])=>({sequence,elapsed:sequence,snapshot:JSON.stringify({suppressed:[],elapsed:sequence}),events,physicsPose:null}),receive=(kind,sequence,extra={})=>port.onmessage({data:{kind,session:'s',sequence,...extra}}),part=sequence=>({version:1,sequence,elapsed:sequence});
 try{port.onmessage({data:{kind:'presentationTimelineHello',session:'s',version:1,maxPublications:8,maxBytes:1000000}});stream.publish({...packet(1),terrainCheckpoint:{sequence:1,chunks:[]}},true);assert.equal(stream.blocked(),false);receive('publicationReceipt',1);journal.appendTerrain(2,[{cx:0,cz:0,revision:1}]);stream.publish(packet(2,[{id:'e2'}]),true);receive('publicationReceipt',2);stream.publish(packet(3,[{id:'e3'}]),true);assert.equal(stream.blocked(),false);assert.equal(journal.status().candidate,1);assert.equal(journal.status().through,3);
  receive('publicationAck',1,{workCheckpoint:{version:1,sequence:1,effects:[]},presentationCheckpoint:{...part(1),guardian:part(1),agriculture:part(1),blessing:part(1)}});assert.equal(bases[0].sequence,1);const replay=journal.snapshot().entries;assert.deepEqual(replay.map(item=>item.kind),['terrain','publication','publication']);assert.deepEqual(replay.filter(item=>item.kind==='publication').map(item=>item.publication.events[0].id),['e2','e3']);receive('publicationReceipt',3);receive('publicationAck',2);receive('publicationAck',3);assert.equal(stream.blocked(),false);assert.equal(stream.status().recoveryFailure,undefined);
 }finally{stream.close();journal.dispose();}
});
test('a rejected temporal checkpoint retains the old base and later ordered events',()=>{
 const journal=createPresentationRecoveryJournal(),port={postMessage(){},start(){},close(){}},stream=openVisualStream(port,'s',()=>{},{receiptAcknowledgements:true,workRecovery:true,recoveryJournal:journal,onCheckpointAcknowledged(){}}),packet=(sequence,events=[])=>({sequence,elapsed:sequence,snapshot:'s'+sequence,events,physicsPose:null}),send=(kind,sequence,extra={})=>port.onmessage({data:{kind,session:'s',sequence,...extra}});
 try{stream.publish({...packet(1),terrainCheckpoint:{sequence:1,chunks:[]}},true);send('publicationReceipt',1);send('publicationAck',1,{workCheckpoint:{version:1,sequence:1,effects:[]}});stream.publish({...packet(2,[{id:'e2'}]),terrainCheckpoint:{sequence:2,chunks:[]}},true);send('publicationReceipt',2);stream.publish(packet(3,[{id:'e3'}]),true);send('publicationReceipt',3);stream.publish(packet(4,[{id:'e4'}]),true);assert.equal(stream.blocked(),false);send('publicationAck',2,{checkpointUnavailable:true});assert.equal(journal.status().base,1);assert.deepEqual(journal.snapshot().entries.map(item=>item.publication.events[0].id),['e2','e3','e4']);send('publicationReceipt',4);send('publicationAck',3);send('publicationAck',4);assert.equal(stream.status().recoveryFailure,undefined);}finally{stream.close();journal.dispose();}
});
test('a pending checkpoint reserves journal capacity and resumes after acknowledgement',()=>{
 const journal=createPresentationRecoveryJournal({capacity:8,highWatermark:4}),port={postMessage(){},start(){},close(){}},stream=openVisualStream(port,'s',()=>{},{receiptAcknowledgements:true,recoveryJournal:journal,onCheckpointAcknowledged(){}}),packet=sequence=>({sequence,elapsed:sequence,snapshot:'s'+sequence,events:[{id:'e'+sequence}],physicsPose:null}),send=(kind,sequence)=>port.onmessage({data:{kind,session:'s',sequence}});
 try{stream.publish({...packet(1),terrainCheckpoint:{sequence:1,chunks:[]}},true);send('publicationReceipt',1);for(let sequence=2;sequence<=4;sequence++){assert.equal(stream.blocked(),false);stream.publish(packet(sequence),true);send('publicationReceipt',sequence);}assert.equal(stream.blocked(),true);assert.equal(journal.status().saturated,false);send('publicationAck',1);assert.equal(journal.status().base,1);assert.equal(stream.blocked(),false);assert.deepEqual(journal.snapshot().entries.map(item=>item.publication.events[0].id),['e2','e3','e4']);for(let sequence=2;sequence<=4;sequence++)send('publicationAck',sequence);}finally{stream.close();journal.dispose();}
});
test('a pending checkpoint reserves byte headroom before the journal saturates',()=>{
 const journal=createPresentationRecoveryJournal({maxBytes:40000,highWatermarkBytes:20000}),port={postMessage(){},start(){},close(){}},stream=openVisualStream(port,'s',()=>{},{receiptAcknowledgements:true,recoveryJournal:journal,onCheckpointAcknowledged(){}}),send=(kind,sequence)=>port.onmessage({data:{kind,session:'s',sequence}});
 try{stream.publish({sequence:1,elapsed:1,snapshot:'s1',events:[],physicsPose:null,terrainCheckpoint:{sequence:1,chunks:[]}},true);send('publicationReceipt',1);assert.equal(stream.blocked(),false);stream.publish({sequence:2,elapsed:2,snapshot:'s2',events:[{id:'e2'}],physicsPose:null,padding:new Uint8Array(15400)},true);send('publicationReceipt',2);assert.equal(journal.status().saturated,false);assert.equal(stream.blocked(),true);send('publicationAck',1);assert.equal(stream.blocked(),false);assert.equal(journal.snapshot().entries[0].publication.events[0].id,'e2');send('publicationAck',2);}finally{stream.close();journal.dispose();}
});
test('detached graphics stream releases its incremental base while the recovery journal remains intact',()=>{
 const journal=createPresentationRecoveryJournal(),port={postMessage(){},start(){},close(){}},stream=openVisualStream(port,'s',()=>{},{diagnostics:true,incrementalTransport:true,recoveryJournal:journal,onCheckpointAcknowledged(){}});
 const packet=(sequence,events=[])=>({sequence,snapshot:JSON.stringify({slotId:'s',sequence,actors:[{id:'a',value:'x'.repeat(4096)}]}),events,physicsPose:null});
 try{
  stream.publish({...packet(1),terrainCheckpoint:{sequence:1,chunks:[]}},true);
  port.onmessage({data:{kind:'publicationAck',session:'s',sequence:1}});
  assert.ok(stream.status().encoderRetainedBytes>0);
  stream.publish(packet(2,[{id:'e2'}]),true);stream.detachForRecovery();
  assert.equal(stream.status().encoderRetainedBytes,0);
  stream.publish(packet(3,[{id:'e3'}]),true);
  assert.equal(stream.status().encoderRetainedBytes,0);
  assert.deepEqual(journal.snapshot().entries.map(item=>item.publication.events[0].id),['e2','e3']);
 }finally{stream.close();journal.dispose();}
});
test('a failed recoverable stream releases its encoder without changing the journal',()=>{
 const journal=createPresentationRecoveryJournal(),port={postMessage(){},start(){},close(){}},stream=openVisualStream(port,'s',()=>{},{diagnostics:true,incrementalTransport:true,recoveryJournal:journal,onCheckpointAcknowledged(){}});
 const packet=(sequence,events=[])=>({sequence,snapshot:JSON.stringify({slotId:'s',sequence,actors:[{id:'a',value:'x'.repeat(4096)}]}),events,physicsPose:null});
 try{
  stream.publish({...packet(1),terrainCheckpoint:{sequence:1,chunks:[]}},true);
  port.onmessage({data:{kind:'publicationAck',session:'s',sequence:1}});
  stream.publish(packet(2,[{id:'e2'}]),true);
  assert.ok(stream.status().encoderRetainedBytes>0);
  stream.fail(Error('lost'));
  assert.equal(stream.status().encoderRetainedBytes,0);
  assert.equal(stream.status().recoveryFailure,'lost');
  assert.deepEqual(journal.snapshot().entries.map(item=>item.publication.events[0].id),['e2']);
 }finally{stream.close();journal.dispose();}
});
test('closing or failing a graphics stream releases its incremental base',()=>{
 for(const terminal of ['close','fail']){
  const port={postMessage(){},start(){},close(){}},stream=openVisualStream(port,'s',()=>{},{diagnostics:true,incrementalTransport:true});
  stream.publish({sequence:1,snapshot:JSON.stringify({actors:[{id:'a',value:'x'.repeat(4096)}]}),events:[],physicsPose:null},true);
  assert.ok(stream.status().encoderRetainedBytes>0);
  if(terminal==='close')stream.close();else stream.fail(Error('lost'));
  assert.equal(stream.status().encoderRetainedBytes,0);
 }
});
test('byte pressure blocks dispatch before the queue limit and resumes on acknowledgement',()=>{
 const sent=[],port={postMessage:value=>sent.push(value),start(){},close(){}},stream=openVisualStream(port,'s',()=>{},{maxRetainedBytes:4096,highWatermarkBytes:1024});stream.publish({sequence:1,snapshot:'a',events:[],physicsPose:null},true);stream.publish({sequence:2,snapshot:'b',events:[{id:'e'}],physicsPose:null,extra:new Uint8Array(1300)},true);assert.equal(stream.blocked(),true);assert.equal(stream.status().queued,1);port.onmessage({data:{kind:'publicationAck',session:'s',sequence:1}});assert.equal(stream.blocked(),false);assert.equal(sent[1].publication.events[0].id,'e');port.onmessage({data:{kind:'publicationAck',session:'s',sequence:2}});stream.close();
});

test('recoverable byte pressure detaches only after journaling the full boundary',async()=>{
 const {createPresentationRecoveryJournal}=await import('../src/simulation/presentation-recovery-journal.js'),journal=createPresentationRecoveryJournal(),notifications=[],port={postMessage(){},start(){},close(){this.closed=true;}},stream=openVisualStream(port,'s',()=>{},{recoveryJournal:journal,onCheckpointAcknowledged:()=>{},onBackpressureDetach:info=>notifications.push(info),maxRetainedBytes:4096,highWatermarkBytes:1024}),packet=n=>({sequence:n,snapshot:'s'+n,events:[],physicsPose:null});
 stream.publish({...packet(1),terrainCheckpoint:{sequence:1,chunks:[]}},true);port.onmessage({data:{kind:'publicationAck',session:'s',sequence:1}});stream.publish(packet(2),true);stream.publish({...packet(3),events:[{id:'e3'}],extra:new Uint8Array(1300)},true);assert.equal(stream.status().detached,true);assert.equal(port.closed,true);assert.equal(notifications[0].through,3);assert.equal(journal.snapshot().entries.at(-1).publication.events[0].id,'e3');stream.close();journal.dispose();
});
test('journal pressure starts recovery before saturation only for a backlogged consumer',async()=>{
 const {createPresentationRecoveryJournal}=await import('../src/simulation/presentation-recovery-journal.js');
 for(const slow of [false,true]){const journal=createPresentationRecoveryJournal({capacity:12,highWatermark:8}),notifications=[],port={postMessage(){},start(){},close(){this.closed=true;}},stream=openVisualStream(port,'s',()=>{},{recoveryJournal:journal,onCheckpointAcknowledged:()=>{},onBackpressureDetach:info=>notifications.push(info)}),packet=n=>({sequence:n,snapshot:'s'+n,events:[{id:'e'+n}],physicsPose:null});stream.publish({...packet(1),terrainCheckpoint:{sequence:1,chunks:[]}},true);port.onmessage({data:{kind:'publicationAck',session:'s',sequence:1}});
  for(let n=2;n<=7;n++){stream.publish(packet(n),true);if(!slow)port.onmessage({data:{kind:'publicationAck',session:'s',sequence:n}});}assert.equal(journal.status().saturated,false);assert.equal(stream.status().detached,slow);assert.equal(notifications.length,slow?1:0);if(slow){assert.equal(notifications[0].through,7);assert.deepEqual(journal.snapshot().entries.map(item=>item.publication.events[0].id),['e2','e3','e4','e5','e6','e7']);}stream.close();journal.dispose();}
});
test('authority failure sends a session-scoped terminal signal before closing',()=>{const sent=[],port={postMessage:m=>sent.push(m),start(){},close(){sent.push('closed');}},stream=openVisualStream(port,'session',()=>{});stream.fail(Error('authority lost'));assert.deepEqual(sent,[{kind:'presentationFailure',session:'session',message:'authority lost'},'closed']);assert.equal(stream.status().active,false);});
test('temporarily unavailable work checkpoint preserves the old recovery base and journal',()=>{
 const journal=createPresentationRecoveryJournal(),sent=[],bases=[],port={postMessage:m=>sent.push(m),start(){},close(){}},stream=openVisualStream(port,'s',()=>{},{workRecovery:true,recoveryJournal:journal,onCheckpointAcknowledged:c=>bases.push(c)}),packet=(sequence,events=[])=>({sequence,snapshot:'s'+sequence,events,physicsPose:null}),ack=(sequence,extra={})=>port.onmessage({data:{kind:'publicationAck',session:'s',sequence,...extra}}),work=sequence=>({version:1,sequence,effects:[]});
 stream.publish({...packet(1),terrainCheckpoint:{sequence:1,chunks:[]}},true);ack(1,{workCheckpoint:work(1)});stream.publish({...packet(2,[{id:'e2'}]),terrainCheckpoint:{sequence:2,chunks:[]}},true);stream.publish(packet(3,[{id:'e3'}]),true);ack(2,{checkpointUnavailable:true});assert.equal(journal.status().base,1);assert.equal(journal.status().checkpointDeferred,true);ack(3);assert.deepEqual(journal.snapshot().entries.map(item=>item.publication.events[0].id),['e2','e3']);port.onmessage({data:{kind:'checkpointReady',session:'s'}});assert.equal(journal.status().checkpointRetry,true);stream.publish({...packet(4),terrainCheckpoint:{sequence:4,chunks:[]}},true);ack(4,{workCheckpoint:work(4)});assert.deepEqual(bases.map(item=>item.sequence),[1,4]);assert.equal(journal.status().base,4);stream.close();journal.dispose();
});
test('first deferred checkpoint keeps the live stream running until terrain is ready',()=>{
 const journal=createPresentationRecoveryJournal({capacity:5,highWatermark:2}),port={postMessage(){},start(){},close(){}},stream=openVisualStream(port,'s',()=>{},{workRecovery:true,recoveryJournal:journal,onCheckpointAcknowledged(){}}),packet=sequence=>({sequence,snapshot:'s'+sequence,events:[{id:'e'+sequence}],physicsPose:null}),ack=(sequence,extra={})=>port.onmessage({data:{kind:'publicationAck',session:'s',sequence,...extra}});
 stream.publish({...packet(1),terrainCheckpoint:{sequence:1,chunks:[]}},true);ack(1,{checkpointUnavailable:true});stream.publish(packet(2),true);ack(2);stream.publish(packet(3),true);ack(3);assert.equal(journal.status().base,null);assert.equal(journal.status().entries,0);assert.equal(stream.blocked(),false);port.onmessage({data:{kind:'checkpointReady',session:'s'}});assert.equal(stream.blocked(),false);stream.publish({...packet(4),terrainCheckpoint:{sequence:4,chunks:[]}},true);ack(4,{workCheckpoint:{version:1,sequence:4,effects:[]}});assert.equal(journal.status().base,4);assert.deepEqual(journal.snapshot().entries,[]);stream.close();journal.dispose();
});
test('deferred checkpoint marker is rejected for the wrong boundary or with a checkpoint',()=>{
 for(const extra of [{checkpointUnavailable:true,workCheckpoint:{version:1,sequence:1,effects:[]}},{checkpointUnavailable:false}]){const journal=createPresentationRecoveryJournal(),port={postMessage(){},start(){},close(){this.closed=true;}},stream=openVisualStream(port,'s',()=>{},{workRecovery:true,recoveryJournal:journal,onCheckpointAcknowledged(){}});stream.publish({sequence:1,snapshot:'s',events:[],physicsPose:null,terrainCheckpoint:{sequence:1,chunks:[]}},true);port.onmessage({data:{kind:'publicationAck',session:'s',sequence:1,...extra}});assert.equal(port.closed,true);assert.equal(stream.status().recoveryFailure,'Invalid deferred work checkpoint');stream.close();journal.dispose();}
});
test('saturation emits an explicit failure rather than dropping queued events',()=>{const sent=[],port={postMessage:m=>sent.push(m),start(){},close(){this.closed=true;}},stream=openVisualStream(port,'s',()=>{});for(let sequence=1;sequence<=258;sequence++)stream.publish({sequence,snapshot:'s'+sequence,events:[{id:'event-'+sequence}],physicsPose:null},true);assert.equal(stream.status().active,false);assert.equal(port.closed,true);assert.equal(sent[0].publication.events[0].id,'event-1');assert.equal(sent.at(-1).kind,'presentationFailure');assert.match(sent.at(-1).message,/capacity exceeded/);});
test('backpressure can detach a slow consumer only after its events are journaled',async()=>{
 const {createPresentationRecoveryJournal}=await import('../src/simulation/presentation-recovery-journal.js'),journal=createPresentationRecoveryJournal({capacity:12,highWatermark:9}),sent=[],notifications=[],order=[],port={postMessage:m=>sent.push(m),start(){},close(){this.closed=true;order.push('close');}},stream=openVisualStream(port,'s',()=>order.push('ready'),{recoveryJournal:journal,onCheckpointAcknowledged:()=>{},highWatermark:2,onBackpressureDetach:info=>{notifications.push(info);order.push('detached');}}),packet=n=>({sequence:n,snapshot:'s'+n,events:[{id:'event-'+n}],physicsPose:null});
 stream.publish({...packet(1),terrainCheckpoint:{sequence:1,chunks:[]}},true);port.onmessage({data:{kind:'publicationAck',session:'s',sequence:1}});order.length=0;
 stream.publish(packet(2),true);stream.publish(packet(3),true);assert.equal(stream.blocked(),false);stream.publish(packet(4),true);
 assert.deepEqual(notifications,[{session:'s',base:1,through:4,queued:2}]);assert.deepEqual(order,['close','detached','ready']);assert.equal(stream.status().detached,true);assert.equal(stream.blocked(),false);
 stream.publish(packet(5),true);assert.deepEqual(journal.snapshot().entries.map(e=>e.publication.events[0].id),['event-2','event-3','event-4','event-5']);assert.equal(stream.blocked(),false);stream.close();journal.dispose();
});
test('backpressure never detaches without a complete unsaturated checkpoint',async()=>{
 const {createPresentationRecoveryJournal}=await import('../src/simulation/presentation-recovery-journal.js');
 for(const mode of ['no-base','saturated']){
  const journal=createPresentationRecoveryJournal({capacity:5,highWatermark:2}),notifications=[],port={postMessage(){},start(){},close(){this.closed=true;}},stream=openVisualStream(port,'s',()=>{},{recoveryJournal:journal,onCheckpointAcknowledged:()=>{},highWatermark:2,onBackpressureDetach:info=>notifications.push(info)}),packet=n=>({sequence:n,snapshot:'s'+n,events:[{id:'event-'+n}],physicsPose:null});
  if(mode==='saturated'){stream.publish({...packet(1),terrainCheckpoint:{sequence:1,chunks:[]}},true);port.onmessage({data:{kind:'publicationAck',session:'s',sequence:1}});}else stream.publish(packet(1),true);
  stream.publish(packet(2),true);stream.publish(packet(3),true);stream.publish(packet(4),true);
  assert.equal(stream.blocked(),true);assert.equal(stream.status().detached,false);assert.deepEqual(notifications,[]);assert.notEqual(port.closed,true);stream.close();journal.dispose();
 }
});
test('backpressure abandons an unacknowledged checkpoint without losing its events',async()=>{
 const {createPresentationRecoveryJournal,assertPresentationRecoveryBoundary}=await import('../src/simulation/presentation-recovery-journal.js'),journal=createPresentationRecoveryJournal({capacity:12,highWatermark:9}),bases=[],notifications=[],port={postMessage(){},start(){},close(){}},stream=openVisualStream(port,'s',()=>{},{workRecovery:true,recoveryJournal:journal,onCheckpointAcknowledged:c=>bases.push(c),highWatermark:2,onBackpressureDetach:x=>notifications.push(x)}),packet=n=>({sequence:n,snapshot:'s'+n,events:[{id:'event-'+n}],physicsPose:null});
 stream.publish({...packet(1),terrainCheckpoint:{sequence:1,chunks:[]}},true);port.onmessage({data:{kind:'publicationAck',session:'s',sequence:1,workCheckpoint:{version:1,sequence:1,effects:[]}}});
 stream.publish({...packet(2),terrainCheckpoint:{sequence:2,chunks:[]}},true);stream.publish(packet(3),true);stream.publish(packet(4),true);
 assert.equal(journal.status().candidate,null);assert.equal(assertPresentationRecoveryBoundary(journal,stream,bases[0],4),4);assert.equal(notifications.length,1);assert.deepEqual(journal.snapshot().entries.map(e=>e.publication.events[0].id),['event-2','event-3','event-4']);stream.close();journal.dispose();
});
test('backpressure detachment waits while a recovery handoff is in progress',async()=>{
 const {createPresentationRecoveryJournal}=await import('../src/simulation/presentation-recovery-journal.js'),journal=createPresentationRecoveryJournal({capacity:12,highWatermark:9}),notifications=[],port={postMessage(){},start(){},close(){}},state={allow:false},stream=openVisualStream(port,'s',()=>{},{recoveryJournal:journal,onCheckpointAcknowledged:()=>{},highWatermark:1,canBackpressureDetach:()=>state.allow,onBackpressureDetach:info=>notifications.push(info)}),packet=n=>({sequence:n,snapshot:'s'+n,events:[{id:'event-'+n}],physicsPose:null});
 stream.publish({...packet(1),terrainCheckpoint:{sequence:1,chunks:[]}},true);port.onmessage({data:{kind:'publicationAck',session:'s',sequence:1}});stream.publish(packet(2),true);stream.publish(packet(3),true);assert.equal(stream.blocked(),true);assert.equal(stream.status().detached,false);
 state.allow=true;stream.reconsiderBackpressure();assert.equal(stream.status().detached,true);assert.equal(stream.blocked(),false);assert.equal(notifications.length,1);assert.deepEqual(journal.snapshot().entries.map(e=>e.sequence),[2,3]);stream.close();journal.dispose();
});
test('source attribution reaches diagnostics without entering recovery entries or wire messages',async()=>{
 const {createPresentationRecoveryJournal}=await import('../src/simulation/presentation-recovery-journal.js'),journal=createPresentationRecoveryJournal(),sent=[],port={postMessage:m=>sent.push(m),start(){},close(){}},stream=openVisualStream(port,'s',()=>{},{diagnostics:true,recoveryJournal:journal,onCheckpointAcknowledged:()=>{}}),packet=n=>({sequence:n,snapshot:'s'+n,events:[],physicsPose:null});
 stream.publish({...packet(1),terrainCheckpoint:{sequence:1,chunks:[]}},false,{sourceKind:'snapshot'});port.onmessage({data:{kind:'publicationAck',session:'s',sequence:1}});stream.publish(packet(2),true,{sourceKind:'advance'});stream.publish(packet(3,[{id:'e'}]),false,{sourceKind:'castAttack'});
 assert.deepEqual(stream.status().queuedBySource,{castAttack:1});assert.equal(Object.hasOwn(sent[1],'sourceKind'),false);assert.equal(Object.hasOwn(journal.snapshot().entries[0].options,'sourceKind'),false);stream.close();journal.dispose();
});
test('work recovery preserves every publication and promotes only its matching checkpoint',async()=>{
 const {createPresentationRecoveryJournal}=await import('../src/simulation/presentation-recovery-journal.js'),journal=createPresentationRecoveryJournal(),sent=[],bases=[],port={postMessage:m=>sent.push(m),start(){},close(){}},stream=openVisualStream(port,'s',()=>{},{workRecovery:true,recoveryJournal:journal,onCheckpointAcknowledged:c=>bases.push(c)}),packet=n=>({sequence:n,snapshot:'s'+n,events:[],physicsPose:null}),base={...packet(1),terrainCheckpoint:{sequence:1,chunks:[]}};stream.publish(base,true);stream.publish(packet(2),true);stream.publish(packet(3),true);assert.equal(stream.status().queued,2);const workCheckpoint={version:1,sequence:1,effects:[]};port.onmessage({data:{kind:'publicationAck',session:'s',sequence:1,workCheckpoint}});assert.deepEqual(bases[0].workCheckpoint,workCheckpoint);assert.equal(sent[1].publication.sequence,2);port.onmessage({data:{kind:'publicationAck',session:'s',sequence:2}});assert.equal(sent[2].publication.sequence,3);assert.deepEqual(journal.snapshot().entries.map(e=>e.sequence),[2,3]);stream.close();journal.dispose();
});
test('incremental work recovery survives a lost consumer and an abandoned candidate',async()=>{
 const {createPresentationRecoveryJournal}=await import('../src/simulation/presentation-recovery-journal.js'),journal=createPresentationRecoveryJournal({incrementalSnapshots:true}),sent=[],bases=[],port={postMessage:m=>sent.push(m),start(){},close(){}},stream=openVisualStream(port,'s',()=>{},{workRecovery:true,incrementalTransport:true,recoveryJournal:journal,onCheckpointAcknowledged:c=>bases.push(c)}),packet=n=>({session:'s',sequence:n,snapshot:JSON.stringify({workers:Array.from({length:12},(_,i)=>({id:`w${i}`,x:i===0?n:i,data:'x'.repeat(100)}))}),events:[{id:`event-${n}`}],physicsPose:null}),base={...packet(1),terrainCheckpoint:{sequence:1,chunks:[]}};
 stream.publish(base,true);port.onmessage({data:{kind:'publicationAck',session:'s',sequence:1,workCheckpoint:{version:1,sequence:1,effects:[]}}});const second={...packet(2),terrainCheckpoint:{sequence:2,chunks:[]}};stream.publish(second,true);stream.publish(packet(3),true);stream.detachForRecovery();stream.publish(packet(4),true);
 const replay=journal.snapshot();assert.equal(bases[0].sequence,1);assert.equal(journal.status().candidate,null);assert.deepEqual(replay.entries.map(entry=>entry.publication.events[0].id),['event-2','event-3','event-4']);assert.deepEqual(replay.entries.map(entry=>JSON.parse(entry.publication.snapshot).workers[0].x),[2,3,4]);assert.equal(stream.status().recoveryFailure,undefined);stream.close();journal.dispose();
});
test('work recovery rejects an ACK without the exact checkpoint',()=>{const port={postMessage(){},start(){},close(){}},stream=openVisualStream(port,'s',()=>{},{workRecovery:true,onCheckpointAcknowledged:()=>{throw Error('must not promote');}});stream.publish({sequence:1,snapshot:'s',events:[],physicsPose:null,terrainCheckpoint:{sequence:1,chunks:[]}},true);port.onmessage({data:{kind:'publicationAck',session:'s',sequence:1}});assert.equal(stream.status().active,false);});
test('work checkpoint with another sequence fails before journal promotion',async()=>{const {createPresentationRecoveryJournal}=await import('../src/simulation/presentation-recovery-journal.js'),journal=createPresentationRecoveryJournal(),port={postMessage(){},start(){},close(){}},bases=[],stream=openVisualStream(port,'s',()=>{},{workRecovery:true,recoveryJournal:journal,onCheckpointAcknowledged:c=>bases.push(c)});stream.publish({sequence:1,snapshot:'s',events:[],physicsPose:null,terrainCheckpoint:{sequence:1,chunks:[]}},true);port.onmessage({data:{kind:'publicationAck',session:'s',sequence:1,workCheckpoint:{version:1,sequence:2,effects:[]}}});assert.deepEqual(bases,[]);assert.match(stream.status().recoveryFailure,/checkpoint/);assert.equal(journal.status().base,null);journal.dispose();});
test('explicit lost channel abandons only an unacknowledged candidate and journals later events',async()=>{
 const {createPresentationRecoveryJournal,assertPresentationRecoveryBoundary}=await import('../src/simulation/presentation-recovery-journal.js'),journal=createPresentationRecoveryJournal(),sent=[],bases=[],port={postMessage:m=>sent.push(m),start(){},close(){this.closed=true;}},stream=openVisualStream(port,'s',()=>{},{workRecovery:true,recoveryJournal:journal,onCheckpointAcknowledged:c=>bases.push(c)}),packet=(sequence,events=[])=>({sequence,snapshot:'s'+sequence,events,physicsPose:null}),base={...packet(1),terrainCheckpoint:{sequence:1,chunks:[]}};stream.publish(base,true);port.onmessage({data:{kind:'publicationAck',session:'s',sequence:1,workCheckpoint:{version:1,sequence:1,effects:[]}}});stream.publish({...packet(2,[{id:'e2'}]),terrainCheckpoint:{sequence:2,chunks:[]}},true);stream.publish(packet(3,[{id:'e3'}]),true);stream.detachForRecovery();assert.equal(port.closed,true);assert.equal(journal.status().candidate,null);stream.publish(packet(4,[{id:'e4'}]),true);assert.equal(assertPresentationRecoveryBoundary(journal,stream,bases[0],4),4);assert.deepEqual(journal.snapshot().entries.map(e=>e.publication.events[0].id),['e2','e3','e4']);port.onmessage({data:{kind:'publicationAck',session:'s',sequence:2,workCheckpoint:{version:1,sequence:2,effects:[]}}});assert.equal(bases.length,1);port.onmessageerror();assert.equal(stream.status().recoveryFailure,undefined);assert.equal(stream.blocked(),false);stream.close();journal.dispose();
});
test('visual loss without an acknowledged base does not detach the channel',async()=>{const {createPresentationRecoveryJournal}=await import('../src/simulation/presentation-recovery-journal.js'),journal=createPresentationRecoveryJournal(),port={postMessage(){},start(){},close(){this.closed=true;}},stream=openVisualStream(port,'s',()=>{},{workRecovery:true,recoveryJournal:journal,onCheckpointAcknowledged(){}});stream.publish({sequence:1,snapshot:'s',events:[],physicsPose:null,terrainCheckpoint:{sequence:1,chunks:[]}},true);assert.throws(()=>stream.detachForRecovery(),/unavailable/);assert.notEqual(port.closed,true);assert.equal(journal.status().candidate,1);stream.close();journal.dispose();});
test('a broken saturated presentation channel unblocks authoritative dispatch',()=>{let ready=0;const messages=[],port={postMessage(message){messages.push(message);},start(){},close(){this.closed=true;}},stream=openVisualStream(port,'s',()=>ready++),packet=sequence=>({sequence,events:[{id:`event-${sequence}`}],physicsPose:null,snapshot:String(sequence)});for(let n=1;n<=129;n++)stream.publish(packet(n),true);assert.equal(stream.blocked(),true);assert.equal(stream.status().queued,128);port.onmessage({data:{kind:'publicationAck',session:'wrong',sequence:1}});assert.equal(port.closed,true);assert.equal(stream.blocked(),false);assert.equal(ready,1);assert.equal(stream.status().active,false);assert.equal(messages.at(-1).kind,'presentationFailure');});
test('visual channel coalesces identical unchanged receipts without dropping events',()=>{let ready=0;const messages=[],port={postMessage(m){messages.push(m)},start(){},close(){}},stream=openVisualStream(port,'s',()=>ready++),full=n=>({sequence:n,events:[],physicsPose:null,elapsed:1,pauses:[],saveAvailable:true,snapshot:JSON.stringify({slotId:'x',sequence:7,elapsed:1})}),view=n=>({sequence:n,unchanged:true,slotId:'x',stateSequence:7,elapsed:1,pauses:[],events:[],saveAvailable:true});stream.publish(full(1),true);for(let n=2;n<=1001;n++)stream.publish(view(n),false);assert.equal(stream.status().queued,1);port.onmessage({data:{kind:'publicationAck',session:'s',sequence:1}});assert.equal(messages[1].firstSequence,2);assert.equal(messages[1].publication.sequence,1001);assert.equal(messages[1].backgroundView,true);assert.equal(ready,1);stream.close();});
test('an eventful tick folded with an unchanged view remains independently recoverable',()=>{
 const journal=createPresentationRecoveryJournal(),messages=[],bases=[],port={postMessage(m){messages.push(m)},start(){},close(){this.closed=true;}},stream=openVisualStream(port,'s',()=>{},{recoveryJournal:journal,onCheckpointAcknowledged:base=>bases.push(base)}),snapshot=JSON.stringify({slotId:'x',sequence:7,elapsed:1}),full=(sequence,events=[])=>({sequence,events,physicsPose:null,elapsed:1,pauses:[],saveAvailable:true,snapshot}),view=sequence=>({sequence,unchanged:true,slotId:'x',stateSequence:7,elapsed:1,pauses:[],events:[],saveAvailable:true});
 try{
  stream.publish({...full(1),terrainCheckpoint:{sequence:1,chunks:[]}},true);port.onmessage({data:{kind:'publicationAck',session:'s',sequence:1}});
  stream.publish(full(2),true);const events=[{id:'event-3',type:'SpellActivated'}],presentationJournal=[{kind:'event',eventId:'event-3',at:4}];stream.publish({...full(3,events),presentationJournal},true);stream.publish(view(4),false);
  assert.equal(stream.status().queued,1);assert.equal(preparePresentationRecoveryRetry(journal,stream,bases[0],4),4);
  const replay=journal.snapshot();assert.equal(replay.base,1);assert.equal(replay.through,4);assert.deepEqual(replay.entries.map(item=>item.sequence),[2,3,4]);assert.deepEqual(replay.entries[1].publication.events,events);assert.deepEqual(replay.entries[1].publication.presentationJournal,presentationJournal);assert.equal(replay.entries[2].publication.unchanged,true);
 }finally{stream.close();journal.dispose();}
});
test('a visual checkpoint is promoted only after its exact ordered acknowledgement',()=>{
 const sent=[],bases=[],port={postMessage:m=>sent.push(m),start(){},close(){}},stream=openVisualStream(port,'s',()=>{},{onCheckpointAcknowledged:checkpoint=>bases.push(checkpoint)}),base={sequence:2,snapshot:'state-2',physicsPose:{actorId:'a',active:true},events:[],terrainCheckpoint:{sequence:2,chunks:[{cx:0,cz:0}]}};
 stream.publish({sequence:1,snapshot:'state-1',physicsPose:null,events:[]},true);stream.publish(base,false);stream.publish({sequence:3,snapshot:'state-3',physicsPose:null,events:[{id:'event-3'}]},true);
 assert.equal(bases.length,0);port.onmessage({data:{kind:'publicationAck',session:'s',sequence:1}});assert.equal(bases.length,0);assert.equal(sent[1].publication,base);port.onmessage({data:{kind:'publicationAck',session:'s',sequence:2}});assert.deepEqual(bases,[base]);assert.equal(sent[2].publication.sequence,3);port.onmessage({data:{kind:'publicationAck',session:'s',sequence:3}});assert.equal(bases.length,1);stream.close();
});
test('invalid checkpoint is never made a recovery base',()=>{const bases=[],port={postMessage(){},start(){},close(){}},stream=openVisualStream(port,'s',()=>{},{onCheckpointAcknowledged:checkpoint=>bases.push(checkpoint)});stream.publish({sequence:1,snapshot:'x',physicsPose:null,events:[],terrainCheckpoint:{sequence:2,chunks:[]}},false);assert.equal(stream.status().active,false);assert.deepEqual(bases,[]);});
test('recovery journal starts at checkpoint publication and retains later events before ACK',async()=>{
 const {createPresentationRecoveryJournal}=await import('../src/simulation/presentation-recovery-journal.js'),journal=createPresentationRecoveryJournal({capacity:4,highWatermark:2}),bases=[],port={postMessage(){},start(){},close(){}},stream=openVisualStream(port,'s',()=>{},{recoveryJournal:journal,onCheckpointAcknowledged:value=>bases.push(value)}),full=(sequence,events=[])=>({sequence,events,physicsPose:null,snapshot:`state-${sequence}`});
 stream.publish(full(1),true);const base={...full(2),terrainCheckpoint:{sequence:2,chunks:[]}};stream.publish(base,false);stream.publish(full(3,[{id:'event-3'}]),true);port.onmessage({data:{kind:'publicationAck',session:'s',sequence:1}});port.onmessage({data:{kind:'publicationAck',session:'s',sequence:2}});
 assert.equal(bases[0],base);assert.equal(journal.snapshot().base,2);assert.equal(journal.snapshot().entries[0].publication.events[0].id,'event-3');stream.publish(full(4,[{id:'event-4'}]),true);assert.equal(stream.blocked(),true);stream.close();journal.dispose();
});

test('journal overflow blocks dispatch and cannot be accepted as a recovery boundary',async()=>{
 const {createPresentationRecoveryJournal,assertPresentationRecoveryBoundary}=await import('../src/simulation/presentation-recovery-journal.js'),journal=createPresentationRecoveryJournal({capacity:2,highWatermark:1}),port={postMessage(){},start(){},close(){}},bases=[],stream=openVisualStream(port,'s',()=>{},{recoveryJournal:journal,onCheckpointAcknowledged:base=>bases.push(base)}),full=n=>({sequence:n,events:[],physicsPose:null,snapshot:'s'+n});
 const base={...full(1),terrainCheckpoint:{sequence:1,chunks:[]}};stream.publish(base,true);port.onmessage({data:{kind:'publicationAck',session:'s',sequence:1}});stream.publish(full(2),true);stream.publish(full(3),true);stream.publish(full(4),true);
 assert.equal(stream.blocked(),true);assert.match(stream.status().recoveryFailure,/capacity/);assert.equal(journal.status().through,3);assert.throws(()=>assertPresentationRecoveryBoundary(journal,stream,bases[0],4),/incomplete/);
});

test('checkpoint renewal preserves ordered admission beyond 128 publications',async()=>{
 const {createPresentationRecoveryJournal,shouldCapturePresentationCheckpoint}=await import('../src/simulation/presentation-recovery-journal.js');
 const journal=createPresentationRecoveryJournal(),bases=[],sent=[],port={postMessage(m){sent.push(m)},start(){},close(){}},stream=openVisualStream(port,'s',()=>{},{recoveryJournal:journal,onCheckpointAcknowledged:base=>bases.push(base)});
 for(let n=1;n<=400;n++){
  const renew=shouldCapturePresentationCheckpoint(journal.status()),packet={sequence:n,events:n%13===0?[{id:`event-${n}`}]:[],physicsPose:null,snapshot:`state-${n}`,...(renew?{terrainCheckpoint:{sequence:n,chunks:[]}}:{})};
  assert.equal(stream.blocked(),false,`blocked before ${n}`);stream.publish(packet,true);assert.equal(sent.at(-1).publication.sequence,n);port.onmessage({data:{kind:'publicationAck',session:'s',sequence:n}});
 }
 assert.ok(bases.length>=5);assert.ok(journal.status().base>128);assert.equal(journal.status().through,400);assert.equal(stream.blocked(),false);
});

test('oversized checkpoint retains the prior base and retries only after a relevant change',()=>{
 let shared=0,nextBytes=100;const journal=createPresentationRecoveryJournal({capacity:8,highWatermark:6,maxBytes:2000,highWatermarkBytes:1000,sharedRetainedBytes:()=>shared}),port={postMessage(){},start(){},close(){}},bases=[],stream=openVisualStream(port,'s',()=>{},{recoveryJournal:journal,onCheckpointCandidate:c=>journal.canConfirm(c.sequence,{previousSharedBytes:shared,nextSharedBytes:nextBytes}),onCheckpointAcknowledged:c=>{bases.push(c.sequence);shared=nextBytes;}}),packet=(sequence,events=[])=>({sequence,snapshot:'s',events,physicsPose:null}),ack=sequence=>port.onmessage({data:{kind:'publicationAck',session:'s',sequence}}),publishBase=sequence=>stream.publish({...packet(sequence),terrainCheckpoint:{sequence,chunks:[]}},true);
 try{publishBase(1);ack(1);assert.deepEqual(bases,[1]);nextBytes=1100;publishBase(2);ack(2);assert.equal(stream.status().checkpointCapacityDeferred,true);assert.equal(journal.status().base,1);assert.equal(journal.snapshot().entries.length,1);stream.publish(packet(3),true);ack(3);assert.equal(journal.status().checkpointDeferred,true);stream.publish(packet(4,[{id:'changed'}]),true);ack(4);assert.equal(journal.status().checkpointRetry,true);nextBytes=100;publishBase(5);ack(5);assert.deepEqual(bases,[1,5]);assert.equal(journal.status().base,5);assert.deepEqual(journal.snapshot().entries,[]);}finally{stream.close();journal.dispose();}
});

test('an oversized first base leaves live delivery running and can retry after a world change',()=>{
 let nextBytes=1200;const journal=createPresentationRecoveryJournal({capacity:6,highWatermark:4,maxBytes:2000,highWatermarkBytes:1000,sharedRetainedBytes:()=>0}),sent=[],port={postMessage:m=>sent.push(m),start(){},close(){}},stream=openVisualStream(port,'s',()=>{},{recoveryJournal:journal,onCheckpointCandidate:c=>journal.canConfirm(c.sequence,{nextSharedBytes:nextBytes}),onCheckpointAcknowledged(){}}),packet=(sequence,events=[])=>({sequence,snapshot:'s',events,physicsPose:null}),ack=sequence=>port.onmessage({data:{kind:'publicationAck',session:'s',sequence}});
 try{stream.publish({...packet(1),terrainCheckpoint:{sequence:1,chunks:[]}},true);ack(1);assert.equal(journal.status().base,null);assert.equal(journal.status().entries,0);assert.equal(stream.blocked(),false);stream.publish(packet(2,[{id:'change'}]),true);ack(2);assert.equal(journal.status().checkpointRetry,true);nextBytes=100;stream.publish({...packet(3),terrainCheckpoint:{sequence:3,chunks:[]}},true);ack(3);assert.equal(journal.status().base,3);assert.equal(sent.filter(item=>item.kind==='publication').length,3);}finally{stream.close();journal.dispose();}
});

test('oversized recovery-only terrain is excluded from the journal before it is copied',()=>{
 let shared=0;const journal=createPresentationRecoveryJournal({incrementalSnapshots:true,capacity:8,highWatermark:6,maxBytes:4000,highWatermarkBytes:2000,sharedRetainedBytes:()=>shared}),sent=[],port={postMessage:m=>sent.push(m),start(){},close(){}},stream=openVisualStream(port,'s',()=>{},{workRecovery:true,incrementalTransport:true,recoveryJournal:journal,onCheckpointMinimum:()=>journal.canFitBase({previousSharedBytes:shared,nextSharedBytes:3000}),onCheckpointAcknowledged:()=>{shared=100;}}),packet=(sequence,events=[])=>({sequence,snapshot:JSON.stringify({sequence,padding:'x'.repeat(300)}),events,physicsPose:null}),ack=(sequence,extra={})=>port.onmessage({data:{kind:'publicationAck',session:'s',sequence,...extra}});
 try{stream.publish({...packet(1),terrainCheckpoint:{sequence:1,chunks:[]}},true);ack(1,{workCheckpoint:{version:1,sequence:1,effects:[]}});stream.publish({...packet(2,[{id:'e2'}]),terrainCheckpoint:{sequence:2,recoveryOnly:true,chunks:[{data:new Uint8Array(6000)}]}},true);assert.equal(sent.at(-1).skipWorkCheckpoint,true);ack(2);assert.equal(stream.status().active,true);assert.equal(stream.status().checkpointCapacityDeferred,true);const entry=journal.snapshot().entries[0].publication;assert.equal(entry.terrainCheckpoint,undefined);assert.deepEqual(entry.events,[{id:'e2'}]);assert.equal(journal.status().base,1);}finally{stream.close();journal.dispose();}
});

test('failed attachment retries from the intact base while abandoning only its pending candidate',()=>{
 const journal=createPresentationRecoveryJournal(),bases=[],port={postMessage(){},start(){},close(){this.closed=true;}},stream=openVisualStream(port,'s',()=>{},{recoveryJournal:journal,onCheckpointAcknowledged:base=>bases.push(base)}),packet=(sequence,events=[])=>({sequence,snapshot:'s'+sequence,events,physicsPose:null}),ack=sequence=>port.onmessage({data:{kind:'publicationAck',session:'s',sequence}});
 try{stream.publish({...packet(1),terrainCheckpoint:{sequence:1,chunks:[]}},true);ack(1);stream.publish({...packet(2,[{id:'retained'}]),terrainCheckpoint:{sequence:2,chunks:[]}},true);assert.equal(journal.status().candidate,2);assert.equal(preparePresentationRecoveryRetry(journal,stream,bases[0],2),2);assert.equal(stream.status().detached,true);assert.equal(journal.status().candidate,null);assert.equal(journal.status().base,1);assert.deepEqual(journal.snapshot().entries.map(entry=>entry.publication.events[0].id),['retained']);}finally{stream.close();journal.dispose();}
});
test('retry does not detach a channel when its journal boundary is incomplete',()=>{
 const journal=createPresentationRecoveryJournal(),port={postMessage(){},start(){},close(){}},stream=openVisualStream(port,'s',()=>{},{recoveryJournal:journal,onCheckpointAcknowledged(){}}),base={sequence:1};
 try{journal.begin(1);journal.confirm(1);assert.throws(()=>preparePresentationRecoveryRetry(journal,stream,base,2),{code:'recovery-incomplete'});assert.equal(stream.status().detached,false);}finally{stream.close();journal.dispose();}
});

for(const settled of [false,true])test('water environment survives replay and checkpoint renewal, settled='+settled,()=>{
 const journal=createPresentationRecoveryJournal({strictBoundaries:true}),sent=[],bases=[];
 const port={postMessage:value=>sent.push(value),close(){}};
 const stream=openVisualStream(port,'s',()=>{},{receiptAcknowledgements:true,timelineHandshake:true,presentationCheckpoint:true,
  recoveryJournal:journal,onCheckpointAcknowledged:value=>bases.push(value)});
 const packet=(sequence,elapsed,checkpoint=false)=>({sequence,elapsed,snapshot:JSON.stringify({suppressed:[],elapsed}),events:[],physicsPose:null,
  ...(checkpoint?{terrainCheckpoint:{sequence,chunks:[]}}:{})});
 const receive=(kind,sequence,extra={})=>port.onmessage({data:{kind,session:'s',sequence,...extra}});
 const ackCheckpoint=(sequence,elapsed)=>{const part={version:1,sequence,elapsed};receive('publicationAck',sequence,{presentationCheckpoint:{...part,guardian:part,agriculture:part,blessing:part}});};
 const activation={version:1,sequence:2,readyAt:Math.fround(48.3),...(settled?{waterSettled:true}:{})};
 try{
  receive('presentationTimelineHello',0,{version:1,maxPublications:8,maxBytes:1000000});
  stream.publish(packet(1,47.8,true),true);
  receive('publicationReceipt',1);ackCheckpoint(1,47.8);
  stream.publish(packet(2,48.3),true);receive('publicationReceipt',2);
  assert.equal(journal.waterEnvironmentActivation(),null);
  receive('publicationAck',2,{waterEnvironmentActivation:activation});
  assert.deepEqual(sent.at(-1),{kind:'waterEnvironmentCommitted',session:'s',activation});
  assert.equal(bases[0].waterEnvironmentActivation,undefined);
  assert.deepEqual(journal.waterEnvironmentActivation(),activation);
  assert.throws(()=>journal.recordWaterEnvironmentActivation(activation,2,48.3),/journal activation/);

  const output=[],replayPort={postMessage:message=>output.push(message)};
  const replay=createPresentationRecoveryReplay({port:replayPort,session:'s',checkpoint:bases[0],journal,atomicBoundaries:true});
  assert.equal(output[0].checkpoint.waterEnvironmentActivation,undefined);
  replayPort.onmessage({data:{kind:'recoveryAck',session:'s',id:1,sequence:1,phase:'checkpoint'}});
  assert.deepEqual(output[1].waterEnvironmentActivation,activation);
  assert.equal(output[1].publication.elapsed,48.3);
  replay.dispose();

  stream.publish(packet(3,48.45,true),true);
  receive('publicationReceipt',3);ackCheckpoint(3,48.45);
  const renewed=createPresentationRecoveryReplay({port:replayPort,session:'s',checkpoint:bases[1],journal,atomicBoundaries:true});
  assert.deepEqual(output.at(-1).checkpoint.waterEnvironmentActivation,activation);
  renewed.dispose();
 }finally{stream.close();journal.dispose();}
});

test('a water environment acknowledgement cannot claim a different simulation time',()=>{
 const journal=createPresentationRecoveryJournal({strictBoundaries:true}),sent=[];
 const port={postMessage:message=>sent.push(message),close(){}};
 const stream=openVisualStream(port,'s',()=>{},{receiptAcknowledgements:true,timelineHandshake:true,presentationCheckpoint:true,recoveryJournal:journal,onCheckpointAcknowledged(){}});
 const receive=(kind,fields)=>port.onmessage({data:{kind,session:'s',...fields}});
 try{
  receive('presentationTimelineHello',{version:1,maxPublications:8,maxBytes:1000000});
  stream.publish({sequence:1,elapsed:4,snapshot:'{"elapsed":4,"suppressed":[]}',events:[]},true);
  receive('publicationReceipt',{sequence:1});
  receive('publicationAck',{sequence:1,waterEnvironmentActivation:{version:1,sequence:1,readyAt:3}});
  assert.equal(sent.at(-1).kind,'presentationFailure');
  assert.match(stream.status().recoveryFailure,/journal activation/);
  assert.equal(journal.waterEnvironmentActivation(),null);
 }finally{stream.close();journal.dispose();}
});

test('passive scene delivery spaces quiet frames but flushes facts, invalidations and controls',()=>{
 const sent=[],port={postMessage:m=>sent.push(m),start(){},close(){}};
 const stream=openVisualStream(port,'s',()=>{},{passive:true});
 const publish=(sequence,extra={},tick=true)=>stream.publish({sequence,elapsed:sequence*.125,events:[],physicsPose:null,snapshot:String(sequence),...extra},tick);
 const ack=sequence=>port.onmessage({data:{kind:'publicationAck',session:'s',sequence}});
 try{
  publish(1,{},false);ack(1);
  for(let i=2;i<9;i++)publish(i);
  assert.equal(sent.length,1);
  publish(9);ack(9);
  publish(10);
  publish(11,{events:[{id:'arrival'}]});ack(11);
  publish(12,{motionInvalidation:true});ack(12);
  publish(13,{},false);ack(13);
  assert.deepEqual(sent.map(m=>m.publication.sequence),[1,9,11,12,13]);
  assert.equal(sent[2].publication.events[0].id,'arrival');
 }finally{stream.close();}
});

test('a passive scene never fences the game, including at the hard memory or publication limit',()=>{
 for(const limits of [{highWatermark:2},{maxRetainedBytes:3000}]){
  const sent=[],port={postMessage:m=>sent.push(m),start(){},close(){}};
  const stream=openVisualStream(port,'s',()=>{},{passive:true,...limits});
  try{
   for(let sequence=1;sequence<=300;sequence++){
    stream.publish({sequence,elapsed:sequence,events:[{id:sequence}],physicsPose:null,snapshot:'scene'},true);
    assert.equal(stream.blocked(),false);
   }
   assert.equal(stream.status().active,false);
   assert.equal(sent.at(-1).kind,'presentationFailure');
   assert.match(sent.at(-1).message,/capacity exceeded/);
   assert.equal(sent.filter(m=>m.kind==='presentationFailure').length,1);
  }finally{stream.close();}
 }
 assert.throws(()=>openVisualStream({},'s',()=>{},{passive:true,receiptAcknowledgements:true}),/Passive presentation/);
});

test('live scene folding preserves exact input, motion and heading identity boundaries',()=>{
 for(const boundary of [
  {presentationInput:7},{motionInvalidation:{actorId:'w'}},{motionTrace:{}},{worldMotionTrace:{}},
  {presentationWorkerHeadings:[{id:'w',yaw:1,add:true}]},{presentationWorkerHeadings:[{id:'w',yaw:null}]},
  {terrainCheckpoint:{sequence:3}},{futureProtocol:true}
 ]){
  const sent=[],port={postMessage:m=>sent.push(m),start(){},close(){}};
  const stream=openVisualStream(port,'s',()=>{},{passive:true});
  try{
   for(let sequence=1;sequence<=5;sequence++)stream.publish({sequence,elapsed:1,snapshot:'{}',events:[],physicsPose:null,
    ...(sequence===3?boundary:{})},false);
   for(const sequence of [1,2,3])port.onmessage({data:{kind:'publicationAck',session:'s',sequence}});
   assert.deepEqual(sent.map(m=>[m.firstSequence,m.publication.sequence]),[[1,1],[2,2],[3,3],[4,5]]);
   assert.deepEqual(sent[2].publication[Object.keys(boundary)[0]],Object.values(boundary)[0]);
  }finally{stream.close();}
 }
});

test('passive scene batches retain ordered facts and values on both sides of the accounting limit',()=>{
 const sent=[],port={postMessage:m=>sent.push(m),start(){},close(){}};
 const stream=openVisualStream(port,'s',()=>{},{passive:true,diagnostics:true});
 try{
  for(let n=1;n<=601;n++)stream.publish({
   sequence:n,elapsed:n,snapshot:'{}',events:[{id:'event-'+n,simulationTime:n}],physicsPose:null,
   presentationJournalVersion:2,presentationJournal:[{kind:'event',eventId:'event-'+n,at:n}],
   presentationWorkerHeadings:[{id:'worker-1',yaw:n/1000}],
   ...(n%80===0?{settlements:[{at:n}]}:{})
  },true);
  assert.equal(stream.status().retained.eventFacts,1207);
  assert.equal(stream.status().queued,3);
  for(const item of sent){
   const {sequence,presentationWorkerHeadings}=item.publication;
   assert.equal(presentationWorkerHeadings[0].yaw,sequence/1000);
   port.onmessage({data:{kind:'publicationAck',session:'s',sequence}});
  }
  assert.equal(sent.length,4);
  assert.deepEqual(sent.flatMap(m=>m.publication.events.map(e=>e.simulationTime)),Array.from({length:601},(_,i)=>i+1));
  assert.deepEqual(sent.flatMap(m=>m.publication.settlements??[]).map(s=>s.at),[80,160,240,320,400,480,560]);
  assert.equal(stream.status().retained.bytes,0);
 }finally{stream.close();}
});
