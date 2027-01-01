import decoder from './decoder/index.js';

// Keep the decoder's WASM heap off the UI thread. Only transfer the exact view.
self.onmessage = async ({data: {id, packed, length}}) => {
  try {
    let bytes = (await decoder).decompress(new Uint8Array(packed));
    if (bytes.length !== length) throw Error('Incomplete model');
    if (bytes.byteOffset || bytes.buffer.byteLength !== length) bytes = bytes.slice();
    self.postMessage({id, bytes}, [bytes.buffer]);
  } catch {
    self.postMessage({id, failed: true});
  }
};
