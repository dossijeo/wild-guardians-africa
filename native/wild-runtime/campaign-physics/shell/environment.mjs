import {sha256} from '@noble/hashes/sha256';
export function installHostServices() {
  globalThis.crypto = {
    subtle: {
      async digest(name, data) {
        if (name !== 'SHA-256') throw Error('Unexpected hash');
        return sha256(data).buffer;
      }
    }
  };
  // No browser event loop. The standalone chunk planner needs cancellable
  // zero-delay callbacks only. Never turn a real deadline into an immediate task.
  globalThis.queueMicrotask ??= fn => Promise.resolve().then(fn);
  if (!globalThis.setTimeout) {
    globalThis.setTimeout = (fn, delay = 0, ...args) => {
      if (delay !== 0 || typeof fn !== 'function') throw Error('Unsupported local timer ' + delay);
      const token = {cancelled: false};
      queueMicrotask(() => {
        if (!token.cancelled) fn(...args)
      });
      return token;
    };
    globalThis.clearTimeout = token => {
      if (token) token.cancelled = true;
    };
  }
  // A bare isolate has no DOM. The authority only needs a one-shot abort signal.
  globalThis.DOMException ??= class DOMException extends Error {
    constructor(message, name = 'Error') {
      super(message);
      this.name = name;
    }
  };
  globalThis.AbortController ??= class AbortController {
    constructor() {
      const listeners = new Set();
      this.signal = {
        aborted: false,
        reason: undefined,
        throwIfAborted() {
          if (this.aborted) throw this.reason;
        },
        addEventListener(type, fn) {
          if (type !== 'abort') throw Error('Unknown signal');
          if (!this.aborted) listeners.add(fn);
        },
        removeEventListener(type, fn) {
          if (type !== 'abort') throw Error('Unsupported event');
          listeners.delete(fn);
        }
      };
      this.abort = (reason = new DOMException('Aborted', 'AbortError')) => {
        if (this.signal.aborted) return;
        this.signal.aborted = true;
        this.signal.reason = reason;
        for (const fn of listeners) fn.call(this.signal, {type: 'abort', target: this.signal});
        listeners.clear();
      };
    }
  };
}
