'use strict';
const fs = require('node:fs'), path = require('node:path');
const [header, output, templates] = process.argv.slice(2);
if (process.argv.length !== 5)
  throw Error('usage: pack-sites.cjs <world-sites.h> <site-ids.mjs> <campaign-templates.h>');
const groups = fs.readFileSync(header, 'utf8').split(/\)WG",?\s*(?=R"WG\(\{"saveVersion"|\})/), rows = [];
for (const group of groups) {
  if (!group.includes('R"WG(')) continue;
  const text = Array.from((group + ')WG"').matchAll(/R"WG\((.*?)\)WG"/g), m => m[1]).join('');
  rows.push(JSON.parse(text));
}
const biomes = [...new Set(rows.map(s => s.biome))], cultures = [...new Set(rows.map(s => s.culture))];
const good = (s, b, c) => s && s.saveVersion === 1 && s.elapsed === 0 && s.day === 1 && s.biome === b &&
    s.culture === c && !s.workerNativeAuthorityCheckpoint && s.initialPreparation === true;
if (rows.length !== 30 || biomes.length !== 6 || cultures.length !== 5 ||
    rows.some((s, i) => !good(s, biomes[Math.floor(i / 5)], cultures[i % 5])))
  throw Error('Invalid native site order');
const raw = fs.readFileSync(templates, 'utf8'),
      pieces = Array.from(raw.matchAll(/R"WG\((.*?)\)WG"/gs), m => m[1]);
if (!pieces.length) throw Error('Missing campaign templates');
const matrix = JSON.parse(pieces.join(''));
if (!Array.isArray(matrix) || matrix.length !== 6 ||
    matrix.some(
        (r, b) => !Array.isArray(r) || r.length !== 5 || r.some((s, c) => !good(s, biomes[b], cultures[c]))))
  throw Error('Invalid campaign templates');
const dir = path.dirname(output);
for (let b = 0; b < 6; b++)
  for (let c = 0; c < 5; c++)
    for (const v of [0, 1])
      fs.writeFileSync(
          path.join(dir, `site-${v}-${b}-${c}.json`), JSON.stringify(v ? rows[b * 5 + c] : matrix[b][c]));
fs.writeFileSync(
    output,
    'export const biomes=' + JSON.stringify(biomes) + ';\nexport const cultures=' + JSON.stringify(cultures) +
        ';\n');
