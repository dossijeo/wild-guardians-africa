import test from 'node:test';
import assert from 'node:assert/strict';
import {VillageContacts, restPose} from './village-contacts.mjs';
import {temperament} from './actors/temperament.mjs';
import {Familiarity} from './actors/familiarity.mjs';

test('harvest joy fades, exertion builds and rest releases it on campaign time', () => {
  const v = new VillageContacts(), w = {id:'w',personId:'a',status:'acting'};
  const sample = (elapsed,events=[]) => {
    v.update({workers:[w],elapsed},{resolveTarget:()=>null},events,[]);
    return v.emotions.rows?.w ?? [0,0,0,0];
  };
  for (let i=0;i<=100;i++) sample(i/4);
  sample(25,[{type:'CropPicked',workerId:'w'}]);
  sample(25.25);
  const peak = sample(25.5);
  assert.ok(peak[0] > 240 && peak[1] > 160);
  assert.deepEqual(sample(25.5),peak);
  w.status = 'idle';
  for (let i=103;i<=125;i++) sample(i/4);
  const later = sample(31.25);
  assert.ok(!later[0] && later[1] > 0 && later[1] < peak[1]);
  for (let i=126;i<=170;i++) sample(i/4);
  assert.equal(v.emotions.rows,null);
});

test('injury affects nearby witnesses according to bonds; relief follows confirmed raid end', () => {
  const v = new VillageContacts();
  const workers = ['a','b','c','d'].map((id,i)=>({id,personId:id,status:'idle',x:[0,3,-3,20][i],z:0}));
  v.bonds.add('a','b',1);
  const sample = (elapsed,raid,events=[]) => v.update({elapsed,workers,raid},{},events,[]);
  sample(0,true,[{type:'WorkerHit',targetId:'a'}]);
  sample(.2,true); sample(.4,true);
  const {a,b,c,d} = v.emotions.rows;
  assert.ok(!a && !d && b[2]>c[2] && c[2]>0 && !b[3]);
  sample(.6,false,[{type:'RaidEnded'}]);
  sample(.8,false); sample(1,false);
  assert.ok(v.emotions.rows.b[3]>0);
  workers[1].recovery = {};
  sample(1.1,false);
  assert.equal(v.emotions.rows.b,undefined);
  sample(20,false);
  assert.equal(v.emotions.rows,null);
});

test('nearby colleagues remember each other across shifts; no progress during raids or lost time', () => {
  const v = new VillageContacts();
  const workers = ['a','b','c'].map((personId,i)=>({personId,id:'w'+i,x:i*2,z:0,status:'acting'}));
  workers[2].x = 20;
  for (let i=0;i<=180;i++) v.update({elapsed:i/4,workers},{},[],[]);
  assert.ok(v.bonds.get('b','a') > .99);
  assert.equal(v.bonds.get('b','c'),0);
  const saved = JSON.parse(JSON.stringify(v.bonds.save()));
  v.reset(saved);
  workers[2].x = -2;
  for (const [i,w] of workers.entries()) Object.assign(w,{id:'new'+i,status:'idle',heading:i===1?-Math.PI/2:Math.PI/2,
      idleState:{mode:'rest',remaining:4,elapsed:1}});
  for (let i=0;i<=12;i++) v.update({elapsed:50+i/4,workers,raid:true},{},[],[]);
  assert.deepEqual(v.bonds.save(),saved);
  v.update({elapsed:80,workers},{},[],[]);
  assert.deepEqual(v.bonds.save(),saved);
  for (let i=1;i<=8;i++) v.update({elapsed:80+i/4,workers},{},[],[]);
  assert.deepEqual([v.exchange.from,v.exchange.to].sort(),['new0','new1']);
  assert.ok(v.exchange.affinity>.99);
  v.reset();
  assert.equal(v.bonds.save().length,0);
});

test('bounded presentation memory ignores malformed rows and keeps the latest contacts', () => {
  const f = new Familiarity([null,['a','a',1],['a','b',-1],['a','c',Infinity]]);
  assert.deepEqual(f.save(),[]);
  for (let i=0;i<300;i++) f.add('a','b'+i,.5);
  assert.equal(f.save().length,256);
  assert.equal(f.get('a','b0'),0);
  assert.equal(f.get('b299','a'),.5);
});

test('initiative follows the person across contracts and does not depend on roster order', () => {
  const people = Array.from({length:32},(_,i)=>({personId:`person-${i}`,status:'idle',
    idleState:{mode:'rest',elapsed:1,remaining:4}}));
  people.sort((a,b)=>(temperament(a)&255)-(temperament(b)&255));
  const quiet = {...people[0],id:'worker-1',x:0,z:0,heading:0};
  const bold = {...people.at(-1),id:'worker-2',x:0,z:2,heading:Math.PI};
  const rehired = {...bold,id:'worker-38'};
  assert.deepEqual(restPose(bold,5),restPose(rehired,5));
  for (const workers of [[quiet,bold],[rehired,quiet]]) {
    const v = new VillageContacts();
    for(let i=0;i<=8;i++) v.update({elapsed:i/4,workers},{},[],[]);
    assert.equal(v.exchange.to,quiet.id);
  }
});

