import {readFileSync, readSync, writeSync} from 'node:fs';
import {join} from 'node:path';
import {StringDecoder} from 'node:string_decoder';
import {randomUUID} from 'node:crypto';
import {ANIMAL_ACTIONS} from 'game/src/simulation/animal-actions-data.js';
import {openCampaign} from './live-engine.mjs';

const {submit, close} = openCampaign({
  randomUUID,
  readPreview: species =>
      readFileSync(join(__dirname, 'content', 'character-preview', species, 'preview.glb')),
  loadSpatial: () => new WebAssembly.Module(readFileSync(join(__dirname, 'spatial-savanna.wasm'))),
  installResources(decodeCharacterPreview) {
    // The simulation may request only its own immutable local physics data.
    const allowed = new Set([
      '/content/worker-center-templates.json', '/content/destruction.json',
      '/content/guardian/recovery/recovery.json', '/content/guardian/recovery/recovery.bin',
      '/content/guardian/ragdoll-fallback/falls.json', '/content/guardian/ragdoll-fallback/falls.bin'
    ]);
    const rigs = new Map(['warthog', 'lion', 'rhino', 'buffalo', 'hyena'].map(
        species => [ANIMAL_ACTIONS.animals[species].url, species]));
    const decoded = new Map();
    globalThis.fetch = async name => {
      const species = rigs.get(name);
      if (species) {
        if (!decodeCharacterPreview) throw Error('Character preview unavailable in headless authority');
        if (!decoded.has(species)) {
          const bytes = this.readPreview(species);
          decoded.set(species, decodeCharacterPreview(bytes));
        }
        return new Response(await decoded.get(species));
      }
      if (!allowed.has(name)) throw Error('Missing local simulation resource: ' + String(name).slice(0, 128));
      return new Response(readFileSync(join(__dirname, name)));
    };
  }
});

// SDL passes synchronous Win32 pipe handles. Node's async stream wrapper
// expects overlapped handles. Only this dedicated child blocks between commands.
const writeFrame = (typeof __WILD_CAMPAIGN_PHYSICS__ !== 'undefined' && __WILD_CAMPAIGN_PHYSICS__ &&
                    process.env.WG_CAMPAIGN_FRAMES === '1') ?
    require('./campaign-physics/frames.mjs').writeFrame :
    null;
function publish(result) {
  if (writeFrame) return writeFrame(result, writeAll);
  writeAll(Buffer.from(JSON.stringify(result) + '\n'));
}
function writeAll(payload) {
  for (let offset = 0; offset < payload.length;) {
    const count = writeSync(1, payload, offset, Math.min(payload.length - offset, 32768));
    if (!count) throw Error('Closed campaign output');
    offset += count;
  }
}
// Sample the headless child only, after the synchronous reply is drained.
// Diagnostics stay outside the pose stream and never initiate a collection.
const nightProfile = process.env.WG_NIGHT_PROFILE === '1';
let sampledRows = 0, replyCount = 0;
function sampleHost(action, reply) {
  const rows = reply.impactOwners?.rows.length ?? 0;
  if (++replyCount % 32 === 0 || rows !== sampledRows || action !== 'advance' || reply.hiring) {
    const sample = {seq: replyCount, elapsed: reply.elapsed, rows, ...process.memoryUsage()};
    writeSync(2, 'NIGHT_MEMORY ' + JSON.stringify(sample) + '\n');
  }
  sampledRows = rows;
}
async function main() {
  const chunk = Buffer.alloc(32768), decoder = new StringDecoder('utf8');
  let line = '';
  for (;;) {
    const count = readSync(0, chunk, 0, chunk.length, null);
    if (!count) return;
    line += decoder.write(chunk.subarray(0, count));
    if (line.length > 96 * 1024 * 1024) throw Error('Excessive session request');
    for (let index; (index = line.indexOf('\n')) >= 0;) {
      const command = JSON.parse(line.slice(0, index));
      line = line.slice(index + 1);
      const reply = await submit(command);
      publish(reply);
      if (nightProfile) sampleHost(command.action, reply);
    }
  }
}
main()
    .catch(error => {
      publish({error: String(error?.message || error).slice(0, 512)});
      process.exitCode = 1;
    })
    .finally(close);
