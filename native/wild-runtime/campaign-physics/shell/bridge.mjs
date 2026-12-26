import {installHostServices} from './environment.mjs';
installHostServices();

// Campaign state is data, never a V8 wrapper or a transferable capability.
// Preserve shared references, typed array ranges, sparse arrays and cycles.
function cloneState(value, seen = new Map()) {
  if (typeof value === 'symbol' || typeof value === 'function') throw Error('Unsupported state');
  if (value === null || typeof value !== 'object') return value;
  if (seen.has(value)) return seen.get(value);
  let result;
  if (value instanceof ArrayBuffer)
    result = value.slice(0);
  else if (ArrayBuffer.isView(value)) {
    const buffer = cloneState(value.buffer, seen);
    result = value instanceof DataView ? new DataView(buffer, value.byteOffset, value.byteLength) :
                                         new value.constructor(buffer, value.byteOffset, value.length);
  } else if (value instanceof Map) {
    result = new Map();
    seen.set(value, result);
    for (const [k, v] of value) result.set(cloneState(k, seen), cloneState(v, seen));
  } else if (value instanceof Set) {
    result = new Set();
    seen.set(value, result);
    for (const item of value) result.add(cloneState(item, seen));
  } else if (value instanceof Date)
    result = new Date(value.getTime());
  else {
    const proto = Object.getPrototypeOf(value);
    if (Array.isArray(value))
      result = new Array(value.length);
    else if (proto === null || proto === Object.prototype)
      result = {};
    else
      throw Error('Unexpected non-data object in campaign clone');
    seen.set(value, result);
    for (const key of Object.keys(value)) {
      const v = cloneState(value[key], seen);
      if (key === '__proto__')
        Object.defineProperty(result, key, {value: v, enumerable: true, writable: true, configurable: true});
      else
        result[key] = v;
    }
  }
  seen.set(value, result);
  return result;
}
globalThis.structuredClone ??= value => cloneState(value);
const port = globalThis.wildPort;
let serial = 0;
const session = WildRules.createSession({
  read(path) {
    const buffer = port.assets[path];
    if (!(buffer instanceof ArrayBuffer)) throw Error('Missing local asset ' + path);
    return new Uint8Array(buffer);
  },
  physicsFactory: createPhysics,
  randomUUID: () => port.identity + '-' + (++serial)
});
function finish(reply) {
  port.reply = reply;
  port.signal();
}
globalThis.wildDispatch = function() {
  const input = port.input;
  port.input = null;
  const task = input === null ? session.close() : session.submit(input);
  Promise.resolve(task)
      .then(result => {
        if (input === null) return finish(true);
        if (!(result instanceof Uint8Array)) throw Error('Invalid WGP1 result');
        finish(
            result.byteOffset === 0 && result.byteLength === result.buffer.byteLength ?
                result.buffer :
                result.slice().buffer);
      })
      .catch(e => finish(String(e?.stack || e)));
};
