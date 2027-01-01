import {test} from 'node:test';
import assert from 'node:assert/strict';
import {campaignChannel} from './campaign-channel.mjs';
class Fake {
  messages = [];
  ended = 0;
  postMessage(m) {
    this.messages.push(m)
  }
  terminate() {
    this.ended++
  }
  reply(data) {
    this.onmessage?.({data})
  }
}
function frame(
    state = {
      ok: true
    },
    bytes = []) {
  const j = new TextEncoder().encode(JSON.stringify(state)),
        b = new ArrayBuffer(12 + j.length + bytes.length), v = new DataView(b);
  v.setUint32(0, 0x57475031, false);
  v.setUint32(4, j.length, true);
  v.setUint32(8, bytes.length, true);
  new Uint8Array(b, 12, j.length).set(j);
  new Uint8Array(b, 12 + j.length).set(bytes);
  return b
}
const ground = {
  tiles: new Float32Array([1]),
  waterData: new Float32Array(0),
  props: new Float32Array(0)
};
test('terrain once, borrowed binary, IDs and close', async () => {
  const w = new Fake(), c = campaignChannel({worker: w});
  let p = c.send({action: 'start'});
  assert.equal(c.count, 1);
  assert.equal(w.messages[0].initialTerrain, true);
  await assert.rejects(c.send({action: 'advance'}), /pending/);
  let f = frame({ok: 1}, [4, 5]);
  w.reply({id: 1, frame: f, ground});
  let r = await p;
  assert.equal(r.state.ok, 1);
  assert.equal(r.binary.buffer, f);
  assert.deepEqual([...r.binary], [4, 5]);
  assert.equal(r.ground, ground);
  p = c.send({action: 'advance'});
  assert.equal(w.messages[1].initialTerrain, false);
  f = frame();
  w.reply({id: 2, frame: f});
  r = await p;
  assert.equal(r.binary.length, 0);
  assert.equal(r.binary.buffer, f);
  p = c.send({action: 'close'});
  w.reply({id: 3, closed: true});
  assert.deepEqual(await p, {closed: true});
  assert.equal(w.ended, 1);
  await assert.rejects(c.send({action: 'start'}), /closed/)
});
test('reopen without terrain', async () => {
  let w = new Fake(), c = campaignChannel({worker: w, initialTerrain: false});
  let p = c.send({action: 'start'});
  assert.equal(w.messages[0].initialTerrain, false);
  w.reply({id: 1, frame: frame()});
  assert.equal((await p).ground, undefined);
  c.terminate()
});
test('invalid frames, error and unexpected terrain fail closed', async () => {
  for (const data
           of [{id: 1, frame: new ArrayBuffer(3), ground}, {id: 1, frame: frame(), terrainError: 'absent'},
               {id: 1, error: 'failure'}, {id: 2, frame: frame(), ground}]) {
    let w = new Fake(), c = campaignChannel({worker: w});
    let p = c.send({action: 'start'});
    w.reply(data);
    await assert.rejects(p);
    assert.equal(w.ended, 1);
    await assert.rejects(c.send({action: 'start'}), /closed/)
  }
  let w = new Fake(), c = campaignChannel({worker: w, initialTerrain: false});
  let p = c.send({action: 'start'});
  w.reply({id: 1, frame: frame(), ground});
  await assert.rejects(p, /terrain/)
});
test('timeouts and terminate discard late replies', async () => {
  for (const timeout of [true, false]) {
    let w = new Fake(), c = campaignChannel({worker: w, timeoutMs: 10}), p = c.send({action: 'start'}),
        late = w.onmessage;
    if (!timeout) c.terminate();
    await assert.rejects(p, timeout ? /timeout/ : /terminated/);
    late({data: {id: 1, ground, frame: frame()}});
    assert.equal(w.ended, 1);
    await assert.rejects(c.send({action: 'start'}), /closed/)
  }
});
test('malformed json and worker errors', async () => {
  let w = new Fake(), c = campaignChannel({worker: w, initialTerrain: false}), p = c.send({action: 'start'});
  let f = frame();
  new Uint8Array(f)[12] = 0xff;
  w.reply({id: 1, frame: f});
  await assert.rejects(p);
  w = new Fake();
  c = campaignChannel({worker: w});
  p = c.send({action: 'start'});
  w.onerror({message: 'crash'});
  await assert.rejects(p, /crash/)
});
test('reject repeated terrain and incorrect frame length', async () => {
  let w = new Fake(), c = campaignChannel({worker: w}), p = c.send({action: 'start'});
  w.reply({id: 1, frame: frame(), ground});
  await p;
  p = c.send({action: 'advance'});
  w.reply({id: 2, frame: frame(), ground});
  await assert.rejects(p, /terrain/);
  w = new Fake();
  c = campaignChannel({worker: w, initialTerrain: false});
  p = c.send({action: 'start'});
  let f = frame();
  new DataView(f).setUint32(8, 1, true);
  w.reply({id: 1, frame: f});
  await assert.rejects(p, /WGP1/)
});

