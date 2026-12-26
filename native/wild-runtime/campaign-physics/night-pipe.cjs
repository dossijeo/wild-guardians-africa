'use strict';
const {spawn} = require('node:child_process');
const {TextDecoder} = require('node:util');
const MAX_JSON = 96 * 1024 * 1024, MAX_BINARY = 4 * 1024 * 1024, MAX_STDERR = 16 * 1024;
const RESPONSE_TIMEOUT_MS = 90000, CLOSE_TIMEOUT_MS = 10000;

// One response in flight; binary is counted and discarded as it arrives.
class NightPipe {
  constructor(host, env, framed, executable = false) {
    if (typeof host !== 'string' || !host || !env || typeof env !== 'object' || typeof framed !== 'boolean')
      throw new TypeError('Invalid NightPipe arguments');
    this.framed = framed;
    this.stderr = '';
    this._stderr = Buffer.alloc(0);
    this._pending = null;
    this._failure = null;
    this._closing = false;
    this._finished = false;
    this._child = spawn(executable ? host : process.execPath, executable ? [] : [host], {env, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true});
    this._exit = new Promise(resolve => {
      this._child.once('close', (code, signal) => {
        this._finished = true;
        if (this._pending)
          this._fail(new Error('Host closed before response'));
        else if (!this._closing && !this._failure)
          this._fail(new Error('Host exited unexpectedly'));
        resolve({code, signal});
      });
    });
    this._child.once('error', error => this._fail(error));
    this._child.stdin.on('error', error => this._fail(error));
    this._child.stdout.on('error', error => this._fail(error));
    this._child.stderr.on('error', error => this._fail(error));
    this._child.stdout.on('data', data => this._consume(data));
    this._child.stdout.on('end', () => {
      if (this._pending) this._fail(new Error('Host stdout ended before response'));
    });
    this._child.stderr.on('data', data => {
      const tail = data.length > MAX_STDERR ? data.subarray(data.length - MAX_STDERR) : data;
      const keep = Math.max(0, MAX_STDERR - tail.length);
      this._stderr = Buffer.concat([this._stderr.subarray(Math.max(0, this._stderr.length - keep)), tail]);
      this.stderr = this._stderr.toString('utf8');
    });
  }
  _fail(error) {
    if (!this._failure) this._failure = error instanceof Error ? error : new Error(String(error));
    if (this._pending) {
      const pending = this._pending;
      this._pending = null;
      clearTimeout(pending.timer);
      pending.reject(this._failure);
    }
    if (!this._finished) this._child.kill();
  }
  _consume(chunk) {
    if (this._failure) return;
    const p = this._pending;
    if (!p) return this._fail(new Error('Unexpected host stdout'));
    let at = 0, done = false;
    try {
      if (this.framed) {
        while (at < chunk.length && !done) {
          if (p.headerUsed < 12) {
            const n = Math.min(12 - p.headerUsed, chunk.length - at);
            chunk.copy(p.header, p.headerUsed, at, at + n);
            p.headerUsed += n;
            at += n;
            if (p.headerUsed < 12) break;
            if (p.header.toString('ascii', 0, 4) !== 'WGP1') throw Error('Invalid WGP1 magic');
            p.jsonSize = p.header.readUInt32LE(4);
            p.binarySize = p.header.readUInt32LE(8);
            if (!p.jsonSize || p.jsonSize > MAX_JSON || p.binarySize > MAX_BINARY)
              throw Error('Invalid WGP1 lengths');
            p.json = Buffer.allocUnsafe(p.jsonSize);
          }
          if (p.jsonUsed < p.jsonSize) {
            const n = Math.min(p.jsonSize - p.jsonUsed, chunk.length - at);
            chunk.copy(p.json, p.jsonUsed, at, at + n);
            p.jsonUsed += n;
            at += n;
            if (p.jsonUsed < p.jsonSize) break;
            if (p.json.includes(10)) throw Error('WGP1 JSON contains LF');
          }
          const n = Math.min(p.binarySize - p.binaryUsed, chunk.length - at);
          p.binaryUsed += n;
          at += n;
          done = p.binaryUsed === p.binarySize;
        }
      } else {
        const lf = chunk.indexOf(10);
        const n = lf < 0 ? chunk.length : lf;
        if (p.lineSize + n > MAX_JSON) throw Error('Host JSON exceeds limit');
        if (n) {
          p.chunks.push(chunk.subarray(0, n));
          p.lineSize += n;
        }
        if (lf >= 0) {
          if (!p.lineSize) throw Error('Empty host response');
          p.json = Buffer.concat(p.chunks, p.lineSize);
          p.jsonSize = p.lineSize;
          p.binarySize = 0;
          at = lf + 1;
          done = true;
        } else
          at = chunk.length;
      }
      if (!done) return;
      if (at !== chunk.length) throw Error('Unexpected extra host stdout');
      const json = JSON.parse(new TextDecoder('utf-8', {fatal: true}).decode(p.json));
      if (!json || typeof json !== 'object' || Array.isArray(json))
        throw Error('Host response is not an object');
      if (json.error) throw Error('Host error: ' + String(json.error));
      this._pending = null;
      clearTimeout(p.timer);
      p.resolve({
        json,
        bytes: this.framed ? 12 + p.jsonSize + p.binarySize : p.jsonSize + 1,
        binaryBytes: p.binarySize
      });
    } catch (error) {
      this._fail(error);
    }
  }
  async send(cmd) {
    if (this._failure) throw this._failure;
    if (this._closing || this._finished) throw Error('Host is closed');
    if (this._pending) throw Error('Concurrent NightPipe.send');
    const text = JSON.stringify(cmd);
    if (typeof text !== 'string') throw TypeError('Invalid host command');
    return new Promise((resolve, reject) => {
      const p = {
        resolve,
        reject,
        header: Buffer.alloc(12),
        headerUsed: 0,
        jsonSize: 0,
        jsonUsed: 0,
        binarySize: 0,
        binaryUsed: 0,
        chunks: [],
        lineSize: 0
      };
      this._pending = p;
      p.timer = setTimeout(() => this._fail(new Error('Host response timeout')), RESPONSE_TIMEOUT_MS);
      this._child.stdin.write(text + '\n', error => {
        if (error) this._fail(error);
      });
    });
  }
  async close() {
    if (this._closing) throw Error('NightPipe.close already called');
    this._closing = true;
    if (this._pending) this._fail(new Error('Cannot close with a pending response'));
    if (!this._failure && !this._finished) this._child.stdin.end();
    let timer;
    const timeout = new Promise(resolve => {
      timer = setTimeout(() => {
        this._fail(new Error('Host close timeout'));
        this._child.stdin.destroy();
        this._child.stdout.destroy();
        this._child.stderr.destroy();
        this._child.unref();
        resolve(null);
      }, CLOSE_TIMEOUT_MS);
    });
    const result = await Promise.race([this._exit, timeout]);
    clearTimeout(timer);
    if (!result) throw this._failure;
    if (this._failure) throw this._failure;
    if (result.code !== 0 || result.signal)
      throw Error(`Host exited with code ${result.code}, signal ${result.signal}`);
  }
}
module.exports = {NightPipe};
