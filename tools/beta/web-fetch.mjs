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
    const body = response.body.pipeThrough(new DecompressionStream('deflate'));
    // Use the *decoded* length so the actor and prop readers retain their
    // normal streaming/size checks, including the Guardian face SHA-256.
    return new Response(body, {headers: {'Content-Length': String(length)}});
  };
}
