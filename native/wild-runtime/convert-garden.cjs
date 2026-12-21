'use strict';
// Match the canyon soil and the diffuse savanna arc in loading-mountain-layout.js.
const fs = require('node:fs');
const path = require('node:path');
const [arg, dest] = process.argv.slice(2);
const inputsOnly = arg === '--inputs';
const root = path.resolve(inputsOnly ? dest : arg);
const pub = path.join(root, 'public');
const catalog = path.join(pub, 'content/ground-materials.json');
const soil = JSON.parse(fs.readFileSync(catalog, 'utf8')).canyons.base;
if (!/^\/assets\/[a-f0-9]+\.jpg$/.test(soil)) throw Error('Invalid loading soil');
const base = path.join(pub, soil);
const mountain = path.join(pub, 'assets/far-vegetation/savanna-hq-backdrop.webp');
if (inputsOnly) {
  console.log(JSON.stringify([__filename, catalog, base, mountain]));
  return;
}
const sharp = require(path.join(root, 'node_modules/sharp'));
async function save(image, file, width, height) {
  const rgba = await image.resize(width, height, {fit:'fill'}).toColourspace('srgb').ensureAlpha().raw().toBuffer();
  if (rgba.length !== width * height * 4) throw Error('Invalid texture ' + file);
  fs.writeFileSync(path.join(dest, file), rgba);
}
async function convert() {
  fs.mkdirSync(dest, {recursive:true});
  await save(sharp(base), 'soil.rgba', 1024, 1024);
  const atlas = sharp(mountain);
  const { width, height } = await atlas.metadata();
  // Source UVs are bottom-up. Texture files and the native sampler use top-left.
  const left = Math.round(width * .06), top = Math.round(height * (1 - .984375));
  const rect = {left, top, width: Math.round(width * .35) - left, height: Math.round(height * (1 - .515625)) - top};
  await save(atlas.extract(rect), 'mesa.rgba', 1024, 400);
}
convert().catch(error => { console.error(error); process.exitCode = 1; });
