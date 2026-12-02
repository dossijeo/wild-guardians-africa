import test from 'node:test';
import assert from 'node:assert/strict';
import {tick} from '../tools/guardian/migration-support/continue-session.mjs';

function fixture(){
 const current={branch:'codex/guardian-3d-animation',idle:10,head:'old',outcome:'succeeded',active:false,inbox:[],objective:''};
 let state={},id=0;
 const queued=[];
 const run=(overrides={})=>tick({state,inspect:async()=>current,save:s=>{state=s;},stopped:()=>false,
  makeId:()=>`msg_${++id}`,enqueue:async id=>{queued.push(id);},...overrides});
 return {current,queued,run};
}
test('waits during a running turn and admits a single successor once idle',async()=>{
 const f=fixture();f.current.active=true;assert.equal(await f.run(),'waiting');
 f.current.active=false;assert.equal(await f.run(),'queued');assert.equal(await f.run(),'waiting-for-turn');
 f.current.idle++;f.current.head='new';assert.equal(await f.run(),'queued');assert.deepEqual(f.queued,['msg_1','msg_2']);
});
test('initial seed may queue behind a running turn, but cannot queue another',async()=>{
 const f=fixture();f.current.active=true;assert.equal(await f.run({seed:true}),'queued');
 assert.equal(await f.run({seed:true}),'waiting');assert.deepEqual(f.queued,['msg_1']);
});
test('uncertain submission is retried using the same persisted message ID',async()=>{
 const f=fixture();await assert.rejects(f.run({enqueue:async id=>{f.queued.push(id);throw Error('disconnected');}}));
 assert.equal(await f.run(),'queued');assert.deepEqual(f.queued,['msg_1','msg_1']);
});
test('blocked turns do not spin, but a subsequent successful turn unblocks the scheduler',async()=>{
 const f=fixture();await f.run();f.current.idle++;
 assert.equal(await f.run(),'needs-progress');assert.equal(await f.run(),'needs-progress');
 f.current.idle++;assert.equal(await f.run(),'queued');assert.deepEqual(f.queued,['msg_1','msg_2']);
});
test('explicit stop, completion, queued user input and wrong branch never send',async()=>{
 const f=fixture();assert.equal(await f.run({stopped:()=>true}),'stopped');
 f.current.inbox=[{}];assert.equal(await f.run(),'waiting');
 f.current.objective='Estado: **completado**.';assert.equal(await f.run(),'completed');
 f.current.branch='main';assert.equal(await f.run(),'wrong-branch');assert.deepEqual(f.queued,[]);
});

test('explicit seed rearms a no-progress pause without allowing duplicate successors',async()=>{
 const f=fixture();await f.run();f.current.idle++;
 assert.equal(await f.run(),'needs-progress');
 f.current.active=true;
 assert.equal(await f.run({seed:true}),'queued');
 assert.equal(await f.run({seed:true}),'waiting');
 assert.deepEqual(f.queued,['msg_1','msg_2']);
});
