import {test} from 'node:test';
import assert from 'node:assert/strict';
import {placementStream} from './placement-stream.mjs';

const view = (...pages) => ({structures: pages.map(page => ({page})), plants: []});
function harness(request) {
  const resident = new Set(), staged = [], draws = [];
  let rows, refreshes = 0;
  const module = {
    HEAPU8: new Uint8Array(2048),
    _wildPlacementBuffer: () => 1,
    _wildPlace(n) {
      const state = JSON.parse(new TextDecoder().decode(module.HEAPU8.subarray(1, n + 1)));
      staged.push(state);
      rows = state.structures.map(s => s.page);
      return rows.length;
    },
    _wildPage: () => rows.find(id => !resident.has(id)) ?? -1,
    _wildWallPage: () => resident.has(2) ? -1 : 2,
    _wildReserve: () => 1024,
    _wildLoadPage(id) {
      resident.add(id);
      return true;
    },
    _wildCommitPlacement() {
      assert.equal(module._wildPage(), -1);
      draws.push(rows);
      return true;
    }
  };
  return {
    stream: placementStream(module, () => ++refreshes, request),
    resident,
    staged,
    draws,
    refreshed: () => refreshes
  };
}
const page = () => new Response(new Uint8Array(32));

test('postgame buildings refresh independently of crops and centers', async () => {
  const h = harness(page);
  await h.stream.load({villages: []}, view(1));
  const expanded = {...view(1), villageLayout: [{key: 'house', x: 25, z: 70}]};
  h.stream.publish(expanded);
  await h.stream.settle();
  assert.deepEqual(h.staged[1].villageLayout, expanded.villageLayout);
  h.stream.publish(structuredClone(expanded));
  await h.stream.settle();
  assert.equal(h.staged.length, 2);
  h.stream.publish({...view(1), villageLayout: [...expanded.villageLayout, {key: 'hut', x: 18, z: 60}]});
  await h.stream.settle();
  assert.equal(h.staged[2].villageLayout.length, 2);
  h.stream.close();
});

test('coalesce views while loading and commit only complete placements', async () => {
  let finish;
  const h = harness(
      url => url.pathname.endsWith('/placed2.wgl') ? new Promise(resolve => finish = resolve) : page());
  await h.stream.load({villages: []}, view(1));
  h.stream.publish(view(1));
  h.stream.present();
  assert.equal(h.staged.length, 1);
  h.stream.publish(view(1, 2));
  h.stream.present();
  h.stream.publish(view(3));
  h.stream.present();
  h.stream.publish(view(2, 4));
  assert.deepEqual(h.draws, [[1]]);
  finish(page());
  assert.deepEqual(await h.stream.settle(), {count: 2, pages: 3, bytes: 96});
  assert.deepEqual(h.draws, [[1], [2, 4]]);
  assert.deepEqual([...h.resident], [1, 2, 4]);
  assert.deepEqual(h.staged.map(s => s.villages), [[], undefined, undefined]);
  h.stream.publish(view());
  h.stream.present();
  assert.deepEqual(h.draws.at(-1), []);
  h.stream.close();
});

test('retiring a surface prevents a late upload and repaint', async () => {
  let finish, signal;
  const h = harness((url, options) => {
    signal = options.signal;
    return new Promise(resolve => finish = resolve);
  });
  const result = h.stream.load({villages: []}, view(1));
  h.stream.close();
  assert.ok(signal.aborted);
  finish(page());
  assert.equal(await result, false);
  assert.equal(h.resident.size, 0);
  assert.equal(h.refreshed(), 0);
  assert.deepEqual(h.draws, []);
});

test('a missing page fails visibly without committing a partial view', async () => {
  const h = harness(() => new Response(null, {status: 404}));
  await h.stream.load({villages: []}, view());
  h.stream.publish(view(1));
  await assert.rejects(h.stream.settle(), /HTTP 404/);
  assert.throws(h.stream.present, /HTTP 404/);
  assert.deepEqual(h.draws, [[]]);
  h.stream.close();
});

test('wall selection uploads once, without showing a wall before purchase', async () => {
  let calls=0;
  const h=harness(()=>{ ++calls; return page(); });
  await h.stream.load({villages:[]},view());
  h.stream.warmWalls();
  h.stream.warmWalls();
  await new Promise(resolve=>setTimeout(resolve,0));
  assert.deepEqual([...h.resident],[2]);
  assert.deepEqual(h.draws,[[]]);
  h.stream.publish(view(2));
  await h.stream.settle();
  assert.equal(calls,1);
  assert.deepEqual(h.draws,[[],[2]]);
  h.stream.close();
});
test('purchase joins pending wall fetch, retrying a failed speculative request', async () => {
  for (const fail of [true,false]) {
    let finish, calls=0;
    const h=harness(()=>++calls===1 ? new Promise(resolve=>finish=resolve) : page());
    await h.stream.load({villages:[]},view());
    h.stream.warmWalls();
    h.stream.publish(view(2));
    h.stream.present();
    assert.deepEqual(h.draws,[[]]);
    finish(fail ? new Response(null,{status:503}) : page());
    assert.equal((await h.stream.settle()).pages,1);
    assert.deepEqual(h.draws,[[],[2]]);
    assert.equal(calls,fail?2:1);
    h.stream.close();
  }
});
test('leaving the map aborts a speculative wall upload', async () => {
  let signal, finish;
  const h=harness((_,opt)=>{ signal=opt.signal; return new Promise(resolve=>finish=resolve); });
  await h.stream.load({villages:[]},view());
  h.stream.warmWalls();
  h.stream.close();
  assert.ok(signal.aborted);
  finish(page());
  await new Promise(resolve=>setTimeout(resolve,0));
  assert.equal(h.resident.size,0);
});
