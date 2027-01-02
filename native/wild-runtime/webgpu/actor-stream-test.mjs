import {test} from 'node:test';
import {webcrypto} from 'node:crypto';
globalThis.crypto ??= webcrypto;
import assert from 'node:assert/strict';
import {actorStream} from './actor-stream.mjs';
function fixture(request = () => {throw Error('unexpected fetch')}) {
  let missing = -1;
  const calls = [];
  const m = {
    HEAPU8: new Uint8Array(8192),
    _wildPlacementBuffer: () => 16,
    _wildActorBytes: n => n ? 4096 : 0,
    _wildActors(n, bytes) {
      const state = JSON.parse(new TextDecoder().decode(m.HEAPU8.subarray(16, 16 + n)));
      calls.push({state, binary: [...m.HEAPU8.slice(4096, 4096 + bytes)]});
      return 1;
    },
    _wildMissingActor: () => missing,
    _wildActorName: id => 'model' + id,
    UTF8ToString: x => x,
    _wildReserveActor: () => 6000,
    _wildInstallActor: () => 1
  };
  const s = actorStream(m, () => {}, request);
  s.start();
  return {m, s, calls, setMissing: x => missing = x};
}
const state = (id, t) => ({
  actors: [['animal-' + id, 'lion', 'walk', 0, 0, 0, 0]],
  elapsed: t,
  impactOwners: {rows: [{id: 'animal-' + id}]}
});
test('opening model hints expire on the next pose and never create actors', () => {
  const {s, calls} = fixture(), first = state(1, 4);
  s.publish(first, undefined, false, ['guardian', 'hyena']);
  s.present();
  assert.deepEqual(calls[0].state.openingModels, ['guardian', 'hyena']);
  assert.deepEqual(calls[0].state.actors, first.actors);
  s.publish({...first, openingModels:['hyena']});
  s.present();
  assert.equal(calls[1].state.openingModels, undefined);
  s.close();
});
test('an intervening release survives coalescing only within its session and blend window', () => {
  for (const [t, session, keep] of [
           [4.05, 'a', true], [4.5, 'a', false], [3, 'a', false], [4.1, 'b', false]]) {
    const {s, calls} = fixture();
    const first = state(1, 4), next = state(1, t);
    first.impactOwners = {session: 'a', rows: [], exits: [{id: 'animal-1', at: 4}]};
    next.impactOwners = {session, rows: [], exits: []};
    s.publish(first, new Uint8Array([9]));
    s.publish(next);
    s.present();
    assert.deepEqual(calls, [...(keep ? [{state: first, binary: [9]}] : []), {state: next, binary: []}]);
    s.close();
  }
});
test('an exit submission growing the heap cannot detach the replacement payload', () => {
  const {s, m, calls} = fixture(), old = state(1, 4), next = state(1, 4.1);
  old.impactOwners.exits = [{id: 'animal-1', at: 4}];
  m.HEAPU8.set([3, 5], 100);
  const borrowed = m.HEAPU8.subarray(100, 102);
  m._wildPlacementBuffer = () => {
    const buffer = m.HEAPU8.buffer;
    m.HEAPU8 = new Uint8Array(structuredClone(buffer, {transfer: [buffer]}));
    return 16;
  };
  s.publish(old, new Uint8Array([9]));
  s.publish(next, borrowed);
  s.present();
  assert.deepEqual(calls.map(x => x.binary), [[9], [3, 5]]);
  s.close();
});
test('campaign HUD projects energy and targets without duplicating effects or carrying the save', () => {
  const {s,calls} = fixture();
  const effects = [['shield',3,4,2,0,20]];
  const defense = {canBless:true, blessings:[['plant-2',4,7,.55,true]]};
  const schedule = {shiftEnds:[240,280],dayClock:[360,720],suggestPlanting:false};
  s.publish({...state(1,1), center:true, energy:100, workers:4, ...schedule, placed:{plants:[{}]},
             defense:{...defense,effects}, save:'not a HUD field'});
  s.present();
  const view = calls[0].state;
  assert.deepEqual(view.hud,{center:true,energy:100,workers:4,...schedule,plants:1,defense});
  assert.deepEqual(view.effects,effects);
  assert.equal(view.save,undefined);
  s.close();
});
test('damage survives the HUD handoff during raids and clears on repair', () => {
  const {s,calls} = fixture();
  const wall={kind:'wall',status:'intact',gate:true,x:76,z:7,hp:12.5,maxHp:60};
  const center={kind:'center',status:'intact',culture:'mapungubwe',x:83,z:0,hp:410,maxHp:600};
  const send=(n,structures)=>{
    s.publish({...state(1,n),center:true,raid:true,energy:0,defense:{repairs:[]},placed:{structures}});
    s.present();
    return calls.at(-1).state.hud.structures;
  };
  assert.deepEqual(send(1,[wall,center,{...wall,hp:0,status:'ruined'},{...center,hp:600}]),[wall,center]);
  assert.equal(send(2,[{...wall,hp:60},{...center,hp:600}]),undefined);
  s.close();
});
test('work and step contacts share the confirmed picture and disappear on expiry', () => {
  const {s,calls} = fixture();
  const fieldFx = [['dust',1,2,.09,.75],['pour',3,4,.81,.2,'worker-1']];
  const village = [['splash',3,4,.1,.55]];
  s.publish({...state(1,1), fieldFx, village});
  s.present();
  assert.deepEqual(calls[0].state.fieldFx,fieldFx);
  assert.deepEqual(calls[0].state.village,village);
  s.publish(state(1,3));
  s.present();
  assert.equal(calls[1].state.fieldFx,undefined);
  assert.equal(calls[1].state.village,undefined);
  s.close();
});
test('a loose crate keeps only render data and disappears on pickup', () => {
  const {s,calls} = fixture();
  const box = {id:'crate-52', profile:'youngFemale', x:2.5, z:6};
  s.publish({...state(1,1), placed:{crates:[{...box, value:14, centerId:'structure-3'}]}});
  s.present();
  assert.deepEqual(calls[0].state.crates,[box]);
  s.publish({...state(1,2), placed:{plants:[]}});
  s.present();
  assert.equal(calls[1].state.crates,undefined);
  s.close();
});
test('only the current confirmed effects accompany the actor view', () => {
  const {s,calls} = fixture();
  const first = state(1,1), next = state(1,2), effects = [['shield',3,4,2,0,20]];
  s.publish({...first, defense: {effects, enabled: [true]}});
  s.present();
  s.publish({...next, defense: {effects: []}});
  s.present();
  assert.deepEqual(calls.map(c=>c.state), [{...first,effects}, {...next,effects:[]}]);
  s.close();
});
test('coalesces paired state and bytes including owned actor', () => {
  const {s, calls} = fixture();
  s.publish(state(1, 1), new Uint8Array([1]));
  s.publish(state(2, 2), new Uint8Array([2, 3]));
  s.present();
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0], {state: state(2, 2), binary: [2, 3]});
  s.close();
});
test('memory growth in both reservations and borrowed same heap', () => {
  const {s, m, calls} = fixture();
  m.HEAPU8.set([7, 8], 100);
  const loan = m.HEAPU8.subarray(100, 102);
  function grow() {
    const old = m.HEAPU8;
    m.HEAPU8 = new Uint8Array(old.length * 2);
    m.HEAPU8.set(old);
    old.fill(0);
  }
  m._wildPlacementBuffer = () => {
    grow();
    return 16
  };
  m._wildActorBytes = () => {
    grow();
    return 4096
  };
  s.publish(state(1, 0), loan);
  s.present();
  assert.deepEqual(calls[0].binary, [7, 8]);
  s.close();
});
test('empty bytes, validation and allocation failure', () => {
  const {s, m, calls} = fixture();
  s.publish(state(1, 0));
  s.present();
  assert.deepEqual(calls[0].binary, []);
  assert.throws(() => s.publish(state(1, 0), new Uint8Array(4 * 1024 * 1024 + 1)), /Invalid/);
  assert.throws(() => s.publish(state(1, 0), {}), /Invalid/);
  m._wildActorBytes = () => 0;
  s.publish(state(1, 0), new Uint8Array([1]));
  assert.throws(() => s.present(), /staging/);
  s.close();
});
test('close aborts pending download and discards latest', async () => {
  let complete, signal;
  const {s, m, calls, setMissing} = fixture((url, opt) => {
    signal = opt.signal;
    return new Promise(resolve => complete = resolve);
  });
  let installed = false;
  m._wildInstallActor = () => installed = true;
  setMissing(1);
  s.publish(state(1, 0), new Uint8Array([1]));
  s.present();
  s.publish(state(2, 1), new Uint8Array([2]));
  s.close();
  assert(signal.aborted);
  complete(new Response(new Uint8Array(32)));
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.equal(calls.length, 1);
  assert.equal(await s.settle(), false);
  assert.equal(installed, false);
});
test('failed wasm publication throws', () => {
  const {s, m} = fixture();
  m._wildActors = () => 0;
  s.publish(state(1, 0), new Uint8Array([1]));
  assert.throws(() => s.present(), /Invalid/);
  s.close();
});
test('model download uses current heap and newest paired publication', async () => {
  let complete;
  const {s, m, calls, setMissing} = fixture(() => new Promise(resolve => complete = resolve));
  setMissing(1);
  m._wildInstallActor = () => {
    setMissing(-1);
    return 1;
  };
  s.publish(state(1, 1), new Uint8Array([1]));
  s.present();
  s.publish(state(2, 2), new Uint8Array([9]));
  const old = m.HEAPU8;
  m.HEAPU8 = new Uint8Array(16384);
  m.HEAPU8.set(old);
  complete(new Response(new Uint8Array(32)));
  await s.settle();
  assert.equal(calls.length, 2);
  assert.deepEqual(calls[1], {state: state(2, 2), binary: [9]});
  s.close();
});

