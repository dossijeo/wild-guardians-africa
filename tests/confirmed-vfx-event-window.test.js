import test from 'node:test';
import assert from 'node:assert/strict';
import {createConfirmedVfxEventWindow} from '../src/rendering/confirmed-vfx-event-window.js';

test('VFX checkpoint restores retained hits absent from the current game event ring',()=>{const first=createConfirmedVfxEventWindow({lifetime:4}),second=createConfirmedVfxEventWindow({lifetime:4}),event={id:'event-2',type:'AnimalLogicalHit',presentation:{elapsed:2}};first.sync(3,[event]);const checkpoint=first.exportCheckpoint(3);assert.equal(second.restoreCheckpoint(checkpoint,3),true);assert.deepEqual(second.sync(3,[],[]),[event]);assert.throws(()=>second.restoreCheckpoint({...checkpoint,elapsed:2},3),/checkpoint/);assert.deepEqual(second.sync(3,[],[]),[event]);first.clear();second.clear();});
import {shieldVfxPlans} from '../src/rendering/shield-vfx.js';
import {workVfxPlans} from '../src/rendering/work-vfx.js';

const hit=(n,at=10)=>({id:`event-${n}`,type:'AnimalLogicalHit',attackId:`attack-${n}`,presentation:{elapsed:at,animal:{x:1,z:2},target:{x:0,z:0}}});
test('a late viewer reconstructs a shield contact once at its current age after the game ring rotates',()=>{
 const host=createConfirmedVfxEventWindow(),viewer=createConfirmedVfxEventWindow();
 const event=hit(1,100);
 event.presentation.shield={id:'spell-1',x:0,z:0,radius:1.95};
 host.retain(100,[event]);
 const ring=Array.from({length:200},(_,i)=>({id:'event-'+(2+i),type:'OtherFact'}));
 host.retain(100.1,ring);
 const seed=structuredClone(host.sync(100.1));
 assert.equal(seed.length,1);
 assert.equal(ring.length,200);
 const render=elapsed=>shieldVfxPlans({elapsed,spells:[],events:viewer.sync(elapsed,[],ring)});
 viewer.sync(100.1,seed,ring);
 assert.equal(render(100.1).length,1);
 assert(Math.abs(render(100.1)[0].time-.1)<1e-8);
 viewer.sync(100.2,[event],ring);
 assert.equal(render(100.2).length,1);
 assert.equal(render(101).length,0);
 assert.deepEqual(host.sync(120),[]);
});

test('retains an ordered complete batch beyond the 200-event ring and deduplicates',()=>{
 const window=createConfirmedVfxEventWindow({lifetime:4}),events=Array.from({length:201},(_,i)=>hit(i+1));
 const ring=events.slice(1);window.sync(10,[],ring);const result=window.sync(10,events,ring);
 assert.equal(result.length,201);assert.equal(result[0].id,'event-1');assert.equal(result.at(-1).id,'event-201');
 events[0].presentation.animal.x=999;assert.equal(window.sync(10,events,[])[0].presentation.animal.x,1);
});
test('the window follows simulation time across pauses and expires without reviving old ring events',()=>{
 const window=createConfirmedVfxEventWindow({lifetime:4}),event=hit(1);
 assert.equal(window.sync(10,[event],[]).length,1);for(let i=0;i<20;i++)assert.equal(window.sync(10,[],[]).length,1);
 assert.equal(window.sync(13.99,[],[]).length,1);assert.equal(window.sync(14,[],[event]).length,0);
 assert.equal(window.sync(14,[{id:'event-2',type:'AnimalLogicalHit'}],[]).length,0);
});
test('legacy unnumbered events remain scoped to the existing state ring',()=>{
 const window=createConfirmedVfxEventWindow({lifetime:4}),old={type:'AnimalLogicalHit',presentation:{elapsed:1}};
 assert.deepEqual(window.sync(1,[],[old]),[old]);assert.deepEqual(window.sync(1,[],[]),[]);
});
test('confirmed repair events retain simulation-time dust after the state ring trims them',()=>{
 const window=createConfirmedVfxEventWindow({lifetime:4});
 const repair={id:'event-2',type:'RepairApplied',presentation:{elapsed:10,x:2,z:3,yaw:.5}};
 const events=window.sync(10.2,[hit(1,10),repair],[]),state={elapsed:10.2,workers:[],tasks:[],plants:[],structures:[],events};
 assert.deepEqual(events.map(e=>e.id),['event-1','event-2']);
 let plans=workVfxPlans(state);assert.equal(plans.length,1);assert.equal(plans[0].key,'repair/event-2');assert.ok(Math.abs(plans[0].time-.2)<1e-8);
 state.elapsed=10.4;state.events=window.sync(10.4,[],[]);plans=workVfxPlans(state);assert.equal(plans.length,1);assert.ok(Math.abs(plans[0].time-.4)<1e-8);
 assert.equal(window.sync(14,[],[repair]).length,0);
});
