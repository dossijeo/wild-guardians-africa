// Generated relative URLs stay within the HTML game's subdirectory on the CDN.
// Do not intercept requests for WASM, video or seekable audio.
export function resourceReader(manifest, base, request = globalThis.fetch) {
  const assets = new Map(Object.entries(manifest).map(([name, data]) => [new URL(name, base).href, data]));
  return async function read(url, options) {
    const asset = assets.get(String(url));
    if (!asset) return request(url, options);
    const [target, length] = asset;
    const response = await request(new URL(target, base), options);
    if (!response.ok || !length) return response;
    if (asset[2] === 'br') {
      const [{default: ready}, packed] = await Promise.all([
        import('./decoder/index.js'), response.arrayBuffer()
      ]);
      const bytes = (await ready).decompress(new Uint8Array(packed));
      if (bytes.length !== length) throw Error('Incomplete model');
      return new Response(bytes, {headers: {'Content-Length': String(length)}});
    }
    if (asset[2] === 'preview') {
      const frame = await createImageBitmap(await response.blob());
      try {
        const context = new OffscreenCanvas(720,540).getContext('2d');
        context.drawImage(frame,0,0);
        return new Response(context.getImageData(0,0,720,540).data);
      } finally { frame.close(); }
    }
    const body = response.body.pipeThrough(new DecompressionStream('deflate'));
    // Use the *decoded* length so the actor and prop readers retain their
    // normal streaming/size checks, including the Guardian face SHA-256.
    return new Response(body, {headers: {'Content-Length': String(length)}});
  };
}
