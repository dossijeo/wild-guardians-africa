import createCampaign from './wild-native-worker.mjs';

// One in-flight command per worker. Only detached copies cross the boundary.
const encoder = new TextEncoder(), decoder = new TextDecoder('utf-8', {fatal:true});
let runtime, busy = false, closed = false;
function submit(m, command, terrain) {
  const bytes = encoder.encode(JSON.stringify(command));
  const dest = m._campaign_input(bytes.length);
  if (!dest) throw Error('Invalid campaign command size');
  m.HEAPU8.set(bytes, dest);
  const result = m._campaign_submit(terrain ? 1 : 0);
  if (!result) throw Error(m.UTF8ToString(m._campaign_error()));
  return unpack(m, result, terrain);
}
function unpack(m, result, terrain) {
  // submit may grow memory. Acquire the table only after it returns.
  const spans = new Uint32Array(m.HEAPU8.buffer, result, 12);
  function copy(index) {
    const ptr = spans[index * 2], length = spans[index * 2 + 1];
    if (ptr + length > m.HEAPU8.length) throw Error('Invalid response range');
    return m.HEAPU8.buffer.slice(ptr, ptr + length);
  }
  const frame = copy(0);
  if (!terrain && !spans[3]) return {frame};
  const ground = JSON.parse(decoder.decode(copy(1)));
  ground.tiles = new Float32Array(copy(2));
  ground.masks = new Uint8Array(copy(3));
  ground.waterData = new Float32Array(copy(4));
  ground.props = new Float32Array(copy(5));
  if (frame.byteLength) m._campaign_release_ground();
  return {frame, ground};
}

self.onmessage = async ({data}) => {
  if (closed) return;
  if (data?.wallId) {
    let edge = -1;
    if (runtime && !busy) {
      const bytes = encoder.encode(JSON.stringify(data.probe));
      const ptr = bytes.length <= 8192 && runtime._campaign_input(bytes.length);
      if (ptr) {
        runtime.HEAPU8.set(bytes, ptr);
        edge = runtime._campaign_wall_preview();
      }
    }
    self.postMessage({wallId: data.wallId, edge});
    return;
  }
  if (data?.cameraId) {
    const {cameraId, cx, cz} = data;
    try {
      if (!runtime || busy || !Number.isSafeInteger(cx) || !Number.isSafeInteger(cz))
        throw Error('Camera unavailable');
      let result;
      for (let row = 0; row < 5; ++row) {
        if (row) await new Promise(resolve => setTimeout(resolve, 0));
        if (closed) return;
        result = runtime._campaign_camera(cx, cz, row);
        if (!result) throw Error(runtime.UTF8ToString(runtime._campaign_error()));
      }
      const {ground} = unpack(runtime, result, true);
      self.postMessage({cameraId, ground},
          [ground.tiles.buffer, ground.masks.buffer, ground.waterData.buffer, ground.props.buffer]);
    } catch (e) {
      self.postMessage({cameraId, error:String(e.message)});
    } finally {
      runtime?._campaign_release_camera?.();
    }
    return;
  }
  if (busy) {
    self.postMessage({id:data?.id, error:'Campaign command pending'});
    return;
  }
  busy = true;
  try {
    if (!Number.isSafeInteger(data?.id) || data.id < 1 || typeof data.command?.action !== 'string')
      throw Error('Invalid campaign request');
    const {id, command} = data;
    if (command.action === 'close') {
      closed = true;
      runtime?._campaign_close();
      self.postMessage({id, closed:true});
      self.close();
      return;
    }
    runtime ??= await createCampaign();
    if (command.action === 'start' && command.generateVillage) {
      // Supply the same authored settlement as the native profile. Wild Engine
      // owns the layout, terrain tests, accessibility and spawn checks.
      const {biomes, cultures} = await import('../site-ids.mjs');
      const site = JSON.parse(command.snapshot);
      const b = biomes.indexOf(site.biome), c = cultures.indexOf(site.culture);
      if (b < 0 || c < 0) throw Error('Unknown campaign site');
      const response = await fetch(new URL(`../site-1-${b}-${c}.json`, import.meta.url));
      if (!response.ok) throw Error('Missing settlement');
      command.reference = await response.text();
    }
    const {frame, ground} = submit(runtime, command, data.initialTerrain === true);
    const transfer = [frame];
    if (ground) transfer.push(ground.tiles.buffer, ground.masks.buffer, ground.waterData.buffer, ground.props.buffer);
    self.postMessage({id, frame, ground}, transfer);
  } catch (error) {
    closed = true;
    self.postMessage({id:data?.id, error:String(error?.message ?? error).slice(0,512)});
    self.close();
  } finally {
    busy = false;
  }
};
