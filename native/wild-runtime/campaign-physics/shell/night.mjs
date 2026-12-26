// Developer-only V8 shell harness. No server, worker, graphics or Node APIs.
import {sha256} from '@noble/hashes/sha256';
import {runNight} from '../night-scenario.mjs';
import {resources} from '../web-resources.cjs';

function assert(ok, message) {
  if (!ok) throw Error(message || 'Campaign check failed');
}
assert.equal = (a, b, message) => assert(Object.is(a, b), message);
assert.notEqual = (a, b) => assert(!Object.is(a, b));
assert.deepEqual = (a, b, message) => assert(JSON.stringify(a) === JSON.stringify(b), message);
const bytes = name => new Uint8Array(readbuffer(name));
async function run([snapshot, sessionId]) {
  assert(snapshot && sessionId, 'usage: d8 check.js -- <snapshot> <session-uuid>');
  assert(typeof process === 'undefined' && typeof document === 'undefined' && typeof d8 === 'object', 'Expected the standalone V8 shell');
  globalThis.structuredClone = value => d8.serializer.deserialize(d8.serializer.serialize(value));
  globalThis.crypto = {
    subtle: {
      async digest(name, data) {
        assert(name === 'SHA-256', 'Unexpected hash');
        return sha256(data).buffer;
      }
    }
  };
  // d8 has no DOM. The authority only needs a one-shot abort signal.
  globalThis.DOMException ??= class DOMException extends Error {
    constructor(message, name = 'Error') {super(message);this.name = name;}
  };
  globalThis.AbortController ??= class AbortController {
    constructor() {
      const listeners = new Set();
      this.signal = {
        aborted: false, reason: undefined,
        throwIfAborted(){ if(this.aborted)throw this.reason; },
        addEventListener(type, fn) { assert(type==='abort'); if(!this.aborted)listeners.add(fn); },
        removeEventListener(type, fn) { assert(type==='abort'); listeners.delete(fn); }
      };
      this.abort=(reason=new DOMException('Aborted','AbortError'))=>{
        if(this.signal.aborted)return;
        this.signal.aborted=true;
        this.signal.reason=reason;
        for(const fn of listeners)fn.call(this.signal,{type:'abort',target:this.signal});
        listeners.clear();
      };
    }
  };
  load('wild-rules.js');
  load('wild-campaign-physics.js');
  const spatial = new WebAssembly.Module(bytes('spatial-savanna.wasm'));
  const motion = bytes('wild-campaign-physics.wasm');
  let serial = 0;
  const decoder = new TextDecoder('utf-8', {fatal: true});
  function open() {
    const session = WildRules.openLocal({
      // Local session identities only. The caller supplies a unique run id.
      randomUUID: () => sessionId + '-' + ++serial,
      loadSpatial: () => spatial,
      readText: path => read(path),
      physics: async () => ({
        module: await createPhysics({wasmBinary: motion}),
        read(name) {
          assert(resources.includes(name), 'Unknown motion resource');
          return bytes('motion-packs/' + name);
        },
        frames: true,
        trace: false
      })
    });
    return {
      async send(command) {
        const response = await session.submit(command);
        const frame = WildRules.encodeFrame(response);
        const v = new DataView(frame);
        const n = v.getUint32(4, true), binaryBytes = v.getUint32(8, true);
        assert(v.getUint32(0) === 0x57475031 && frame.byteLength === 12 + n + binaryBytes, 'Invalid WGP1');
        return {json: JSON.parse(decoder.decode(new Uint8Array(frame, 12, n))), binaryBytes};
      },
      close: session.close
    };
  }
  await runNight({open, source: read(snapshot), name: snapshot.split(/[\\/]/).pop(), assert});
  print('WILD_LOCAL_OK');
}
run(globalThis.arguments).catch(e => {
  print(e.stack || e);
  quit(1)
});