test('rest rhythm eases in and out, differs by worker and yields to a task or raid', () => {
  const idleState = {mode:'rest', elapsed:1, remaining:2};
  const w = {id:'worker-6',status:'idle',idleState};
  const v = new VillageContacts();
  const state = {elapsed:32, workers:[w,{...w,id:'worker-8'}]};
  v.update(state,{},[],[]);
  assert.notDeepEqual(v.rests[w.id], v.rests['worker-8']);
  assert.deepEqual(v.rests[w.id],restPose(w,32));
  for (const field of ['elapsed','remaining']) {
    const pose = restPose({...w,idleState:{...idleState,[field]:.01}},32);
    assert.ok(pose.every(angle => Math.abs(angle)<.001));
  }
  w.taskId = 'water';
  v.update(state,{},[],[]);
  assert.equal(v.rests[w.id],undefined);
  v.update({...state,raid:true},{},[],[]);
  assert.equal(v.rests,null);
});

test('resting neighbours can exchange attention; work interrupts without reassignment', () => {
  const v = new VillageContacts();
  const workers = [0,1,2].map(n => ({id:`worker-${n}`, status:'idle', x:n*1.5,z:0,
    heading:n ? -Math.PI/2 : Math.PI/2, idleState:{mode:'rest',remaining:3}}));
  workers[1].idleState.remaining = .7;
  const sample = (elapsed, raid=false) => v.update({elapsed,workers,raid}, {}, [], []);
  for(let i=0;i<=8;i++) sample(i/4);
  assert.deepEqual([v.exchange.from,v.exchange.to].sort(),['worker-0','worker-2']);
  workers[1].idleState.remaining = 3;
  workers[2].taskId='water';
  sample(2.25);
  assert.equal(v.exchange,null);
  workers[2].taskId=null;
  for(let i=10;i<=44;i++) sample(i/4);
  assert.equal(v.exchange,null);
  sample(20);
  assert.equal(v.exchange,null);
  for(let i=81;i<=92;i++) sample(i/4,true);
  assert.equal(v.exchange,null);
});

test('shield contact excludes misses and unchanged hp; recovery requires an observed fall', () => {
  const v = new VillageContacts();
  const worker = {id:'worker-1',x:1,z:2,status:'fleeing',fallRemaining:.2};
  const presentation = {shield:{x:2,z:4,radius:3},animal:{x:6,z:4}};
  v.update({elapsed:1,workers:[worker]}, {}, [
    {type:'AnimalLogicalMiss',presentation},
    {type:'StructureHit',presentation:worker,structureHit:{previousHp:10,hp:10}}
  ], []);
  assert.deepEqual(v.rows(1), []);
  worker.fallRemaining = 0;
  worker.recovery = {elapsed:0};
  v.update({elapsed:1.1,workers:[worker]}, {}, [{type:'AnimalLogicalHit',presentation}], []);
  assert.deepEqual(v.rows(1.1), [['block',5,4,0,.5]]);
  worker.recovery = null;
  v.update({elapsed:1.2,workers:[worker]}, {}, [], []);
  assert.deepEqual(v.rows(1.2).at(-1), ['rise',1,2,0,.45]);
});

test('one welcome per entrance, no arrival on retreat, bounded wall segments and confirmed repairs', () => {
  const v = new VillageContacts();
  const workers = [1,2].map(id => ({id,status:'arriving',villageId:5,x:1,z:2}));
  const points = Array.from({length:100}, (_,x) => ({x,z:4}));
  v.update({workers,elapsed:0}, {}, [{type:'HiringConfirmed',count:2},
    {type:'WallChainBuilt',count:100,presentation:{points}}, {type:'RepairRequested'}], []);
  const rows = v.rows(0);
  assert.equal(rows.filter(r=>r[0]==='hire').length, 1);
  assert.equal(rows.filter(r=>r[0]==='wall').length, 8);
  assert.equal(rows.at(-1)[1], 99);
  assert.ok(!rows.some(r=>r[0]==='repair'));
  workers[0].status = 'idle';
  workers[1].status = 'fleeing';
  v.update({workers,elapsed:.1}, {}, [{type:'RepairApplied',presentation:{x:4,z:6}}], []);
  v.update({workers,elapsed:.2}, {}, [], []);
  assert.equal(v.rows(.2).filter(r=>r[0]==='arrival').length, 1);
  assert.equal(v.rows(.2).filter(r=>r[0]==='repair').length, 1);
});

test('a dropped crate lands once at the confirmed point; old contacts expire or reset on load', () => {
  const v = new VillageContacts();
  const state = {elapsed:10, workers:[]};
  v.update(state, {}, [{type:'CrateDropped', presentation:{x:4,z:5}}], []);
  v.update(state, {}, [], []);
  assert.deepEqual(v.rows(10), [['drop',4,5,0,.55]]);
  v.update({...state, elapsed:12}, {}, [], []);
  assert.deepEqual(v.rows(12), []);
  v.update(state, {}, Array(100).fill({type:'CrateDropped',presentation:{x:4,z:5}}), []);
  assert.equal(v.rows(10).length, 24);
  v.reset();
  assert.deepEqual(v.rows(10), []);
});

test('carry dust requires uninterrupted movement with the same crate', () => {
  const v = new VillageContacts();
  const w = {id:'w',status:'carrying',crateId:'c',z:0};
  function step(elapsed,x,extra={}) {
    v.update({elapsed,workers:[{...w,x,...extra}]}, {}, [], []);
    return v.rows(elapsed).map(row => row[0]);
  }
  assert.deepEqual(step(0,0), []);
  assert.deepEqual(step(.1,1.3,{gateWaiting:true}), []);
  assert.deepEqual(step(.2,1.3), []);
  assert.deepEqual(step(.3,2.6,{crateId:'other'}), []);
  assert.deepEqual(step(.4,4), []);
  assert.deepEqual(step(.5,5.3), ['step']);
  assert.deepEqual(step(.6,5.3), ['step']);
  assert.deepEqual(step(.8,5.3), ['step']);
  assert.deepEqual(step(.9,5.3), []);
});