test('only a confirmed village purchase can replace the terrain', async () => {
  for (const [action,valid,withTerrain,accepted] of [
    ['previewVillage',true,true,false], ['foundVillage',false,true,false],
    ['foundVillage',true,false,false], ['foundVillage',true,true,true],
    ['foundVillage',false,false,true]
  ]) {
    const w=new Fake(), c=campaignChannel({worker:w});
    const start=c.send({action:'start'});
    w.reply({id:1, frame:frame(), ground});
    await start;
    const pending=c.send({action});
    w.reply({id:2, frame:frame({expansion:{valid}}), ground:withTerrain?ground:undefined});
    if (accepted) assert.equal((await pending).ground, withTerrain?ground:undefined);
    else await assert.rejects(pending,/terrain/);
    c.terminate();
  }
});
test('camera work is bounded and cannot steal a live frame or change command numbering', async () => {
  const w=new Fake(), c=campaignChannel({worker:w});
  const first=c.send({action:'start'});
  w.reply({id:1, frame:frame(), ground});
  await first;
  for (let i=1;i<=128;++i) {
    const visual=c.camera(i,-i);
    assert.deepEqual(w.messages.at(-1),{cameraId:i,cx:i,cz:-i});
    assert.equal(await c.camera(i+1,0),null);
    const tick=c.send({action:'tick'});
    w.reply({cameraId:i-1 || 1000,ground});
    if (i%2) w.reply({cameraId:i,ground});
    w.reply({id:i+1,frame:frame({day:i})});
    if (!(i%2)) w.reply({cameraId:i,error:'retained'});
    assert.equal((await tick).state.day,i);
    assert.equal(await visual,i%2 ? ground : null);
    assert.equal(c.count,i+1);
  }
  assert.equal(await c.camera(999999,0),null);
  const last=c.camera(0,0);
  c.terminate();
  assert.equal(await last,null);
});
test('wall survey never publishes a frame, steals an advance or accumulates pending checks', async () => {
  const w=new Fake(), c=campaignChannel({worker:w});
  const first=c.send({action:'start'});
  w.reply({id:1, frame:frame(), ground});
  await first;
  const probe={gesture:1, revision:2, material:0, path:[[0,1],[3,5]]};
  const hint=c.previewWall(probe);
  assert.deepEqual(w.messages.at(-1),{wallId:1,probe});
  assert.equal(await c.previewWall(probe),-1);
  const tick=c.send({action:'advance'});
  w.reply({wallId:17,edge:0});
  w.reply({id:2,frame:frame({day:3})});
  w.reply({wallId:1,edge:1});
  assert.equal(await hint,1);
  assert.equal((await tick).state.day,3);
  assert.equal(c.count,2);
  const last=c.previewWall(probe);
  c.terminate();
  assert.equal(await last,-1);
});
