const HEADER = 24, MAX_PAGE = 48 * 1024 * 1024, MAX_BODY = 120 * 1024 * 1024;

// A response is a sequence of complete WGL pages in slot order. Copy incoming
// bytes straight into the current WASM reservation. No whole-response clone.
export async function uploadProps(response, module, biome, props, closed) {
  if (!response.ok || !response.body) throw Error('Objects HTTP ' + response.status);
  if (Number(response.headers.get('Content-Length')) > MAX_BODY) throw Error('Oversized object package');
  const reader = response.body.getReader(), header = new Uint8Array(HEADER);
  let fill = 0, base = 0, remaining = 0, total = 0, complete = false;
  let instances = props.length / 7;
  try {
    for (;;) {
      const {value, done} = await reader.read();
      if (closed()) return false;
      if (done) break;
      total += value.byteLength;
      if (total > MAX_BODY) throw Error('Oversized object package');
      let offset = 0;
      while (offset < value.length) {
        if (complete) throw Error('Extra object data');
        if (!remaining) {
          const n = Math.min(HEADER - fill, value.length - offset);
          header.set(value.subarray(offset, offset + n), fill);
          fill += n;
          offset += n;
          if (fill < HEADER) continue;
          const size = new DataView(header.buffer).getUint32(16, true);
          const prefix = instances ? props.byteLength : 0;
          if (size <= HEADER || size + prefix > MAX_PAGE) throw Error('Invalid object page');
          base = module._wildReserve(size + prefix);
          if (!base) throw Error('Cannot reserve object staging');
          if (prefix) module.HEAPU8.set(new Uint8Array(props.buffer, props.byteOffset, prefix), base);
          module.HEAPU8.set(header, base + prefix);
          base += prefix + HEADER;
          remaining = size - HEADER;
          fill = 0;
        }
        const n = Math.min(remaining, value.length - offset);
        module.HEAPU8.set(value.subarray(offset, offset + n), base);
        base += n;
        offset += n;
        remaining -= n;
        if (!remaining) {
          const status = module._wildProps(biome, instances);
          if (status !== 1 && status !== 2) throw Error('Object initialization failed');
          complete = status === 2;
          instances = 0;
        }
      }
    }
    if (!complete) throw Error('Incomplete object package');
    return true;
  } finally {
    if (!complete) await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}
