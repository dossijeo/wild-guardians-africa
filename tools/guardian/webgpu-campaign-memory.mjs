// Optional Draw worker probe. Count the API-visible payload once per live
// object, not driver allocations, physical residency or bytes on the network.
// The function is serialised into the worker and must be self-contained.
export function observeMemory(observe) {
  const live = new WeakMap(), totals = new Map();
  function drop({key, bytes}) {
    const bucket = totals.get(key);
    bucket.live--;
    bucket.bytes -= bytes;
  }
  const lifetime = new FinalizationRegistry(drop);
  function record(resource, key, bytes) {
    if (!totals.has(key)) totals.set(key, {live:0, bytes:0, created:0, peak:0});
    const bucket = totals.get(key);
    bucket.live++;
    bucket.created++;
    bucket.bytes += bytes;
    bucket.peak = Math.max(bucket.peak, bucket.live);
    const item = {key, bytes};
    live.set(resource, item);
    lifetime.register(resource, item, resource);
  }
  observe(GPUDevice.prototype, 'createBuffer', buffer => {
    const size = buffer.size;
    const range = size < 1024 ? '<1K' : size < 65536 ? '<64K' : size < 1048576 ? '<1M' : '>=1M';
    record(buffer, 'buffer '+buffer.usage+' '+range, size);
  });
  observe(GPUDevice.prototype, 'createTexture', t => {
    const f = t.format;
    const block = f.startsWith('bc') || f.startsWith('astc-4x4-') ? 4 : 1;
    const bytes = /^bc[14]/.test(f) ? 8 : block === 4 ? 16 :
      /^(r8|stencil8)/.test(f) ? 1 : /^(rg8|r16|depth16)/.test(f) ? 2 :
      /^rgba32/.test(f) ? 16 : /^(rgba16|rg32|depth32float-stencil8)/.test(f) ? 8 : 4;
    let size = 0;
    for (let i=0; i<t.mipLevelCount; i++) {
      const blocks = n => Math.ceil(Math.max(1, n >> i) / block);
      const layers = t.dimension === '3d' ? Math.max(1, t.depthOrArrayLayers >> i) : t.depthOrArrayLayers;
      size += blocks(t.width)*blocks(t.height)*layers*t.sampleCount*bytes;
    }
    const label = /^(colorBuffer|depthBuffer|ShadowMap|ShadowDepthTexture)$/.test(t.label) ? t.label : '';
    record(t, [f,t.width,t.height,t.depthOrArrayLayers,t.mipLevelCount,t.sampleCount,t.usage,label].join(' ').trim(), size);
  });
  for (const api of [GPUTexture, GPUBuffer]) observe(api.prototype, 'destroy', (_, object) => {
    const item = live.get(object);
    if (!item) return;
    lifetime.unregister(object);
    live.delete(object);
    drop(item);
  });
  self.resourceCensus = () => Object.fromEntries(totals);
}
