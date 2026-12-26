import {resources as names} from './web-resources.cjs';
// Preload immutable resources once: registration remains synchronous and never blocks on XHR.
export async function platform() {
  const base = self.location.href;
  const moduleUrl = new URL('./wild-campaign-physics.mjs', base);
  const [loaded, ...buffers] = await Promise.all([
    import(moduleUrl.href), ...names.map(async name => {
      const r = await fetch(new URL('./motion-packs/' + name, base));
      if (!r.ok) throw Error(`Missing motion resource ${name}: ${r.status}`);
      return new Uint8Array(await r.arrayBuffer());
    })
  ]);
  const files = new Map(names.map((name, i) => [name, buffers[i]]));
  return {
    module: await loaded.default(),
    read: name => {
      const value = files.get(name);
      if (!value) throw Error(`Missing motion resource ${name}`);
      files.delete(name);
      return value;
    },
    frames: true,
    trace: false
  };
}
