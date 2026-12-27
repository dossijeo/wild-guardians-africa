const SOURCE_RATE = 48000;
const MAX_BYTES = 4 * 1024 * 1024;

function abort(signal) {
  if (signal?.aborted) throw new DOMException('Music window cancelled', 'AbortError');
}

// Byte end in the index is exclusive; HTTP Range uses an inclusive end.
export async function decodeWindow(context, url, entry, signal, load = fetch) {
  abort(signal);
  const {startByte, endByte, bytes, decodedSamples, firstSample} = entry ?? {};
  if (!(url instanceof URL) || ![startByte, endByte, bytes, decodedSamples, firstSample].every(Number.isSafeInteger) ||
      startByte < 0 || endByte <= startByte || endByte > bytes || decodedSamples <= 0 || firstSample < 0 ||
      endByte - startByte > MAX_BYTES || !Number.isFinite(context?.sampleRate) || context.sampleRate <= 0 ||
      firstSample * context.sampleRate % SOURCE_RATE !== 0 || entry.recipe)
    throw new TypeError('Invalid music window');
  const count = endByte - startByte;
  const response = await load(url, {headers: {Range: `bytes=${startByte}-${endByte - 1}`}, signal});
  abort(signal);
  if (response.status !== 206 || response.headers.get('Content-Range') !== `bytes ${startByte}-${endByte - 1}/${bytes}` ||
      (response.headers.has('Content-Length') && response.headers.get('Content-Length') !== String(count)) || !response.body) {
    if (response.body) void response.body.cancel().catch(() => {});
    throw new Error('Invalid music range response');
  }
  const reader = response.body.getReader(), chunks = [];
  let total = 0;
  const cancel = () => { void reader.cancel().catch(() => {}); };
  signal?.addEventListener('abort', cancel, {once: true});
  try {
    for (;;) {
      abort(signal);
      const {done, value} = await reader.read();
      abort(signal);
      if (done) break;
      total += value.byteLength;
      if (total > count) throw new Error('Music range exceeds expected length');
      chunks.push(value);
    }
    if (total !== count) throw new Error('Incomplete music range');
  } catch (error) {
    cancel();
    abort(signal);
    throw error;
  } finally {
    signal?.removeEventListener('abort', cancel);
    reader.releaseLock();
  }
  const data = new Uint8Array(count);
  let offset = 0;
  for (const chunk of chunks) { data.set(chunk, offset); offset += chunk.byteLength; }
  abort(signal);
  let buffer;
  try { buffer = await context.decodeAudioData(data.buffer); }
  catch (error) { abort(signal); throw error; }
  abort(signal);
  const samples = decodedSamples * context.sampleRate / SOURCE_RATE;
  const rounding = context.sampleRate === SOURCE_RATE ? 0 : 1;
  if (buffer.sampleRate !== context.sampleRate || buffer.numberOfChannels !== 2 ||
      buffer.length < Math.floor(samples) - rounding || buffer.length > Math.ceil(samples))
    throw new Error('Decoded music window does not match index');
  return buffer;
}
