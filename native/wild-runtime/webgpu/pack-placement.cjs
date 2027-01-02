'use strict';
// A placement page owns one atlas and the meshes that reference it.
// Generate the lookup table together with the corresponding WGL pages.
const fs = require('node:fs'), path = require('node:path');
const {openPack, geometryWriter} = require('./wgl.cjs');
const [dest, ...sources] = process.argv.slice(2);
let index = 0, wallAtlas;
const names = new Set(), outputs = [], rows = [];
for (const file of sources) {
  const pack = openPack(file), {entries} = pack;
  const name = path.basename(file, '.wgl');
  const root = name === 'wild-labs' ? path.dirname(file) : path.dirname(path.dirname(file));
  const emit = dest === '--outputs' ? null : geometryWriter(pack,
      path.join(root, 'world', 'geometry', name + '.wvg'), path.join(root, 'geometry-index', name + '.txt'));
  const groups = new Map();
  for (const mesh of entries) {
    if (!/^(unit|house|crop|wall):[a-zA-Z0-9_:-]+$/.test(mesh.name) || names.has(mesh.name))
      throw Error('Invalid or duplicate placement ' + mesh.name);
    names.add(mesh.name);
    let key = mesh.texture;
    if (mesh.name.startsWith('wall:')) {
      // Keep door leaves, damage and rubble with their own build material.
      // All of these pages share one texture view at runtime.
      const material = /^wall:([a-z]+)_/.exec(mesh.name)?.[1];
      if (!material) throw Error('Unknown wall mesh ' + mesh.name);
      const atlas = file + ':' + mesh.texture;
      wallAtlas ??= atlas;
      if (atlas !== wallAtlas) throw Error('Expected one common wall texture');
      key = 'wall:' + material;
    }
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(mesh);
  }
  for (const group of groups.values()) {
    const page = 'placed' + index + '.wgl';
    outputs.push(page);
    if (emit) {
      const fd = fs.openSync(path.join(dest, page), 'w');
      try { emit(fd, group); } finally { fs.closeSync(fd); }
    }
    for (const mesh of group) rows.push('{' + JSON.stringify(mesh.name) + ', ' + index + '},');
    ++index;
  }
}
if (!index) throw Error('Empty placement catalog');
if (dest === '--outputs')
  process.stdout.write(outputs.join(';'));
else
  fs.writeFileSync(path.join(dest, 'placement-map.inc'), rows.join('\n') + '\n');
