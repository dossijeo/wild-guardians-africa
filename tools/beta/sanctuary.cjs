'use strict';
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '../..');
const pub = path.join(root, 'public');
const json = name => JSON.parse(fs.readFileSync(path.join(pub, name)));

async function pack(dest, placed, runtime) {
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
  const maize = Array.from({length:5}, (_,i)=>source.entries.find(e=>e.name==='crop:maiz:'+(i+1)));
  if (maize.some(e=>!e || e.texture!==maize[0].texture)) throw Error('Invalid maize models');
  const loading=name=>fs.readFileSync(path.join(runtime,'loading',name));
  const shaders={};
  for (const id of ['screenVS','skyPS','groundVS','groundPS','plantVS','bridgeVS','plantPS','sparkleVS','sparklePS'])
    shaders[id]=fs.readFileSync(path.resolve(path.dirname(placed),'../shaders/generated/loading-'+id+'.wgsl'),'utf8');
  const models=source.subset(maize);
  const morph=loading('maize-morph.wgm');
  if (morph.readUInt32LE(16)!==morph.length) throw Error('Invalid garden transitions');
  write('garden.bin',require('node:zlib').deflateSync(Buffer.concat([models,morph,Buffer.from(JSON.stringify(shaders))])));
  for(const name of ['amb_birds','amb_night','farm_crop_interact']) write(name+'.opus',loading(name+'.opus'));
  const {sources,loadingArt}=require('../../native/wild-runtime/convert-ui.cjs');
  const sharp=require('sharp');
  const art=sources(root);
  for(const {id,file} of art.library){
    write('shelf-'+id+'.webp',await sharp(file).resize(480,240,{fit:'cover'}).webp({quality:90}).toBuffer());
  }
  await loadingArt(art,sharp,async(id,png)=>{
    write(id+'.webp',await sharp(png).webp({lossless:true}).toBuffer());
  });
  for(const [name,height] of [['soil',1024],['mesa',400]]) {
    const raw={width:1024,height,channels:4};
    write(name+'.webp',await sharp(loading(name+'.rgba'),{raw}).webp({lossless:true}).toBuffer());
  }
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
