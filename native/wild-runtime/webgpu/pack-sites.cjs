'use strict';
// Consume the same fresh, pre-simulation village snapshots as Profile::prepareStart.
const fs = require('node:fs');
const [header, output] = process.argv.slice(2);
const groups = fs.readFileSync(header, 'utf8').split(/\)WG",?\s*(?=R"WG\(\{"saveVersion"|\})/);
const rows = [];
for (const group of groups) {
  if (!group.includes('R"WG(')) continue;
  const text = (group + ')WG"').matchAll(/R"WG\((.*?)\)WG"/g);
  const snapshot = Array.from(text, m => m[1]).join('');
  const state = JSON.parse(snapshot);
  if (state.saveVersion !== 1 || state.elapsed !== 0 || state.day !== 1 || !state.biome || !state.culture ||
      state.workerNativeAuthorityCheckpoint || !state.initialPreparation)
    throw Error('Expected fresh campaign');
  rows.push(state);
}
const biomes = [...new Set(rows.map(s => s.biome))], cultures = [...new Set(rows.map(s => s.culture))];
if (rows.length !== 30 || biomes.length !== 6 || cultures.length !== 5 ||
    rows.some((s, i) => s.biome !== biomes[Math.floor(i / 5)] || s.culture !== cultures[i % 5]))
  throw Error('Invalid native site order');
fs.writeFileSync(
    output,
    'export const biomes=' + JSON.stringify(biomes) + ';\nexport const cultures=' + JSON.stringify(cultures) +
        ';\n');
