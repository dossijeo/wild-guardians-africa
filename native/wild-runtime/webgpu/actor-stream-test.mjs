import {test} from 'node:test';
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
