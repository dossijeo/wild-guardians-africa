'use strict';
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const {stageRelease} = require('../../native/wild-runtime/webgpu/stage-play.cjs');
const {resources} = require('../../native/wild-runtime/campaign-physics/web-resources.cjs');

// Only these six ES modules load the transformed assets. Keep the loader
// scoped to each module: no fetch monkey patch, worker shim or service worker.
const readers = new Set(['play.mjs', 'hud.mjs', 'slot-menu.mjs', 'actor-stream.mjs',
                         'placement-stream.mjs', 'campaign-cinematic.mjs']);

async function emit(files, dest, runtime = null) {
  const full = !!runtime;
  const sharp = require('sharp');
  sharp.concurrency(1);
  const manifest = Object.create(null);
  const seen = new Set();
  let wallAtlas;
  function write(name, data) {
    const target = path.join(dest, name);
    fs.mkdirSync(path.dirname(target), {recursive: true});
    fs.writeFileSync(target, data, {flag: 'wx'});
  }
  for (const [name, source] of files) {
    let bytes = fs.readFileSync(source);
    if (!bytes.length) throw Error('Empty web resource ' + name);
    if (/\.(?:wga|wgf|wgl|wgu|rgba)$/.test(name) ||
        /^engine\/motion-packs\/.*\.(?:wgm2|wgs1|wgc1|bin)$/.test(name)) {
      if (runtime && /\.(wga|wgl)$/.test(name)) {
        const original = bytes.length;
        let atlas;
        if (/^placed\d+\.wgl$/.test(name) && bytes.toString('ascii',24,29)==='wall:') {
          // Keep WGL and WVG byte-identical on restoration. All five pages
          // borrow the same lossless RGBA texture, fetched alongside the first.
          const table = 24 + 96*bytes.readUInt32LE(8);
          const start = bytes.readUInt32LE(table+8), size = bytes.readUInt32LE(table+12);
          if (bytes.readUInt32LE(12)!==1 || !size || start+size!==bytes.readUInt32LE(20) ||
              start+size>=original) throw Error('Unexpected wall page layout');
          const texture = bytes.subarray(start,start+size);
          if (!wallAtlas) {
            wallAtlas = texture;
            const data = zlib.brotliCompressSync(texture,{params:{[zlib.constants.BROTLI_PARAM_QUALITY]:6}});
            if (!zlib.brotliDecompressSync(data).equals(texture)) throw Error('Wall atlas mismatch');
            write('wall-atlas.bin',data);
          } else if (!texture.equals(wallAtlas)) throw Error('Wall pages do not share their texture');
          atlas = [start,size];
          bytes = Buffer.concat([bytes.subarray(0,start),bytes.subarray(start+size)]);
        }
        const br = zlib.brotliCompressSync(bytes, {params: {[zlib.constants.BROTLI_PARAM_QUALITY]: 6}});
        if (!zlib.brotliDecompressSync(br).equals(bytes)) throw Error('Brotli mismatch ' + name);
        manifest[name] = [name + '.bin', original, 'br', ...(atlas ?? [])];
        write(name + '.bin', br);
        continue;
      }
      if (full && /^full-(culture|biome)\d+\.rgba$/.test(name)) {
        if (bytes.length !== 720 * 540 * 4) throw Error('Invalid selector image');
        const webp = await sharp(bytes, {raw: {width:720,height:540,channels:4}})
          .webp({quality: 95, smartSubsample:true}).toBuffer();
        manifest[name] = [name + '.webp', bytes.length, 'preview'];
        write(name + '.webp', webp);
        continue;
      }
      const encoded = zlib.deflateSync(bytes, {level: 6});
      if (!zlib.inflateSync(encoded).equals(bytes)) throw Error('Deflate mismatch ' + name);
      manifest[name] = [name + '.bin', bytes.length];
      write(name + '.bin', encoded);
    } else if (/^media\/(?:images|guides)\/.*\.png$/.test(name)) {
      const guide = name.startsWith('media/guides/');
      const image = sharp(bytes);
      // This is the exact canvas extent of paperMask in campaign-cinematic.
      if (guide) image.resize(512, 288, {fit: 'fill'});
      const webp = await image.webp({quality: guide ? 95 : 81, alphaQuality: 100,
                                     effort: 4, smartSubsample: true}).toBuffer();
      const target = name.replace(/\.png$/, '.webp');
      manifest[name] = [target, 0];
      write(target, webp);
    } else if (name.endsWith('.mjs') || name === 'index.html') {
      // Avoid depending on the host's .mjs MIME mapping, including module workers.
      let text = bytes.toString('utf8').replace(/\.mjs(?=["'])/g, '.js');
      if (name === 'index.html') {
        if (full) {
          // Compact versions of the menu artwork ride in the first HTML response.
          const pub = path.resolve(__dirname, '../../public');
          const menu = JSON.parse(fs.readFileSync(path.join(pub, 'content/menu.json')));
          async function inline(file, width, quality) {
            const buffer = await sharp(path.join(pub, file)).resize({width, withoutEnlargement:true})
                .webp({quality, alphaQuality:85, effort:5}).toBuffer();
            return 'url(data:image/webp;base64,' + buffer.toString('base64') + ')';
          }
          const sky = await inline('menu/art/sanctuary-valley-v1.png', 960, 62);
          const title = await inline(menu.logo, 720, 83);
          text = text.replace('/* boot-art */',
              '#sunrise{--valley:' + sky + '} #sunrise h1{color:transparent;background:' + title + ' center/contain no-repeat}');
        }
        // A self-contained tab icon avoids requests to the embedding site's root.
        const {artwork} = require('./launcher-icon.cjs');
        const icon = await sharp(artwork(true)).resize(48, 48).png().toBuffer();
        if (!text.includes('</head>')) throw Error('Missing HTML head');
        text = text.replace('<html ', full ? '<html data-sanctuary ' : '<html ').replace('</head>', '<link rel="icon" type="image/png" href="data:image/png;base64,' +
                            icon.toString('base64') + '">\n</head>');
      }
      if (readers.has(name)) {
        seen.add(name);
        text = "import {readAsset as fetch} from './web-assets.js';\n" + text;
      }
      write(name.replace(/\.mjs$/, '.js'), text);
    } else {
      if (name.endsWith('.wasm') && !WebAssembly.validate(bytes))
        throw Error('Invalid WebAssembly ' + name);
      write(name, bytes);
    }
  }
  if (seen.size !== readers.size) throw Error('Missing client asset reader');
  const helper = fs.readFileSync(path.join(__dirname, 'web-fetch.mjs'), 'utf8');
  write('web-assets.js', helper + '\nexport const readAsset = resourceReader(' +
        JSON.stringify(manifest) + ', import.meta.url);\n');
  if (full) write('brotli-worker.js', fs.readFileSync(path.join(__dirname, 'brotli-worker.mjs')));
  return files.size + Number(!!wallAtlas) + (full ? 2 : 1) + (full ? await require('./sanctuary.cjs').pack(dest, files.get('placed0.wgl'), runtime) : 0);
}

module.exports = {emit};
if (require.main === module) {
  const [graphics, runtime, worker, dest] = process.argv.slice(2);
  if (!dest) throw Error('usage: web-pack.cjs graphics runtime native-worker site');
  stageRelease(graphics, runtime, dest, resources, {
    WILD_NATIVE_WORKER: worker,
    WILD_ACTOR_DIR: path.join(runtime, 'world/actors'),
    WILD_TUTORIAL_DIR: path.join(runtime, 'tutorial')
  }, (files, out) => {
    for (const id of ['banga', 'bangaAuthors', 'ga', 'json-license']) {
      const name = 'licenses/' + id + '.txt', file = path.join(runtime, name);
      if (!fs.lstatSync(file).isFile()) throw Error('Invalid notice: ' + name);
      files.set(name, file);
    }
    return emit(files, out, runtime);
  }).then(n => console.log('Prepared', n, 'itch.io files'));
}
