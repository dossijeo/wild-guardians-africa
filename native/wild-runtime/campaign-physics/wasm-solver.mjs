import {bindCamera} from './camera.mjs';
import {bindPoses, captureExit} from './frames.mjs';
// The rules own the lifetime of opaque handles. Only this provider and its
// camera and pose ports need the Emscripten heap and virtual filesystem.
export function createWasmSolver(m, read) {
  if (read) m.FS.mkdir('/motion');
  const installed = new Set();
  function install(name) {
    if (installed.has(name)) return;
    // Each platform hands over a buffer once. MEMFS can retain the bytes directly.
    m.FS.writeFile('/motion/' + name, read(name), {canOwn: true});
    installed.add(name);
  }

  const encoder = new TextEncoder(), result = new Float64Array(128 * 4);
  function handle(h) {
    if (!Number.isInteger(h) || h <= 0 || h > 0xffffffff) throw Error('Invalid campaign group handle');
  }
  function heap(ptr, length, alignment = 1) {
    const bytes = m.HEAPU8;
    if (!(bytes instanceof Uint8Array) || !Number.isSafeInteger(ptr) || ptr <= 0 || ptr % alignment ||
        !Number.isSafeInteger(length) || length < 0 || ptr > bytes.length || length > bytes.length - ptr)
      throw Error('Campaign solver memory unavailable');
    return bytes;
  }
  let lastHeap, view;
  function memory(bytes) {
    if (lastHeap !== bytes || view.byteLength !== bytes.byteLength) {
      lastHeap = bytes;
      view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    }
    return view;
  }
  function input(h, row) {
    handle(h);
    if (!row || typeof row !== 'object') throw TypeError('Invalid impact record');
    const bytes = encoder.encode(JSON.stringify(row));
    if (!bytes.length || bytes.length > 8192) throw RangeError('Impact record too large');
    const ptr = m._wg_input(h, bytes.length);
    heap(ptr, bytes.length).set(bytes, ptr);
    return bytes.length;
  }
  return {
    create(species) {
      install('recovery.bin');
      install('recovery.json');
      for (const suffix of ['wgm2', 'wgs1', 'wgc1', 'recovery.wgs1']) install(species + '.' + suffix);
      return m._wg_create();
    },
    release: h => m._wg_destroy(h),
    retains: (h, dt) => m._wg_retains(h, dt),
    reset: h => m._wg_reset(h),
    clearBoxes: h => m._wg_clear_boxes(h),
    box: (h, x, y, z, X, Y, Z) => m._wg_box(h, x, y, z, X, Y, Z),
    tile(h, x, z) {
      const ptr = m._wg_tile(h, x, z), bytes = heap(ptr, 49 * 49 * 4, 4);
      return new Float32Array(bytes.buffer, bytes.byteOffset + ptr, 49 * 49);
    },
    bindCamera: () => bindCamera(m),
    bindPoses: entries => bindPoses(m, entries),
    captureExit: (record, now) => captureExit(m, record, now),
    start(h, row, sampleTime, now) {
      if (!Number.isFinite(sampleTime) || sampleTime < 0 || !Number.isFinite(now) || now < sampleTime)
        throw Error('Invalid impact times');
      const n = input(h, row);
      return !!m._wg_start(h, n, sampleTime, now);
    },
    strike(h, row, heading, now) {
      if (!Number.isFinite(heading) || !Number.isFinite(now) || now < 0) throw Error('Invalid impact strike');
      const n = input(h, row);
      return !!m._wg_strike(h, n, heading, now);
    },
    group(records, count, now) {
      if (!Array.isArray(records) || !Number.isInteger(count) || count < 1 || count > 128 ||
          count > records.length || !Number.isFinite(now) || now < 0)
        throw Error('Invalid campaign group');
      for (let i = 0; i < count; ++i) handle(records[i]?.handle);
      let ptr = m._wg_group_input(count), bytes = heap(ptr, count * 4, 4);
      let view = memory(bytes);
      for (let i = 0; i < count; ++i) view.setUint32(ptr + i * 4, records[i].handle, true);
      ptr = m._wg_step_group(count, now, 32);
      bytes = heap(ptr, count * 32, 8);
      view = memory(bytes);
      for (let i = 0; i < count * 4; ++i) result[i] = view.getFloat64(ptr + i * 8, true);
      for (let i = 0; i < count; ++i) {
        const k = i * 4, phase = result[k];
        if (!Number.isInteger(phase) || phase < 1 || phase > 5 || !Number.isFinite(result[k + 1]) ||
            !Number.isFinite(result[k + 2]) || !Number.isFinite(result[k + 3]))
          throw Error('Invalid campaign group result');
      }
      return result;  // borrowed until next group call; caller must use before then
    },
    pairStats() {
      const ptr = m._wg_pair_stats(), bytes = heap(ptr, 40, 8),
            view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
      const values = [];
      for (let i = 0; i < 5; ++i) {
        const v = view.getFloat64(ptr + i * 8, true);
        if (!Number.isFinite(v)) throw Error('Invalid pair statistics');
        values.push(v);
      }
      return values;
    }
  };
}
