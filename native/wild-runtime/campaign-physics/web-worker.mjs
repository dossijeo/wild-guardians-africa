import {openCampaign} from '../live-engine.mjs';
import {encodeFrame} from './frames.mjs';

// One dedicated worker per campaign. Commands are accepted serially, never
// driven by animation frames or by the presence of a GPU device.
const resources = new Set(['/content/destruction.json', '/content/worker-center-templates.json']);
const request = self.fetch.bind(self);
self.fetch = (input, options) =>
    request(resources.has(input) ? new URL('.' + input, self.location.href) : input, options);
const session = openCampaign({
  randomUUID: () => crypto.randomUUID(),
  async loadSpatial() {
    const response = await request(new URL('./spatial-savanna.wasm', self.location.href));
    if (!response.ok) throw Error('Spatial module unavailable (' + response.status + ')');
    return WebAssembly.compile(await response.arrayBuffer());
  },
});
let running = false, closed = false;
self.onmessage = async ({data}) => {
  if (closed) return;
  if (running) {
    self.postMessage({id: data?.id, error: 'Campaign command pending'});
    return;
  }
  running = true;
  try {
    if (!Number.isSafeInteger(data?.id) || data.id < 1 || typeof data.command?.action !== 'string')
      throw Error('Invalid campaign request');
    const {id, command} = data;
    if (command.action === 'close') {
      closed = true;
      await session.close();
      self.postMessage({id, closed: true});
      self.close();
      return;
    }
    const input = command.action === 'start' ?
        {...command, nativeAnimals: 1, traceImpact: 1, impactMetadataOnly: 1} :
        command;
    const frame = encodeFrame(await session.submit(input));
    self.postMessage({id, frame}, [frame]);
  } catch (error) {
    self.postMessage({id: data?.id, error: String(error?.message ?? error).slice(0, 512)});
    if (!closed) await session.close();
    closed = true;
    self.close();
  } finally {
    running = false;
  }
};
