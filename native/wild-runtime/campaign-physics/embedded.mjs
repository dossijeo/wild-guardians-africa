import './local-codecs.mjs';
import {openLocal, encodeFrame} from './local-rules.mjs';
import {resources} from './web-resources.cjs';

const MAX_COMMAND = 96 * 1024 * 1024;
const MAX_RESOURCE = 128 * 1024 * 1024;
const MAX_JSON = 16 * 1024 * 1024;
const jsonFiles = new Set(['content/destruction.json', 'content/worker-center-templates.json']);
const motionFiles = new Set(resources);
let active = false;

// Host resource reads are synchronous and limited to packaged immutable bytes.
export function createSession(host) {
  if (active) throw Error('Embedded campaign already open');
  if (!host || typeof host.read !== 'function' || typeof host.randomUUID !== 'function' ||
      typeof host.physicsFactory !== 'function')
    throw TypeError('Invalid embedded host');
  active = true;
  let local;
  try {
    const read = (path, limit = MAX_RESOURCE) => {
      const bytes = host.read(path);
      if (!(bytes instanceof Uint8Array) || !bytes.byteLength || bytes.byteLength > limit)
        throw Error('Invalid embedded resource: ' + path);
      return bytes;
    };
    const randomUUID = () => {
      const id = host.randomUUID();
      if (typeof id !== 'string' || !id) throw Error('Invalid embedded session ID');
      return id;
    };
    local = openLocal({
      randomUUID,
      loadSpatial: async () => WebAssembly.compile(read('spatial-savanna.wasm')),
      readText: path => {
        if (!jsonFiles.has(path)) throw Error('Unsupported embedded JSON resource');
        return new TextDecoder('utf-8', {fatal: true}).decode(read(path, MAX_JSON));
      },
      physics: async () => {
        const wasmBinary = read('wild-campaign-physics.wasm');
        const module = await host.physicsFactory({wasmBinary});
        if (!module || typeof module !== 'object') throw Error('Invalid embedded physics module');
        return {
          module,
          frames: true,
          trace: false,
          read: name => {
            if (typeof name !== 'string' || !motionFiles.has(name))
              throw Error('Unsupported embedded motion resource');
            return read('motion-packs/' + name);
          }
        };
      }
    });
  } catch (error) {
    active = false;
    throw error;
  }
  let closed = false, pending = null, closing = null;
  function close() {
    if (closing) return closing;
    closed = true;
    closing = (async () => {
      if (pending) {
        try {
          await pending;
        } catch {
        }
      }
      try {
        await local.close();
      } finally {
        active = false;
      }
    })();
    return closing;
  }
  function submit(text) {
    if (closed) return Promise.reject(Error('Embedded campaign closed'));
    if (pending) return Promise.reject(Error('Embedded command pending'));
    const task = Promise.resolve().then(async () => {
      if (typeof text !== 'string' || !text.length || text.length > MAX_COMMAND ||
          (text.length > MAX_COMMAND / 3 && new TextEncoder().encode(text).byteLength > MAX_COMMAND))
        throw TypeError('Invalid embedded command');
      const command = JSON.parse(text);
      if (!command || typeof command !== 'object' || Array.isArray(command) ||
          typeof command.action !== 'string' || !command.action || command.action === 'close')
        throw TypeError('Invalid embedded command');
      return new Uint8Array(encodeFrame(await local.submit(command)));
    });
    pending = task;
    return task
        .catch(async error => {
          closed = true;
          try {
            await local.close();
          } catch {
          }
          active = false;
          throw error;
        })
        .finally(() => {
          if (pending === task) pending = null;
        });
  }
  return {submit, close};
}
