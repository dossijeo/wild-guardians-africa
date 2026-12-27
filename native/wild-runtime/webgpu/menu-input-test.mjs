import {test} from 'node:test';
import assert from 'node:assert/strict';
import {menuInput} from './menu-input.mjs';
class Canvas {
  constructor() {
    this.width = 1000;
    this.height = 500;
    this.events = new Map();
    this.capture = new Set();
    this.focused = 0
  }
  getBoundingClientRect() {
    return {
      left: 20, top: 30, width: 500, height: 250
    }
  }
  addEventListener(k, f) {
    this.events.set(k, f)
  }
  removeEventListener(k, f) {
    if (this.events.get(k) === f) this.events.delete(k)
  }
  setPointerCapture(id) {
    this.capture.add(id)
  }
  hasPointerCapture(id) {
    return this.capture.has(id)
  }
  releasePointerCapture(id) {
    this.capture.delete(id)
  }
  focus() {
    this.focused++
  }
  emit(k, e = {}) {
    this.events.get(k)?.(e)
  }
}
function context() {
  let c = new Canvas(), calls = [], a = menuInput(c, (...x) => calls.push(x));
  return {
    c, calls, a
  }
};
const ev = (x = 70, y = 80, extra = {}) =>
    ({clientX: x, clientY: y, pointerId: 1, isPrimary: true, button: 0, pointerType: 'mouse', ...extra});
test('scaled hover click and capture', () => {
  let {c, calls, a} = context();
  c.emit('pointermove', ev());
  c.emit('pointerdown', ev());
  assert(c.capture.has(1));
  c.emit('pointerup', ev());
  assert.deepEqual(calls, [['move', 100, 100], ['down', 100, 100], ['up', 100, 100]]);
  assert(!c.capture.size);
  a.close();
  assert.equal(c.events.size, 0)
});
test('drag outside, second finger, right click, lost capture', () => {
  for (const scenario of ['drag', 'outside', 'second', 'lost', 'cancel']) {
    let {c, calls, a} = context();
    c.emit('pointerdown', ev());
    if (scenario === 'drag') c.emit('pointermove', ev(100, 80));
    if (scenario === 'outside') c.emit('pointerup', ev(600, 80));
    if (scenario === 'second')
      c.emit('pointerdown', ev(70, 80, {pointerId: 2, isPrimary: false, pointerType: 'touch'}));
    if (scenario === 'lost') c.emit('lostpointercapture', ev());
    if (scenario === 'cancel') c.emit('pointercancel', ev());
    c.emit('pointerup', ev());
    assert.equal(calls.at(-1)[0], 'cancel');
    assert(!calls.some(x => x[0] === 'up'));
    a.close()
  }
  let {c, calls} = context();
  c.emit('pointerdown', ev(70, 80, {button: 2}));
  c.emit('pointerup', ev(70, 80, {button: 2}));
  assert.deepEqual(calls, [])
});
test('keyboard mapping respects browser shortcuts and editing', () => {
  let {c, calls, a} = context();
  let prevented = 0;
  function k(key, extra = {}) {
    c.emit('keydown', {
      key,
      target: {tagName: 'CANVAS'},
      preventDefault() {
        prevented++
      },
      ...extra
    })
  }
  k('Tab');
  k('Tab', {shiftKey: true});
  k(' ');
  k('ArrowLeft');
  k('V');
  k('Escape', {ctrlKey: true});
  k('Enter', {target: {tagName: 'INPUT'}});
  k('x');
  assert.deepEqual(calls.map(x => x[0]), ['Tab', 'BackTab', 'Space', 'ArrowLeft', 'v']);
  assert.equal(prevented, 5);
  a.close();
  k('Enter');
  assert.equal(prevented, 5)
});
test('explicit cancel and close do not leak listeners', () => {
  let {c, calls, a} = context();
  c.emit('pointerdown', ev());
  a.close();
  a.close();
  assert.deepEqual(calls.map(x => x[0]), ['down', 'cancel']);
  assert.equal(c.events.size, 0);
  a.cancel();
  assert.equal(calls.length, 2)
});
