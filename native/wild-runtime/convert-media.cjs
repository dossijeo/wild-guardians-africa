// Offline conversion of Wild UI cinematic media; no browser or runtime JS.
// node convert-media.cjs <repository-root> <output-media-directory>
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const {createRequire} = require('node:module');
const {spawnSync} = require('node:child_process');

const root = path.resolve(process.argv[2] || '.');
if (!process.argv[2] || !process.argv[3]) throw Error('Expected repository root and output media directory');
const out = path.resolve(process.argv[3]);
if (path.basename(out).toLowerCase() !== 'media') throw Error('Output directory must be named media');
const pub = path.join(root, 'public');
const sharp = createRequire(path.join(root, 'package.json'))('sharp');
const json = file => JSON.parse(fs.readFileSync(file, 'utf8'));
const manifest = json(path.join(pub, 'cinematics/manifest.json'));
const menu = json(path.join(pub, 'content/menu.json'));
const sfx = json(path.join(pub, 'content/sfx.json'));
const click = sfx.items.find(item => item.id === 'ui_click');
if (!click?.audio?.url || manifest.acts?.length !== 10) throw Error('Invalid production manifest');
const limit = 400 * 1024 * 1024;
let written = 0;
const encoder = process.env.WG_FFMPEG || 'ffmpeg';
const pieces = [];
function u32(v) { const b=Buffer.alloc(4); b.writeUInt32LE(v); pieces.push(b); }
function f32(v) { if (!Number.isFinite(v)) throw Error('Invalid motion or duration'); const b=Buffer.alloc(4); b.writeFloatLE(v); pieces.push(b); }
function str(v) { const b=Buffer.from(String(v), 'utf8'); u32(b.length); pieces.push(b); }
function input(base, relative) {
  const clean = String(relative).replace(/^\/+/, '');
  const resolved = path.resolve(base, clean);
  if (!resolved.startsWith(base + path.sep) || !fs.statSync(resolved).isFile()) throw Error('Invalid or missing asset ' + relative);
  return resolved;
}
function output(relative) {
  const resolved = path.resolve(out, relative);
  if (!resolved.startsWith(out + path.sep)) throw Error('Invalid output path');
  fs.mkdirSync(path.dirname(resolved), {recursive:true});
  return resolved;
}
function count(file) { written += fs.statSync(file).size; if (written > limit) throw Error('Media output exceeds 400 MiB'); }
function sound(source, destination, music=false) {
  const target=output(destination);
  const args=['-nostdin','-hide_banner','-loglevel','error','-y','-i',source,'-vn','-ac',music?'2':'1','-ar',music?'44100':'22050','-c:a','pcm_s16le',target];
  const result=spawnSync(encoder,args,{stdio:'inherit',windowsHide:true});
  if (result.error || result.status !== 0) throw Error('FFmpeg conversion failed ('+encoder+'): '+(result.error?.message ?? result.status));
  count(target);
}
function normalize(text) {
  // The atlas supports ASCII and the Spanish accented alphabet.
  return String(text).replace(/^\d+\.\s*/, '').replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d\u00ab\u00bb]/g, '"').replace(/[\u2013\u2014]/g, '-').replace(/\u2026/g, '...');
}
async function main() {
  fs.mkdirSync(out,{recursive:true});
  const probe=spawnSync(encoder,['-version'],{stdio:'ignore',windowsHide:true});
  if (probe.error || probe.status !== 0) throw Error('FFmpeg unavailable; set WG_FFMPEG to its executable');
  pieces.push(Buffer.from('WGM1')); u32(50);
  sound(input(pub,menu.music),'menu.wav',true);
  sound(input(pub,click.audio.url),'click.wav');
  const ids=new Set();
  for(const act of manifest.acts){
    if(!Number.isInteger(act.number)||act.number<1||act.number>10||act.scenes.length!==5) throw Error('Invalid act');
    for(const scene of act.scenes){
      if(!/^\d{2}$/.test(scene.id)||ids.has(scene.id)) throw Error('Invalid scene ID'); ids.add(scene.id);
      if(!scene.layers?.length||!scene.audio?.ES?.file||!scene.audio?.EN?.file) throw Error('Invalid scene '+scene.id);
      u32(act.number); str(scene.id); str(normalize(scene.narrationRaw)); str(normalize(scene.narrationRawEN));
      for(const lang of ['ES','EN']){
        const name=`audio/${scene.id}-${lang.toLowerCase()}.opus`;
        const bytes=fs.readFileSync(input(path.join(pub,'cinematics'),scene.audio[lang].file));
        require('./audio/opus.cjs').publish(bytes,output(name)); count(output(name));
        str(name); f32(scene.audio[lang].durationSeconds);
      }
      u32(scene.layers.length);
      for(let i=0;i<scene.layers.length;i++){
        const layer=scene.layers[i], m=layer.motion, name=`images/${scene.id}-${i}.png`;
        const target=output(name);
        const info=await sharp(input(path.join(pub,'cinematics'),layer.image)).resize({width:1280,height:720,fit:'inside',withoutEnlargement:true}).png({compressionLevel:9}).toFile(target);
        if (i===0) {
          const guide=path.join(pub,'cinematics','pencil-guides',`scene-${scene.id}.webp`);
          if (fs.existsSync(guide)) {
            const guideTarget=output(`guides/${scene.id}.png`);
            await sharp(guide).resize(info.width,info.height,{fit:'fill'}).png({compressionLevel:9}).toFile(guideTarget);
            count(guideTarget);
          }
        }
        count(target); str(name);
        for(const key of ['startXPercent','endXPercent','startYPercent','endYPercent','startScale','endScale']) f32(m[key]);
      }
    }
  }
  if(ids.size!==50) throw Error('Expected 50 distinct scenes');
  const index=output('timeline.wgm'), temp=index+'.'+process.pid+'.tmp';
  fs.writeFileSync(temp,Buffer.concat(pieces),{flag:'wx'});
  fs.renameSync(temp,index); count(index);
  console.log(JSON.stringify({scenes:ids.size,bytes:written,directory:out}));
}
main().catch(error=>{console.error(error.stack||error);process.exitCode=1;});
