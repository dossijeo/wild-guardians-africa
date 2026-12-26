import {openCampaign} from '../live-engine.mjs';
import {bindLocalPhysics} from './platform-local.mjs';
export {encodeFrame} from './frames.mjs';

let occupied = false;
const names = new Map([
  ['/content/destruction.json', 'content/destruction.json'],
  ['/content/worker-center-templates.json', 'content/worker-center-templates.json']
]);
// One authority, one command in flight. All host access stays inside this realm.
export function openLocal(host) {
  if (occupied) throw Error('Local campaign already open');
  if (!host || typeof host.randomUUID !== 'function' || typeof host.loadSpatial !== 'function' ||
      typeof host.readText !== 'function' || typeof host.physics !== 'function')
    throw TypeError('Invalid local campaign host');
  occupied = true;
  const priorFetch = Object.getOwnPropertyDescriptor(globalThis, 'fetch');
  const priorCrypto = Object.getOwnPropertyDescriptor(globalThis, 'crypto');
  let releasePhysics = null, session = null, closed = false, pending = null, closing = null, disposal = null;
  let fetchAdapter = null, cryptoAdapter = null;
  function restore(name, prior, expected) {
    if (globalThis[name] !== expected) return;
    if (prior)
      Object.defineProperty(globalThis, name, prior);
    else
      delete globalThis[name];
  }
  function cleanup() {
    releasePhysics?.();
    releasePhysics = null;
    restore('fetch', priorFetch, fetchAdapter);
    restore('crypto', priorCrypto, cryptoAdapter);
    occupied = false;
  }
  try {
    releasePhysics = bindLocalPhysics(() => host.physics());
    fetchAdapter = async input => {
      if (typeof input !== 'string' || !names.has(input)) throw Error('Unsupported local resource');
      const text = host.readText(names.get(input));
      if (typeof text !== 'string') throw Error('Invalid local resource');
      return {ok: true, json: async () => JSON.parse(text)};
    };
    Object.defineProperty(globalThis, 'fetch', {value: fetchAdapter, writable: true, configurable: true});
    const old = globalThis.crypto;
    cryptoAdapter = {randomUUID: () => host.randomUUID()};
    if (old?.subtle) cryptoAdapter.subtle = old.subtle;
    if (typeof old?.getRandomValues === 'function')
      cryptoAdapter.getRandomValues = old.getRandomValues.bind(old);
    Object.defineProperty(globalThis, 'crypto', {value: cryptoAdapter, writable: true, configurable: true});
    session = openCampaign({randomUUID: () => host.randomUUID(), loadSpatial: () => host.loadSpatial()});
    if (!session || typeof session.submit !== 'function' || typeof session.close !== 'function')
      throw Error('Invalid local campaign session');
  } catch (error) {
    cleanup();
    throw error;
  }
  function dispose() {
    if (!disposal) disposal = Promise.resolve().then(() => session.close()).finally(cleanup);
    return disposal;
  }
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
      await dispose();
    })();
    return closing;
  }
  function submit(command) {
    if (closed) return Promise.reject(Error('Local campaign closed'));
    if (pending) return Promise.reject(Error('Campaign command pending'));
    const task = Promise.resolve().then(() => {
      if (!command || typeof command.action !== 'string') throw TypeError('Invalid campaign request');
      const input = command.action === 'start' ?
          {...command, nativeAnimals: 1, traceImpact: 1, impactMetadataOnly: 1} :
          command;
      return session.submit(input);
    });
    pending = task;
    return task
        .catch(async error => {
          closed = true;
          try {
            await dispose();
          } catch {
          };
          if (!closing) closing = Promise.resolve();
          throw error;
        })
        .finally(() => {
          if (pending === task) pending = null;
        });
  }
  return {submit, close};
}