test('withdrawn model is downloaded again on return without a stale installation', async () => {
  const {s, m, setMissing} = fixture(async () => new Response(new Uint8Array(32)));
  setMissing(0);
  let wanted = false;
  m._wildInstallActor = () => { setMissing(-1); return wanted ? 1 : 2; };
  assert.deepEqual(await s.settle(), {models: 0, bytes: 32});
  wanted = true;
  setMissing(0);
  assert.deepEqual(await s.settle(), {models: 1, bytes: 64});
  s.close();
});

test('streamed file uses the latest WASM heap after growth', async () => {
  let reader;
  const {s, m, setMissing} = fixture(
      () => new Response(
          new ReadableStream({
            start(c) {
              reader = c;
            }
          }),
          {headers: {'Content-Length': '32'}}));
  setMissing(1);
  m._wildInstallActor = id => {
    assert.equal(id, 1);
    assert.deepEqual([...m.HEAPU8.subarray(6000, 6032)], Array(32).fill(id));
    setMissing(-1);
    return 1;
  };
  s.publish(state(1, 1), new Uint8Array([3]));
  s.present();
  reader.enqueue(new Uint8Array(16).fill(1));
  await new Promise(resolve => setTimeout(resolve, 0));
  const old = m.HEAPU8;
  m.HEAPU8 = new Uint8Array(16384);
  m.HEAPU8.set(old);
  old.fill(0);
  reader.enqueue(new Uint8Array(16).fill(1));
  reader.close();
  assert.deepEqual(await s.settle(), {models: 1, bytes: 32});
  s.close();
});
test('truncated model is never admitted', async () => {
  const {s, m, setMissing} =
      fixture(() => new Response(new Uint8Array(16), {headers: {'Content-Length': '32'}}));
  setMissing(1);
  m._wildInstallActor = () => {
    throw Error('Installed partial response');
  };
  s.publish(state(1, 1), new Uint8Array([2]));
  await assert.rejects(s.settle(), /Truncated actor/);
  s.close();
});
function motionFixture(handler) {
  const calls = [], names = ['buffalo', 'hyena', 'lion', 'rhino', 'warthog', 'youngMale'];
  let missing = 0, installed = 0;
  const m = {
    HEAPU8: new Uint8Array(16384),
    _wildPlacementBuffer: () => 16,
    _wildActorBytes: () => 4096,
    _wildActors: () => 1,
    _wildMissingActor: () => missing,
    _wildActorName: id => names[id],
    UTF8ToString: x => x,
    _wildReserveMotion: (...sizes) => {
      assert.deepEqual(sizes, [3, 2, 32, 2, 32, 32]);
      return 5000;
    },
    _wildInstallMotion: id => {
      assert.deepEqual([...m.HEAPU8.slice(5000, 5005)], [1, 2, 3, 4, 5]);
      assert.deepEqual([...m.HEAPU8.slice(5036, 5040)], [9, 4, 5, 9]);
      assert.equal(m.HEAPU8[5102], 9);
      installed++;
      return 1
    },
    _wildReserveActor: () => 6000,
    _wildInstallActor: id => {
      missing = id + 1 < names.length ? id + 1 : -1;
      return 1
    }
  };
  const s = actorStream(m, () => {}, (url, opt) => {
    calls.push(url.href);
    return handler(url, opt)
  }, new URL('https://assets.example/other/packs/'));
  s.start();
  return {s, m, calls, getInstalled: () => installed};
}
const answer = url => new Response(new Uint8Array(
    url.pathname.endsWith('.wgm2')     ? [1, 2, 3] :
        url.pathname.endsWith('.wgs1') ? [4, 5] :
                                         Array(32).fill(9)));
