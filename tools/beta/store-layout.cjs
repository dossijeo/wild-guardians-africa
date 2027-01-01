// Store exports use the two original title screen assets from the game.
const fs = require('node:fs/promises');
const path = require('node:path');
const sharp = require('sharp');

const root = path.resolve(__dirname, '../..');
const { logo } = require('../../public/content/menu.json');
const title = path.join(root, 'public', logo);
const valley = path.join(root, 'public/menu/art/sanctuary-valley-v1.png');

async function render(file, width, height, size, top) {
    const src = await sharp(title).resize({width:size}).png().toBuffer();
    const sheet = sharp(valley).resize(width, height, {fit:'cover',position:'north'})
      .composite([{input:src, left:Math.round((width-size)/2), top}]);
    const out = path.join(root,'beta',file);
    await fs.mkdir(path.dirname(out),{recursive:true});
    const pixels = await sheet.png().toBuffer();
    await sharp(pixels).removeAlpha().png({compressionLevel:9}).toFile(out);
    const meta = await sharp(out).metadata();
    if (meta.width !== width || meta.height !== height || meta.hasAlpha || meta.channels !== 3)
        throw Error('Wrong store export: '+file);
}
Promise.all([
  render('google-play/destacado.png',1024,500,610,175),
  render('itch-io/portada.png',630,500,558,186),
]).catch(error=>{console.error(error);process.exitCode=1;});
