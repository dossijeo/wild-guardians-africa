import {test} from 'node:test';
import assert from 'node:assert/strict';
import {actorStream} from './actor-stream.mjs';

function mock(request) {
  const submitted = [], loaded = [];
  let missing = -1;
  const module = {
    HEAPU8: new Uint8Array(4096),
    _wildPlacementBuffer: () => 1,
    _wildActors(size, elapsed) {
      const actors = JSON.parse(new TextDecoder().decode(module.HEAPU8.subarray(1, 1 + size)));
      submitted.push({actors, elapsed});
      missing = actors.find(a => !loaded.includes(a.model))?.model ?? -1;
      return 1;
    },
    _wildMissingActor: () => missing,
    _wildActorName: id => 'model' + id,
    UTF8ToString: name => name,
    _wildReserveActor: size => size === 32 ? 2048 : 0,
    _wildInstallActor(id) {
      assert.deepEqual([...module.HEAPU8.slice(2048, 2080)], Array(32).fill(id));
      loaded.push(id);
      if (id === missing) missing = -1;
      return 1;
    }
  };
  const host = actorStream(module, () => {}, request);
  host.start();
  return {host, loaded, submitted, module};
}
const actor = model => ({id: 'animal-' + model, model});
test('late model response cannot restore an outdated pose or draw over physical ownership', async () => {
  let complete;
  const {host, loaded, submitted} = mock(url => {
    if (url.pathname.endsWith('model1.wga')) return new Promise(resolve => complete = resolve);
    return new Response(new Uint8Array(32).fill(3));
  });
  host.publish({actors: [actor(1)], elapsed: 1});
  host.present();
  for (let i = 2; i <= 4; i++)
    host.publish({actors: [actor(2), actor(3)], elapsed: i, impactOwners: {rows: [{id: 'animal-2'}]}});
  complete(new Response(new Uint8Array(32).fill(1)));
  assert.deepEqual(await host.settle(), {models: 2, bytes: 64});
  assert.deepEqual(loaded, [1, 3]);
  assert.deepEqual(submitted, [{actors: [actor(1)], elapsed: 1}, {actors: [actor(3)], elapsed: 4}]);
  host.close();
});
test('streamed file uses the latest WASM heap after growth', async () => {
  let reader;
  const {host, module, loaded} = mock(
      () => new Response(
          new ReadableStream({
            start(c) {
              reader = c;
            }
          }),
          {headers: {'Content-Length': '32'}}));
  host.publish({actors: [actor(1)], elapsed: 1});
  host.present();
  reader.enqueue(new Uint8Array(16).fill(1));
  await new Promise(resolve => setTimeout(resolve, 0));
  const old = module.HEAPU8;
  module.HEAPU8 = new Uint8Array(8192);
  module.HEAPU8.set(old);
  old.fill(0);
  reader.enqueue(new Uint8Array(16).fill(1));
  reader.close();
  await host.settle();
  assert.deepEqual(loaded, [1]);
  host.close();
});
test('truncated model is never admitted', async () => {
  const {host, loaded} = mock(() => new Response(new Uint8Array(16), {headers: {'Content-Length': '32'}}));
  host.publish({actors: [actor(1)], elapsed: 1});
  await assert.rejects(host.settle(), /Truncated actor/);
  assert.deepEqual(loaded, []);
  host.close();
});
test('retirement cancels a download and ignores a late completion', async () => {
  let complete, signal;
  const {host, loaded} = mock((url, options) => {
    signal = options.signal;
    return new Promise(resolve => complete = resolve);
  });
  host.publish({actors: [actor(1)], elapsed: 1});
  const result = host.settle();
  host.close();
  assert.ok(signal.aborted);
  complete(new Response(new Uint8Array(32).fill(1)));
  assert.equal(await result, false);
  assert.deepEqual(loaded, []);
});
