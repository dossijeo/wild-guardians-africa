'use strict';
// node convert-sky.cjs --inputs root | root outputDir
const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto'),
      {pathToFileURL} = require('node:url');
const args = process.argv.slice(2), inputsOnly = args[0] === '--inputs';
if (args.length !== 2) throw Error('Expected --inputs root or root outputDir');
const root = path.resolve(args[inputsOnly ? 1 : 0]), publicDir = path.join(root, 'public');
const catalogueFile = path.join(publicDir, 'content/skies.json'),
      catalogue = JSON.parse(fs.readFileSync(catalogueFile, 'utf8'));
if (!Array.isArray(catalogue.panoramas) || catalogue.panoramas.length !== 2)
  throw Error('Expected day and night');
const inputs = catalogue.panoramas.map(p => {
  if (!/^\/assets\/[a-f0-9]{64}\.hdr$/.test(p.url)) throw Error('Invalid HDR path');
  return {file: path.join(publicDir, p.url.slice(1)), sha: p.sha256};
});
const decoder = path.join(root, 'src/rendering/sky-source.js');
const environmentFile = path.join(root, 'src/rendering/fluid-lighting-source.js');
const slopeFile = path.join(root, 'src/rendering/water-slope-pixels.js');
if (inputsOnly) {
  console.log(JSON.stringify(
      [__filename, catalogueFile, decoder, environmentFile, slopeFile, ...inputs.map(x => x.file)]));
  return;
}
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v)), mix = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t)
};
function pixel(image, u, v) {
  const {width: w, height: h, pixels: p} = image, qx = u * w - .5, qy = v * h - .5, x = Math.floor(qx),
                                      y = Math.floor(qy), fx = qx - x, fy = qy - y;
  function read(xx, yy) {
    const i = (clamp(yy, 0, h - 1) * w + ((xx % w) + w) % w) * 4, e = p[i + 3];
    if (!e) return [0, 0, 0];
    const k = Math.pow(2, e - 128) / 256;
    return [p[i] * k, p[i + 1] * k, p[i + 2] * k];
  }
  const a = read(x, y), b = read(x + 1, y), c = read(x, y + 1), d = read(x + 1, y + 1);
  return a.map((v, i) => mix(mix(v, b[i], fx), mix(c[i], d[i], fx), fy));
}
function endpoint(image, u, v, night) {
  const sourceV = night ? v : v - smooth(.10, .50, v) * .025, raw = pixel(image, u, sourceV),
        exposure = night ? .62 : 1.33, sat = night ? 1.10 : 1.28;
  let color = raw.map(x => Math.pow(Math.max(0, 1 - Math.exp(-Math.max(0, x) * exposure)), 1 / 2.2));
  let lum = color[0] * .2126 + color[1] * .7152 + color[2] * .0722;
  color = color.map(x => mix(lum, x, sat));
  if (night) {
    color = color.map((x, i) => x * [.66, .80, 1.05][i]);
  } else {
    const elevation = Math.cos(Math.PI * v), altitude = smooth(-.03, .45, elevation),
          cloud =
              smooth(.62, .84, Math.min(color[0], color[1])) * (1 - smooth(.035, .16, color[2] - color[0]));
    const clear = [.66, .76, .83].map((x, i) => mix(x, [.22, .48, .78][i], altitude));
    color = color.map((x, i) => mix(x, clear[i], (altitude * .40 + .35) * (1 - cloud)));
    color = color.map((x, i) => mix(x, x * [1.04, 1.02, .98][i], cloud * .65));
    const horizon = 1 - smooth(.02, .32, Math.max(elevation, 0));
    lum = color[0] * .2126 + color[1] * .7152 + color[2] * .0722;
    color = color.map((x, i) => mix(x, [.70, .88, 1.06][i] * lum, horizon * .55 * (1 - cloud)));
  }
  return color.map(x => clamp(x));
}
const srgb = x => x <= .0031308 ? 12.92 * x : 1.055 * Math.pow(x, 1 / 2.4) - .055;
async function main() {
  const {decodeRadiance} = await import(pathToFileURL(decoder).href);
  const {buildEnvironmentPixels} = await import(pathToFileURL(environmentFile).href);
  const {createWaterSlopePixels} = await import(pathToFileURL(slopeFile).href);
  const out = path.resolve(args[1]);
  fs.mkdirSync(out, {recursive: true});
  for (const [index, name] of ['day', 'night'].entries()) {
    const raw = fs.readFileSync(inputs[index].file);
    if (crypto.createHash('sha256').update(raw).digest('hex') !== inputs[index].sha)
      throw Error('HDR hash mismatch');
    const image = decodeRadiance(raw);
    const {width, height} = image;
    if (width !== 2048 || height !== 1024)
      throw Error('Unexpected panorama dimensions ' + width + 'x' + height);
    const dst = Buffer.alloc(width * height * 4);
    // Store display endpoints in sRGB for precision. Sampling an SRGB texture
    // returns the same values for the camera's day/night blend.
    for (let y = 0; y < height; y++)
      for (let x = 0; x < width; x++) {
        const c = endpoint(image, (x + .5) / width, (y + .5) / height, index === 1), at = (y * width + x) * 4;
        for (let j = 0; j < 3; j++) dst[at + j] = Math.round(255 * srgb(c[j]));
        dst[at + 3] = 255;
      }
    fs.writeFileSync(path.join(out, 'sky-' + name + '.rgba'), dst);
    // Reflections use the original linear environment, not the display sky.
    const environment = buildEnvironmentPixels(image, index);
    if (environment.width !== 256 || environment.height !== 128)
      throw Error('Invalid environment dimensions');
    fs.writeFileSync(path.join(out, 'environment-' + name + '.rgba'), environment.pixels);
  }
  const slope = createWaterSlopePixels();
  if (slope.width !== 256 || slope.height !== 256) throw Error('Invalid slope dimensions');
  const rgba = Buffer.alloc(slope.width * slope.height * 4);
  for (let i = 0; i < slope.width * slope.height; i++) {
    rgba[4 * i] = slope.pixels[2 * i];
    rgba[4 * i + 1] = slope.pixels[2 * i + 1];
    rgba[4 * i + 3] = 255;
  }
  fs.writeFileSync(path.join(out, 'water-slope.rgba'), rgba);
}
main().catch(e => {
  console.error(e.stack || e);
  process.exitCode = 1
});