test('loads five articulated rigs before models, sharing recovery data, humans excluded', async () => {
  const {s, calls, getInstalled} = motionFixture(answer);
  const result = await s.settle();
  assert.deepEqual(result, {models: 6, bytes: 192, motionBytes: 259});
  for (const suffix of ['json', 'bin'])
    assert.equal(calls.filter(x => x.endsWith('/recovery.' + suffix)).length, 1);
  assert.equal(getInstalled(), 5);
  for (const name of ['buffalo', 'hyena', 'lion', 'rhino', 'warthog']) {
    const i = calls.findIndex(x => x.endsWith('/' + name + '.wgm2'));
    assert(i >= 0 && calls[i].startsWith('https://assets.example/other/packs/'));
    assert(calls[i + 1].endsWith('/' + name + '.wgs1'));
    assert(calls[i + 2].endsWith('/' + name + '.wgc1'));
    assert(calls[i + 3].endsWith('/' + name + '.recovery.wgs1'));
    assert(calls.findIndex(x => x.endsWith('/actors/' + name + '.wga')) > i + 3);
  }
  assert(!calls.some(x => x.endsWith('youngMale.wgm2')));
  s.close();
});
test('motion failure and oversize block model installation', async () => {
  let f =
      motionFixture(url => url.pathname.endsWith('.wgm2') ? new Response(null, {status: 404}) : answer(url));
  await assert.rejects(f.s.settle(), /Motion HTTP/);
  assert.equal(f.getInstalled(), 0);
  assert(!f.calls.some(x => x.endsWith('.wga')));
  f.s.close();
  f = motionFixture(
      () => new Response(new Uint8Array([1]), {headers: {'Content-Length': String(33 * 1024 * 1024)}}));
  await assert.rejects(f.s.settle(), /Motion file size/);
  f.s.close();
});
test('rejects oversized colliders and missing recovery clips before actor installation', async () => {
  for (const [suffix, response, why] of [
    ['.wgc1', new Response(null, {headers: {'Content-Length': String(72 + 32 + 4096 * 36 + 1)}}), /Motion file size/],
    ['recovery.bin', new Response(null, {status: 404}), /Motion HTTP/]
  ]) {
    const f = motionFixture(url => url.pathname.endsWith(suffix) ? response : answer(url));
    await assert.rejects(f.s.settle(), why);
    assert.equal(f.getInstalled(), 0);
    assert(!f.calls.some(x => x.endsWith('.wga')));
    f.s.close();
  }
});
test('closing while fetching motion aborts and never installs', async () => {
  let complete, signal;
  const f = motionFixture((url, opt) => {
    signal = opt.signal;
    return new Promise(resolve => complete = resolve)
  });
  const result = f.s.settle();
  f.s.close();
  assert(signal.aborted);
  complete(answer(new URL('https://x/buffalo.wgm2')));
  assert.equal(await result, false);
  assert.equal(f.getInstalled(), 0);
});
test('guardian loads lazily and late completion never revives expired gesture',async()=>{
 let complete,missing=-1,hasGuardian=false;const seen=[],requests=[];
 const m={HEAPU8:new Uint8Array(8192),_wildPlacementBuffer:()=>16,_wildActorBytes:n=>n?4096:0,
 _wildActors(n,bytes){const state=JSON.parse(new TextDecoder().decode(m.HEAPU8.subarray(16,16+n)));seen.push({state,binary:[...m.HEAPU8.slice(4096,4096+bytes)]});missing=state.gesture&&!hasGuardian?9:-1;return 1},
 _wildMissingActor:()=>missing,_wildActorName:id=>id===9?'guardian':'invalid',UTF8ToString:x=>x,
 _wildReserveActor:()=>6000,_wildReserveFace:()=>7000,_wildInstallActor:id=>{assert.equal(id,9);hasGuardian=true;missing=-1;return 1}};
 const s=actorStream(m,()=>{},url=>{requests.push(url.href);if(url.pathname.endsWith('.wgf'))return Promise.resolve(new Response(new Uint8Array([8,9])));return new Promise(resolve=>complete=resolve)});s.start();
 s.publish({actors:[],elapsed:0});s.present();assert.equal(requests.length,0);
 const gesture={kind:'attack',at:1,origin:{x:1,y:2,z:3}};
 s.publish({actors:[],elapsed:1,gesture},new Uint8Array([5]));s.present();assert.equal(requests.length,1);assert(requests[0].endsWith('/actors/guardian.wga'));
 s.publish({actors:[],elapsed:4},new Uint8Array([7]));complete(new Response(new Uint8Array(32)));await s.settle();
 assert.equal(seen.at(-1).state.elapsed,4);assert(!('gesture' in seen.at(-1).state));assert.deepEqual(seen.at(-1).binary,[7]);assert(hasGuardian);
 s.publish({actors:[],elapsed:5,gesture});s.present();assert.equal(requests.length,2);assert.deepEqual(seen.at(-1).state.gesture,gesture);s.close();
});
test('closing while guardian is loading aborts without admission',async()=>{
 let done,signal,installed=false;const m={HEAPU8:new Uint8Array(8192),_wildPlacementBuffer:()=>16,_wildActorBytes:()=>4096,_wildActors:()=>1,_wildMissingActor:()=>9,_wildActorName:()=> 'guardian',UTF8ToString:x=>x,_wildReserveActor:()=>6000,_wildInstallActor:()=>{installed=true;return 1}};
 const s=actorStream(m,()=>{},(url,opt)=>{signal=opt.signal;return new Promise(resolve=>done=resolve)});s.start();s.publish({actors:[],elapsed:1,gesture:{kind:'shield'}});const pending=s.settle();s.close();assert(signal.aborted);done(new Response(new Uint8Array(32)));assert.equal(await pending,false);assert.equal(installed,false);
});
function faceFixture(faceRequest) {
 let missing=9, installed=0;const m={HEAPU8:new Uint8Array(16384),_wildPlacementBuffer:()=>16,_wildActorBytes:()=>4096,_wildActors:()=>1,_wildMissingActor:()=>missing,_wildActorName:()=> 'guardian',UTF8ToString:x=>x,_wildReserveActor:()=>6000,_wildReserveFace:()=>7000,_wildInstallActor:()=>{installed++;missing=-1;return 1}};
 const s=actorStream(m,()=>{},(url,opt)=>url.pathname.endsWith('.wgf')?faceRequest(url,opt):Promise.resolve(new Response(new Uint8Array(32).fill(3))));s.start();s.publish({actors:[],elapsed:1,gesture:{kind:'attack'}});return {s,m,getInstalled:()=>installed};
}
test('guardian face has real digest, survives heap growth and counts bytes',async()=>{
 let resolveFace;const f=faceFixture(()=>new Promise(resolve=>resolveFace=resolve));const pending=f.s.settle();
 while(!resolveFace)await new Promise(r=>setTimeout(r,0));const old=f.m.HEAPU8;f.m.HEAPU8=new Uint8Array(32768);f.m.HEAPU8.set(old);old.fill(0);
 resolveFace(new Response(new Uint8Array([9,8,7])));const result=await pending;
 const expected=new Uint8Array(await webcrypto.subtle.digest('SHA-256',new Uint8Array(32).fill(3)));
 assert.deepEqual([...f.m.HEAPU8.slice(7000,7032)],[...expected]);assert.deepEqual([...f.m.HEAPU8.slice(7032,7035)],[9,8,7]);assert.equal(result.faceBytes,3);assert.equal(f.getInstalled(),1);f.s.close();
});
test('closing during face download prevents install',async()=>{
 let done,signal;const f=faceFixture((url,opt)=>{signal=opt.signal;return new Promise(resolve=>done=resolve)});const pending=f.s.settle();while(!done)await new Promise(r=>setTimeout(r,0));f.s.close();assert(signal.aborted);done(new Response(new Uint8Array([1])));assert.equal(await pending,false);assert.equal(f.getInstalled(),0);
});
test('face overflow or allocation failure cannot install guardian',async()=>{
 let f=faceFixture(()=>Promise.resolve(new Response(new Uint8Array([1]),{headers:{'Content-Length':String(16*1024*1024+1)}})));await assert.rejects(f.s.settle(),/face size/);assert.equal(f.getInstalled(),0);f.s.close();
 f=faceFixture(()=>Promise.resolve(new Response(new Uint8Array([1]))));f.m._wildReserveFace=()=>0;await assert.rejects(f.s.settle(),/face allocation/);assert.equal(f.getInstalled(),0);f.s.close();
});

