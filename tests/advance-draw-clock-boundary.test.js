import test from 'node:test';
import assert from 'node:assert/strict';
import {createAdvanceDrawClockBoundary,executeWithDrawClock} from '../src/simulation/advance-draw-clock-boundary.js';

test('one advance releases Draw, follows the admitted peer and never waits on the blocked animal',async()=>{
 const events=[],boundary=createAdvanceDrawClockBoundary();
 let unblock,commit;
 const peer=new Promise(resolve=>{commit=resolve;});
 let admission=new Promise(resolve=>{unblock=resolve;});
 admission.then(()=>{admission=peer;});
 peer.then(()=>{admission=null;});
 const authority={pendingWaveAdmission:()=>admission,execute(command){events.push(command);return command;}};
 const next={kind:'advance',steps:8,sequence:4};
 boundary.begin();
 boundary.clock(()=>events.push('permit'));
 const pending=executeWithDrawClock(authority,next,boundary);
 assert.deepEqual(events,['permit']);
 unblock({status:'blocked'});
 await Promise.resolve();
 assert.deepEqual(events,['permit']);
 commit({status:'committed'});
 assert.equal(await pending,next);
 assert.deepEqual(events,['permit',next]);
});

test('read and pause commands do not wait for a wave and a rejected admission consumes no advance',async()=>{
 const commands=[];
 const authority={pendingWaveAdmission:()=>Promise.reject(Error('terminated')),execute(command){commands.push(command.kind);return command.kind;}};
 for(const kind of ['snapshot','pause'])assert.equal(executeWithDrawClock(authority,{kind}),kind);
 await assert.rejects(executeWithDrawClock(authority,{kind:'advance'}),/terminated/);
 assert.deepEqual(commands,['snapshot','pause']);
});

test('direct permits keep their order behind the result publication',()=>{
 const boundary=createAdvanceDrawClockBoundary(),wire=[];
 boundary.begin();
 for(const clock of [1,2,3])boundary.clock(()=>wire.push(clock));
 assert.deepEqual(wire,[]);
 wire.push('result');boundary.release();
 assert.deepEqual(wire,['result',1,2,3]);
});

test('a failed plain advance discards its permits without affecting a later boundary',()=>{
 const boundary=createAdvanceDrawClockBoundary(),wire=[];
 boundary.begin();boundary.clock(()=>wire.push('discarded'));
 assert.throws(()=>boundary.begin(),/already open/);
 boundary.discard();boundary.release();boundary.begin();
 boundary.clock(()=>wire.push('next'));boundary.release();
 assert.deepEqual(wire,['next']);
});

test('a dependent Draw exchange releases preceding permits and continues live',()=>{
 const boundary=createAdvanceDrawClockBoundary(),wire=[];
 boundary.begin();boundary.clock(()=>wire.push('before fence'));
 boundary.release();wire.push('fence');boundary.clock(()=>wire.push('after fence'));
 boundary.release();
 assert.deepEqual(wire,['before fence','fence','after fence']);
});
