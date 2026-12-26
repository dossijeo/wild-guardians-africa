'use strict';
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const [stage, packs, snapshot] = process.argv.slice(2);
if (!snapshot) throw Error('usage: receipt-night.cjs <stage> <packs> <snapshot>');
const {NightPipe} = require('./night-pipe.cjs');
const env = {
  ...process.env,
  WG_CAMPAIGN_PHYSICS: path.resolve(stage),
  WG_MOTION_PACKS: path.resolve(packs),
  WG_CAMPAIGN_FRAMES: '1'
};
const embedded = process.argv[5] === '--embedded';
const host = path.resolve(stage, embedded ? 'wild-v8.exe' : 'campaign.cjs'), source = fs.readFileSync(snapshot, 'utf8');
function open() {
  return new NightPipe(host, env, true, embedded);
}
import('./night-scenario.mjs').then(({runNight}) => runNight({open, source, name: path.basename(snapshot), assert})).catch(e => {console.error(e.stack || e); process.exitCode = 1;});