test('tutorial projects only the selected reading, never the persistent profile', () => {
  const {s,calls} = fixture();
  const presentation = {id:'basic.introduction',text:'Hola'}, hiringNarration = {id:'basic.hiring',text:'Hire'};
  const tutorial = {presentation,hiringNarration,profileRecords:['private']};
  s.publish({...state(1,0),tutorial});
  s.present();
  s.publish({...state(1,0),tutorial,hiring:true,hiringReserve:5}, undefined, true);
  s.present();
  s.publish(state(1,0));
  s.present();
  assert.deepEqual(calls[0].state.tutorial,{presentation});
  assert.equal(calls[0].state.english,false);
  assert.deepEqual(calls[1].state.tutorial,{hiringNarration});
  assert.equal(calls[1].state.hiringReserve,5);
  assert.equal(calls[2].state.hiringReserve,undefined);
  assert.equal(calls[1].state.english,true);
  assert.equal('tutorial' in calls[2].state,false);
  s.close();
});

test('only the current published mood reaches the worker sampler', () => {
  const {s, calls} = fixture();
  const actors = [['worker-1', 'olderMale', 'walk', 1, 0, 0, .8]];
  const emotions = {'worker-1': [0, 190, 0, 0]};
  s.publish({actors, elapsed: 2, emotions, profileRecords: ['private']});
  s.present();
  s.publish({actors, elapsed: 2.05});
  s.present();
  assert.deepEqual(calls[0].state.emotions, emotions);
  assert.equal(calls[0].state.profileRecords, undefined);
  assert.equal(calls[1].state.emotions, undefined);
  s.close();
});

