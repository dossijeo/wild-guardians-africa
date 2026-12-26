import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {openCampaignWorker} from '../tools/guardian/campaign-worker.mjs';
import {savedNativeAuthorityOptions} from '../src/simulation/native-authority-checkpoint.js';

test('a recovered Guardian target can resume its center approach after shield expiry',async t=>{
 const file=new URL('./fixtures/sabana714-d5-center-moving-approach.json.gz',import.meta.url);
 const snapshot=gunzipSync(readFileSync(file)).toString();
 const worker=await openCampaignWorker({...savedNativeAuthorityOptions(snapshot),
   nativeWorkerLifecycle:true,authoredCenterTemplates:true});
 t.after(()=>worker.dispose());
 let state=JSON.parse(snapshot);
 const [center]=state.structures,[animal]=state.raid.animals;
 const step={kind:'advance',seconds:.15,steps:1,nightFastForward:false};
 const events=[];
 async function run(cmd){
  const result=await worker.submit(cmd);
  assert.ifError(result.rejection);
  state=JSON.parse(result.liveSnapshot??result.snapshot);
  events.push(...result.events);
  return result.value;
 }
 await run({kind:'snapshot'});
 assert.equal(await run({kind:'castShield',x:center.x,z:center.z+1,id:'protect-center'}),true);
 await run(step);
 await run(step);
 const [target]=state.raid.animals;
 assert.equal(await run({kind:'castAttack',targetId:animal.id,x:target.x,z:target.z,id:'defend-center'}),true);
 let fell=false;
 for(let i=0;i<131;i++){
  await run(step);
  fell ||= !!state.raid.animals[0].magicDown;
 }
 const [waiting]=state.raid.animals;
 assert.ok(fell);
 assert.equal(waiting.id,animal.id);
 assert.equal(waiting.targetId,null);
 assert.ok(!waiting.magicDown&&!waiting.recovery);
 assert.ok(state.spells.some(s=>s.kind==='shield'&&s.remaining>0&&s.remaining<.15));
 await run(step);
 assert.ok(!state.spells.some(s=>s.kind==='shield'));
 const [resumed]=state.raid.animals;
 assert.equal(resumed.id,animal.id);
 assert.equal(resumed.targetId,center.id);
 assert.equal(resumed.hitsRemaining,animal.hitsRemaining);
 assert.equal(state.structures[0].hp,center.hp);
 for(let i=0;i<8;i++)await run(step);
 const [moving]=state.raid.animals;
 assert.ok(Math.hypot(moving.x-resumed.x,moving.z-resumed.z)>.1);
 assert.equal(events.filter(e=>e.type==='GuardianMagicHit').length,1);
});
