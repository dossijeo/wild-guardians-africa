// Loaded only by the private instrumented bundle, never by production.
import fs from 'node:fs';
import {recordSolver} from './record-solver.mjs';
const limit = 32 * 1024 * 1024;
let bytes = 0, events = [], owner;
export function attach(solver) {
  if (owner) throw Error('Only one recorded solver session');
  owner = recordSolver(solver, event => {
    const json = JSON.stringify(event);
    bytes += Buffer.byteLength(json) + 1;
    if (bytes > limit) throw Error('Recording limit exceeded');
    events.push(JSON.parse(json));
  });
  return owner;
}
process.on('exit', () => {
  if (!owner) return;
  owner.flush();
  fs.writeFileSync(process.env.WG_RECORD_TEMP, JSON.stringify({version: 1, events}), {flag: 'wx'});
});