test('only active village cues from the last publication reach the view', () => {
  const {s, calls} = fixture();
  const village = [['repair', 2, 4, .12, .75]];
  const rests = {'worker-1': [.08, -.04]};
  const exchange = {from:'worker-1', to:'worker-2', at:2, affinity:.9};
  s.publish({actors:[], elapsed:2, village:[['bless', 2, 4, 0, 1.1]]});
  s.publish({actors:[], elapsed:2.1, village, rests, exchange, pauses:['user'], villageBonds:['private']});
  s.present();
  s.publish({actors:[], elapsed:2.2});
  s.present();
  assert.equal(calls.length, 2);
  assert.deepEqual(calls[0].state, {actors:[], elapsed:2.1, village, rests, exchange, paused:true});
  assert.deepEqual(calls[1].state, {actors:[], elapsed:2.2});
  s.close();
});

test('a zero-coin field success survives two publications before paint', () => {
  const {s,calls}=fixture();
  const microReceipt={ticket:'micro:8',result:'success',effect:'G',amount:5,delta:0,targetId:'plant-2'};
  const view=(t,defense)=>({...state(1,t),center:true,energy:65,workers:4,defense});
  s.publish(view(1,{microReceipt}),new Uint8Array([33]));
  s.publish(view(1.05,{}));
  s.publish(view(1.10,{}));
  s.present();
  s.present();
  assert.equal(calls.length,2);
  assert.deepEqual(calls[0].state.hud.defense.microReceipt,microReceipt);
  assert.deepEqual(calls[0].binary,[33]);
  assert.equal(calls[1].state.elapsed,1.10);
  assert.deepEqual(calls[1].state.hud.defense,{});
});

