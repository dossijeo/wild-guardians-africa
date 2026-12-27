import test from 'node:test';
import assert from 'node:assert/strict';
import {uploadProps} from './prop-stream.mjs';

const props = new Float32Array([0,1,2,1,0,1,0]);
function response(parts) {
  return new Response(new ReadableStream({
    start(controller) {
      for (const part of parts) controller.enqueue(part);
      controller.close();
    }
  }));
}
function page(n) {
  const b = new Uint8Array(n).fill(n);
  new DataView(b.buffer).setUint32(16, n, true);
  return b;
}
function target() {
  return {
    calls: 0,
    _wildReserve(n) {
      this.HEAPU8 = new Uint8Array(n+8);
      return 8;
    },
    _wildProps(biome, count) {
      assert.equal(biome, 1);
      assert.equal(count, this.calls ? 0 : 1);
      if (count) assert.deepEqual(new Float32Array(this.HEAPU8.buffer,8,7), props);
      assert.deepEqual(this.HEAPU8.slice(8+28*count),page(37+this.calls));
      return ++this.calls;
    }
  };
}
test('fragmented and coalesced WGL pages use one placement and fresh memory', async () => {
  const data = new Uint8Array([...page(37), ...page(38)]);
  for (let i=0; i<=data.length; ++i) {
    const m = target();
    await uploadProps(response([data.slice(0,i), data.slice(i)]),m,1,props,()=>false);
    assert.equal(m.calls,2);
  }
});
test('refuse truncation, trailing pages, oversized reservations and cancelled session', async () => {
  const big = page(24);
  new DataView(big.buffer).setUint32(16,48*1024*1024,true);
  for (const parts of [[page(37).slice(0,20)],[page(37),page(38).slice(0,-1)],
                       [page(37),page(38),page(39)],[big]])
    await assert.rejects(uploadProps(response(parts),target(),1,props,()=>false),/object/i);
  const m = target();
  assert.equal(await uploadProps(response([page(37)]),m,1,props,()=>true),false);
  assert.equal(m.calls,0);
});
