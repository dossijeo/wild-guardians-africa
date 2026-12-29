'use strict';
// Repack existing atlas rectangles losslessly. Keep both font families,
// source metrics and a transparent gutter. Never rerasterize or rescale.
const fs = require('node:fs'), path = require('node:path');
const [src, dst, mode] = process.argv.slice(2);
const selector = mode === '--selector', home = mode === '--home';
const pictures = [...Array.from({length:6},(_,i)=>'biome'+i),...Array.from({length:5},(_,i)=>'culture'+i)];
async function main() {
const codec = await require('../atlas-codec.cjs').codec(path.dirname(src));
const atlas = codec.unpack(fs.readFileSync(src));
const w = atlas.readUInt32LE(8), h = atlas.readUInt32LE(12), n = atlas.readUInt32LE(16);
const first = 20 + 64 * n;
if (atlas.toString('ascii', 0, 4) !== 'WGUI' || atlas.readUInt32LE(4) !== 1 || !w || !h || w > 4096 ||
    h > 4096 || n > 10000 || first + 4 * w * h !== atlas.length)
  throw Error('Invalid Wild UI atlas');
const names = new Set(home ? ['logo','full-biome0','white','panel','focus','button','primary',
  'door-new','door-continue','sound-on','sound-off'] : selector ? ['white','panel','focus','button','primary','zoom',...pictures] : ['hud-rail','hud-divider','hud-inset','hud-options','hud-danger','hud-clock','hud-days', 'white', 'panel', 'forward-icon',
  'player', 'pause-icon', 'play-icon', 'hud-home-portrait', 'hud-home-landscape',
  'hud-magic-portrait', 'hud-magic-landscape', 'energy-ready', 'energy-base', 'hud-energy',
  'energy-fill', 'focus', 'notice', 'hud-raid', 'hud-center', 'hud-coin', 'sheet-card', 'sheet-chosen',
  'hud-raid-edge', 'hud-dawn', 'hud-nightfall', 'hud-critical', 'hud-victory', 'hud-defeat', 'hud-confirm',
  'juice-growth', 'juice-multiply', 'juice-shield',
  'seed-light', ...Array.from({length:64},(_,i)=>'micro'+i),
  ...Array.from({length:8},(_,i)=>'hud-crop'+i), ...Array.from({length:4},(_,i)=>'spell'+i),
  ...Array.from({length:5},(_,i)=>'defense-wall'+i),
  'frame_center', 'frame_top', 'frame_bottom', 'frame_left', 'frame_right',
  'frame_tl', 'frame_tr', 'frame_bl', 'frame_br', 'sheet-title', 'sheet-minus', 'sheet-plus',
  'primary', 'button', 'crew-chosen', 'crew-card', 'hud-portrait0', 'hud-portrait1',
  'hud-portrait2', 'hud-portrait3', 'hud-build-landscape', 'hud-grow-landscape', 'hud-build-portrait', 'hud-grow-portrait']);
const items = [], seen = new Set();
for (let i = 0; i < n; ++i) {
  const at = 20 + i * 64;
  const name = atlas.toString('utf8', at, at + 36).split('\0')[0];
  const zoom = selector && name.startsWith('full-') && pictures.includes(name.slice(5));
  if (!zoom && !names.has(name) && !(/^[gb][0-9]+$/).test(name)) continue;
  const [x, y, width, height] = [36, 40, 44, 48].map(k => atlas.readUInt32LE(at + k));
  if (!width || !height || x + width > w || y + height > h || seen.has(name))
    throw Error('Invalid rectangle ' + name);
  seen.add(name);
  if (zoom) {
    if(width!==720 || height!==540) throw Error('Invalid zoom dimensions '+name);
    const pixels=Buffer.alloc(width*height*4);
    for(let j=0;j<height;++j){
      const offset=first+4*((j+y)*w+x);
      atlas.copy(pixels,4*j*width,offset,offset+4*width);
    }
    fs.writeFileSync(path.join(path.dirname(dst),name+'.rgba'),pixels);
  } else items.push({name, x, y, width, height, at});
}
if(selector) for(const picture of pictures) names.add('full-'+picture);
for (const name of names)
  if (!seen.has(name)) throw Error('Missing ' + name);
items.sort((a, b) => b.height - a.height || b.width - a.width);
// Choose the smallest fitting shelf layout at build time, retaining the original texels.
const gutter = 2;
function pack(width) {
  let x = gutter, y = gutter, row = 0;
  for (const item of items) {
    if (x + item.width + gutter > width) {
      y += row + 2 * gutter;
      x = gutter;
      row = 0;
    }
    item.left = x;
    item.top = y;
    x += item.width + 2 * gutter;
    row = Math.max(row, item.height);
  }
  return y + row + gutter;
}
let width = 0, area = Infinity;
const min = Math.max(selector?724:0,...items.map(i => i.width + 2 * gutter));
for (let w = Math.ceil(min / 64) * 64; w <= 4096; w += 64) {
  const h = pack(w);
  if (h <= (selector ? 4096-544 : 4096) && w * (selector?h+544:h) < area) {
    width = w;
    area = w * (selector?h+544:h);
  }
}
if (!width) throw Error('HUD atlas too large');
const height = pack(width);
const base = 20 + items.length * 64;
const result = Buffer.alloc(base + width * height * 4);
atlas.copy(result, 0, 0, 8);
[width, height, items.length].forEach((value, i) => result.writeUInt32LE(value, 8 + 4 * i));
items.forEach((v, i) => {
  const at = 20 + 64 * i;
  atlas.copy(result, at, v.at, v.at + 64);
  result.writeUInt32LE(v.left, at + 36);
  result.writeUInt32LE(v.top, at + 40);
  for (let j = 0; j < v.height; ++j) {
    const from = first + 4 * ((j + v.y) * w + v.x);
    atlas.copy(result, base + 4 * ((j + v.top) * width + v.left), from, from + 4 * v.width);
  }
});
result.writeUInt32LE(2, 4);
const packed = Buffer.concat([result.subarray(0, base), codec.encode(result.subarray(base))]);
fs.writeFileSync(dst, packed);
console.log(home?'Wild UI home':selector?'Wild UI selector':'Wild UI HUD', width, height, items.length, packed.length);
}
main().catch(e => { console.error(e); process.exitCode = 1; });
