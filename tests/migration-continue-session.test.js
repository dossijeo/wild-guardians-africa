import test from 'node:test';
import assert from 'node:assert/strict';
import {inspectRateLimits,tick} from '../tools/guardian/migration-support/continue-session.mjs';

function fixture(){
 const current={branch:'codex/guardian-3d-animation',idle:10,head:'old',outcome:'succeeded',active:false,inbox:[],objective:''};
 let state={},id=0;
 const queued=[];
 const run=(overrides={})=>tick({state,inspect:async()=>current,save:s=>{state=s;},stopped:()=>false,
  makeId:()=>`msg_${++id}`,enqueue:async id=>{queued.push(id);},...overrides});
 return {current,queued,run,journal:()=>JSON.parse(JSON.stringify(state))};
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

const limited={type:'assistant',time:{created:12,completed:20},error:{type:'provider.rate-limit'}};
test('a failed rate-limited turn resumes once after 60 seconds, even across a restart',async()=>{
 const f=fixture();await f.run();
 f.current.outcome='failed';f.current.idle=21;
 Object.assign(f.current,inspectRateLimits([limited],{outcome:'failed',time:{busy:11,idle:21}}));
 assert.equal(await f.run({now:()=>21}),'rate-limit-cooldown');
 const persisted=f.journal();assert.equal(persisted.cooldownUntil,60_020);
 assert.equal(await f.run({state:persisted,now:()=>60_019,seed:true,inspect:()=>assert.fail('cooldown should skip API calls')}),'rate-limit-cooldown');
 f.current.inbox=[{}];assert.equal(await f.run({now:()=>60_020}),'waiting');
 f.current.inbox=[];assert.equal(await f.run({now:()=>60_020}),'queued');
 assert.equal(await f.run({now:()=>60_021}),'waiting-for-turn');
 assert.deepEqual(f.queued,['msg_1','msg_2']);
});

test('a historical rate limit sets a fixed deadline but cannot rearm a later unrelated failure',async()=>{
 const f=fixture();await f.run();f.current.outcome='failed';f.current.idle=81_001;
 Object.assign(f.current,inspectRateLimits([{...limited,retry:{at:80_000}}],{outcome:'failed',time:{busy:81_000,idle:81_001}}));
 assert.equal(f.current.cooldownUntil,80_000);
 assert.equal(await f.run({now:()=>81_001}),'needs-progress');
 assert.deepEqual(f.queued,['msg_1']);
 const laterError={...limited,time:{created:21,completed:22},error:{type:'provider.other'}};
 assert.equal(inspectRateLimits([limited,laterError],{outcome:'failed',time:{busy:11,idle:23}}).rateLimitedTurn,false);
});

test('CLI HTTP 429 persists a cooldown and retries the same pending ID',async()=>{
 const f=fixture();const error=Object.assign(Error('private'),{stderr:'HTTP 429 Too Many Requests\r\n'});
 assert.equal(await f.run({now:()=>100,enqueue:async id=>{f.queued.push(id);throw error;}}),'rate-limit-cooldown');
 const persisted=f.journal();assert.equal(persisted.cooldownUntil,60_100);
 assert.equal(persisted.pending.accepted,false);
 assert.equal(await f.run({state:persisted,now:()=>60_099}),'rate-limit-cooldown');
 assert.equal(await f.run({state:persisted,now:()=>60_100}),'queued');
 assert.deepEqual(f.queued,['msg_1','msg_1']);
 const inspection=fixture();
 assert.equal(await inspection.run({now:()=>100,inspect:async()=>{throw error;}}),'rate-limit-cooldown');
 assert.equal(inspection.journal().cooldownUntil,60_100);
 assert.deepEqual(inspection.queued,[]);
});
