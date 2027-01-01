// Single in-flight WGP1 session. Buffers belong to the received frame.
export function campaignChannel({initialTerrain = true, worker, timeoutMs = 30000} = {}) {
  if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) throw new RangeError('Invalid timeout');
  worker ??= new Worker(new URL('./engine/campaign-worker.mjs', import.meta.url), {type: 'module'});
  let camera = null, serial = 0, wall = null;
  let count = 0, pending = null, closed = false;
  const decoder = new TextDecoder('utf-8', {fatal: true});
  function stop(reason) {
    if (closed) return;
    closed = true;
    if (wall) wall.resolve(-1);
    wall = null;
    if (camera) camera.resolve(null);
    camera = null;
    if (pending) {
      const p = pending;
      pending = null;
      clearTimeout(p.timer);
      p.reject(reason);
    }
    worker.onmessage = null;
    worker.onerror = null;
    worker.onmessageerror = null;
    worker.terminate();
  }
  worker.onerror = e => stop(new Error('Worker error: ' + (e?.message || 'unknown')));
  worker.onmessageerror = () => stop(new Error('Worker message could not be decoded'));
  worker.onmessage = ({data}) => {
    if (data?.wallId) {
      if (wall?.wallId === data.wallId) {
        wall.resolve(data.edge);
        wall = null;
      }
      return;
    }
    if (data?.cameraId) {
      if (camera && camera.cameraId === data.cameraId) {
        camera.resolve(data.error ? null : data.ground ?? null);
        camera = null;
      }
      return;
    }
    if (!pending) {
      stop(new Error('Unexpected worker response'));
      return;
    }
    const p = pending;
    try {
      if (!data || data.id !== p.id) throw Error('Invalid response id');
      if (data.error) throw Error(String(data.error));
      let result;
      if (p.close) {
        if (data.closed !== true || data.ground != null) throw Error('Invalid close response');
        result = {closed: true};
      } else {
        if (data.closed) throw Error('Unexpected close');
        if (p.terrain) {
          if (!data.ground?.tiles?.length) throw Error(data.terrainError || 'Missing initial terrain');
        } else if (!p.expansion && data.ground != null)
          throw Error('Unexpected terrain');
        const frame = data.frame;
        if (!(frame instanceof ArrayBuffer) || frame.byteLength < 12) throw Error('Invalid WGP1 frame');
        const view = new DataView(frame), jsonSize = view.getUint32(4, true),
              binarySize = view.getUint32(8, true);
        if (view.getUint32(0, false) !== 0x57475031 || !jsonSize ||
            12 + jsonSize + binarySize !== frame.byteLength)
          throw Error('Invalid WGP1 frame');
        const state = JSON.parse(decoder.decode(new Uint8Array(frame, 12, jsonSize)));
        if (!state || typeof state !== 'object' || Array.isArray(state)) throw Error('Invalid WGP1 state');
        if (state.error) throw Error(String(state.error));
        if (p.expansion && (!!state.expansion?.valid !== !!data.ground?.tiles?.length))
          throw Error('Inconsistent settlement terrain');
        result = {
          state,
          binary: new Uint8Array(frame, 12 + jsonSize, binarySize),
          ground: data.ground ?? undefined
        };
      }
      pending = null;
      clearTimeout(p.timer);
      if (p.close) stop();
      p.resolve(result);
    } catch (e) {
      stop(e instanceof Error ? e : new Error(String(e)));
    }
  };
  return {
    get count() {
      return count;
    },
    previewWall(probe) {
      if (closed || wall || !count) return Promise.resolve(-1);
      const wallId = ++serial;
      return new Promise(resolve => {
        wall = {wallId, resolve};
        try { worker.postMessage({wallId, probe}); }
        catch { wall = null; resolve(-1); }
      });
    },
    camera(cx, cz) {
      if (closed || camera || !count || !Number.isSafeInteger(cx) || !Number.isSafeInteger(cz) ||
          Math.max(Math.abs(cx),Math.abs(cz)) > 999998) return Promise.resolve(null);
      const cameraId = ++serial;
      return new Promise(resolve => {
        camera = {cameraId, resolve};
        try { worker.postMessage({cameraId, cx, cz}); }
        catch { camera = null; resolve(null); }
      });
    },
    send(command) {
      if (closed) return Promise.reject(Error('Campaign channel closed'));
      if (pending) return Promise.reject(Error('Campaign command pending'));
      if (!command || typeof command.action !== 'string' || !command.action)
        return Promise.reject(Error('Invalid campaign command'));
      const close = command.action === 'close', terrain = initialTerrain && count === 0 && !close;
      if (terrain && command.action !== 'start')
        return Promise.reject(Error('Initial terrain requires start'));
      const id = ++count;
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => stop(Error('Campaign command timeout')), timeoutMs);
        pending = {id, close, terrain, expansion:command.action === 'foundVillage', resolve, reject, timer};
        try {
          worker.postMessage({id, command, initialTerrain: terrain});
        } catch (e) {
          stop(e instanceof Error ? e : new Error(String(e)));
        }
      });
    },
    terminate() {
      stop(Error('Campaign channel terminated'));
    }
  };
}
