import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
export async function platform() {
  const {WG_CAMPAIGN_PHYSICS, WG_MOTION_PACKS} = process.env;
  if (!WG_CAMPAIGN_PHYSICS || !WG_MOTION_PACKS) throw Error('Missing campaign physics paths');
  const {default: create} =
      await import(pathToFileURL(resolve(WG_CAMPAIGN_PHYSICS, 'wild-campaign-physics.mjs')).href);
  return {
    module: await create(),
    read: name => readFileSync(resolve(WG_MOTION_PACKS, name)),
    frames: process.env.WG_CAMPAIGN_FRAMES === '1',
    trace: process.env.WG_CAMPAIGN_PAIR_TRACE === '1'
  };
}
