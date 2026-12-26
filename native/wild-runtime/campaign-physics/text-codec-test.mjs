import assert from 'node:assert/strict';
import {LocalTextEncoder as E, LocalTextDecoder as D} from './text-codec.mjs';
const text = ['', 'ASCII', 'Español: año, pingüino', 'العربية हिन्दी 中文 🐘', '\ud800x\udc00', '\ufeffstart'];
for (const s of text) {
  assert.deepEqual(new E().encode(s), new TextEncoder().encode(s));
  for (let n = 0; n < 16; n++) {
    const a = new Uint8Array(n), b = new Uint8Array(n);
    assert.deepEqual(new E().encodeInto(s, a), new TextEncoder().encodeInto(s, b));
    assert.deepEqual(a, b);
  }
}
const sequences = [
  [0xef, 0xbb, 0xbf, 65], [0xf0, 0x9f, 0x90, 0x98], [0xe0, 0x80, 65], [0xed, 0xa0, 0x80],
  [0xf4, 0x90, 0x80, 0x80], [0xe2, 0x82], [0x80, 0xc0, 0xaf], [0x61]
];
for (const bytes of sequences)
  for (const ignoreBOM of [false, true]) {
    const data = Uint8Array.from(bytes);
    assert.equal(
        new D('utf-8', {ignoreBOM}).decode(data), new TextDecoder('utf-8', {ignoreBOM}).decode(data));
    let a, b;
    try {
      a = new D('utf8', {fatal: true, ignoreBOM}).decode(data)
    } catch {
      a = 'THROWS'
    }
    try {
      b = new TextDecoder('utf8', {fatal: true, ignoreBOM}).decode(data)
    } catch {
      b = 'THROWS'
    }
    assert.equal(a, b);
  }
let seed = 1234567;
for (let i = 0; i < 20000; i++) {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  const len = 1 + (seed % 7), data = new Uint8Array(len);
  for (let j = 0; j < len; j++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    data[j] = seed >>> 24;
  }
  assert.equal(new D().decode(data), new TextDecoder().decode(data));
}
assert.throws(() => new D('latin1'));
assert.throws(() => new D().decode(new Uint8Array(), {stream: true}));
console.log('UTF8 parity PASS');
