'use strict';
// A placement page owns one RGBA atlas and the meshes that reference it.
// Generate the lookup table together with the corresponding WGL pages.
const fs = require('node:fs'), path = require('node:path');
const {openPack} = require('./wgl.cjs');
const [dest, ...sources] = process.argv.slice(2);
let index = 0;
const names = new Set(), outputs = [], rows = [];
for (const file of sources) {
  const {entries, subset} = openPack(file);
  const groups = new Map();
  for (const mesh of entries) {
    if (!/^(unit|house|crop|wall):[a-zA-Z0-9_:-]+$/.test(mesh.name) || names.has(mesh.name))
      throw Error('Invalid or duplicate placement ' + mesh.name);
    names.add(mesh.name);
    if (!groups.has(mesh.texture)) groups.set(mesh.texture, []);
    groups.get(mesh.texture).push(mesh);
  }
  for (const group of groups.values()) {
    const page = 'placed' + index + '.wgl';
    outputs.push(page);
    if (dest !== '--outputs') fs.writeFileSync(path.join(dest, page), subset(group));
    for (const mesh of group) rows.push('{' + JSON.stringify(mesh.name) + ', ' + index + '},');
    ++index;
  }
}
if (!index) throw Error('Empty placement catalog');
if (dest === '--outputs')
  process.stdout.write(outputs.join(';'));
else
  fs.writeFileSync(path.join(dest, 'placement-map.inc'), rows.join('\n') + '\n');