test('forecast skips opening barrier, downloads serially and defers a network failure', async () => {
  let attempts=0, deferred;
  const {s,m,calls,setMissing}=fixture(async()=>{ ++attempts; return new Response(null,{status:503}); });
  m._wildForecastActor=id=>id===5;
  m._wildDeferActor=id=>{ deferred=id; setMissing(-1); };
  setMissing(5);
  s.publish({...state(1,5),actors:[],raidModels:32});
  await s.settle();
  assert.equal(attempts,0);
  assert.equal(calls[0].state.raidModels,32);
  assert.deepEqual(calls[0].state.actors,[]);
  s.present();
  s.present();
  await new Promise(resolve=>setTimeout(resolve,0));
  assert.equal(attempts,1);
  assert.equal(deferred,5);
  s.present();
  s.close();
});

test('a visible farmer preempts a slow forecast without invoking network backoff', async () => {
  const downloads=[], installed=[];
  const {s,m,setMissing}=fixture((url,{signal,priority})=>{
    downloads.push([url.pathname.split('/').pop(),priority]);
    if (priority==='low') return new Promise((_,reject)=>
      signal.addEventListener('abort',()=>reject(signal.reason),{once:true}));
    return new Response(new Uint8Array(32));
  });
  m._wildInstallActor=id=>{installed.push(id);setMissing(-1);return 1;};
  m._wildForecastActor=id=>id===5;
  let deferred=0;
  m._wildDeferActor=()=>++deferred;
  setMissing(5);
  s.present();
  assert.equal((await s.settle()).models,0);
  setMissing(1);
  await s.settle();
  assert.deepEqual(downloads,[['model5.wga','low'],['model1.wga',undefined]]);
  assert.deepEqual(installed,[1]);
  assert.equal(deferred,0);
  s.close();
});
