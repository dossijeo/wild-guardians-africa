import test from 'node:test';
import assert from 'node:assert/strict';
import {watchWorkerLiveness} from '../src/simulation/worker-liveness.js';

function fixture({send}={}){
 let now=0,next=1;
 const timers=new Map(),probes=[],failures=[];
 const supervision=watchWorkerLiveness({
  workerName:'Simulation authority',
  now:()=>now,
  schedule(callback,delay){const id=next++;timers.set(id,{callback,at:now+delay});return id;},
  cancel:id=>timers.delete(id),
  sendProbe(id){probes.push(id);send?.(id);},
  onFailure:error=>failures.push(error.message)
 });
 function reach(at){
  now=at;
  for(const [id,timer] of [...timers])if(timer.at<=now){timers.delete(id);timer.callback();}
 }
 return {supervision,reach,timers,probes,failures};
}

test('ordinary activity keeps probes out of the command stream',()=>{
 const f=fixture();
 for(let time=1000;time<=22000;time+=1000){
  f.reach(time);
  f.supervision.observe();
 }
 assert.deepEqual(f.probes,[]);
 assert.equal(f.timers.size,1);
 f.supervision.dispose();
 assert.equal(f.timers.size,0);
});

test('an unanswered probe fails once and cannot be revived by a late response',()=>{
 const f=fixture();
 f.reach(1999);
 assert.deepEqual(f.probes,[]);
 f.reach(2000);
 assert.deepEqual(f.probes,[1]);
 assert.equal(f.supervision.acknowledge(2),false);
 f.reach(21999);
 assert.deepEqual(f.failures,[]);
 f.reach(22000);
 assert.deepEqual(f.failures,['Simulation authority stopped responding']);
 assert.equal(f.supervision.acknowledge(1),false);
 assert.equal(f.timers.size,0);
 f.reach(44000);
 assert.equal(f.failures.length,1);
});

test('activity and the matching reply keep the same authority alive',()=>{
 const f=fixture();
 f.reach(2000);
 f.reach(19500);
 f.supervision.observe();
 f.reach(22000);
 assert.deepEqual(f.probes,[1]);
 assert.deepEqual(f.failures,[]);
 assert.equal(f.supervision.acknowledge(1),true);
 assert.equal(f.supervision.acknowledge(1),false);
 f.reach(24000);
 assert.deepEqual(f.probes,[1,2]);
 f.supervision.dispose();
 f.reach(44000);
 assert.deepEqual(f.failures,[]);
});

test('a late local timer gives a queued response a fresh window after suspension',()=>{
 for(const responds of [true,false]){
  const f=fixture();
  f.reach(2000);
  f.reach(93000);
  assert.deepEqual(f.failures,[]);
  assert.deepEqual(f.probes,[1]);
  if(responds){
   assert.equal(f.supervision.acknowledge(1),true);
   f.supervision.dispose();
  }
  f.reach(113000);
  assert.deepEqual(f.failures,responds?[]:['Simulation authority stopped responding']);
 }
});

test('a synchronous transport failure ends supervision and keeps the original error',()=>{
 const f=fixture({send(){throw Error('authority port failed');}});
 f.reach(2000);
 assert.equal(f.timers.size,0);
 assert.deepEqual(f.failures,['authority port failed']);
});
