'use strict';
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '../..');
const pub = path.join(root, 'public');
const json = name => JSON.parse(fs.readFileSync(path.join(pub, name)));

async function pack(dest, placed) {
  const files = new Set();
  function write(name, bytes) {
    name = name.replace(/^\//, '');
    if (files.has(name)) return;
    if (!/^[\w.-]+(?:\/[\w.-]+)*$/.test(name) || name.includes('..')) throw Error(name);
    const target = path.join(dest, name);
    fs.mkdirSync(path.dirname(target), {recursive:true});
    fs.writeFileSync(target, bytes, {flag:'wx'});
    files.add(name);
  }
  const copy = name => write(name, fs.readFileSync(path.join(pub,name)));
  // The garden is interactive before the rest of the placement pages arrive.
  const source = require('../../native/wild-runtime/webgpu/wgl.cjs').openPack(placed);
  const maize = source.entries.filter(e=>/^crop:maiz:[1-5]$/.test(e.name));
  if (maize.length !== 5) throw Error('Missing maize models');
  write('garden.bin',require('node:zlib').deflateSync(source.subset(maize)));
  const soil = json('content/ground-materials.json').canyons.base;
  write('soil.webp',await require('sharp')(path.join(pub,soil)).resize(1024,1024).webp({quality:90}).toBuffer());
  const menu = json('content/menu.json');
  copy(menu.logo);
  copy(menu.music);
  menu.totem = menu.totem.replace('/assets/', '/assets/web/');
  copy(menu.totem);
  write('content/menu.json',JSON.stringify(menu));
  for (const id of ['valley','foreground']) {
    const name = 'menu/art/sanctuary-' + id + '-v1';
    write(name+'.webp', await require('sharp')(path.join(pub,name+'.png')).webp({quality:94,alphaQuality:100}).toBuffer());
  }
  copy('menu/art/sanctuary-ground-v1.webp');
  const walls = 'library/walls/bastion-assets.json';
  copy(walls);
  for (const [,url] of JSON.stringify(json(walls)).matchAll(/"([^"]+\.(?:jpg|webp|bin))"/g)) copy(url);
  copy('content/destruction.json');
  for (const b of json('content/destruction.json').buildings) copy(b.url);
  const fonts = json('content/fonts.json').fonts;
  for (const {kind,data,weight} of fonts) if (weight===400)
    write(kind+'.ttf',fs.readFileSync(path.join(pub,data.url)));
  const crop = json('content/models.json').find(m=>m.source.includes('Cultivos'));
  write('content/models.json', JSON.stringify([{source:crop.source}]));
  const model = fs.readFileSync(path.join(pub,crop.url));
  const stages = JSON.parse(model.toString('utf8',20,20+model.readUInt32LE(12))).nodes.map(n=>n.extras);
  if (stages.length!==40) throw Error('Crop stage metadata missing');
  const acts = json('cinematics/manifest.json').acts.map(({number,title,titleEN,roman,afterNight})=>
    ({number,title,titleEN,roman,afterNight,scenes:[{layers:[{image:String((number-1)*5+1).padStart(2,'0')+'-0.webp'}]}]}));
  const decoder = path.join(root,'node_modules/brotli-dec-wasm');
  for (const name of ['index.js','pkg/brotli_dec_wasm.js','pkg/brotli_dec_wasm_bg.wasm','LICENSE-MIT.txt','LICENSE-Apache.txt'])
    write('decoder/'+name,fs.readFileSync(path.join(decoder,name)));
  write('licenses/three.txt',fs.readFileSync(path.join(root,'node_modules/three/LICENSE')));
  const result = await require('esbuild').build({
    entryPoints:[path.join(__dirname,'sanctuary.mjs')],write:false,bundle:true,format:'esm',
    minify:true,target:'es2022',external:['node:module','./web-assets.js','./campaign-cinematic.js'],
    define:{__WG_THREE_ASYNC_PIPELINE_FIX__:'2', WG_STAGES:JSON.stringify(stages),WG_ACTS:JSON.stringify(acts)}
  });
  write('sanctuary.js', result.outputFiles[0].contents);
  return files.size;
}
module.exports = {pack};
