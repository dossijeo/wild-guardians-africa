import {readFile} from 'node:fs/promises';
import sharp from 'sharp';

const directory = new URL('../../docs/qa/visual-parity-20261203/shadows/', import.meta.url);

async function panels(name, count) {
  const file = await readFile(new URL(name + '.webp', directory));
  const {width, height} = await sharp(file).metadata();
  const panelWidth = width / count;
  if (!Number.isInteger(panelWidth)) throw Error('Invalid panel width in ' + name);
  return Promise.all(Array.from({length: count}, (_, index) => sharp(file)
    .extract({left: index * panelWidth, top: 0, width: panelWidth, height})
    .removeAlpha().raw().toBuffer({resolveWithObject: true})));
}

const linear = Array.from({length: 256}, (_, byte) => {
  const v = byte / 255;
  return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
});
function luminance(image, i) {
  return 0.2126 * linear[image[i]] + 0.7152 * linear[image[i + 1]] + 0.0722 * linear[image[i + 2]];
}

function atlasCells(uv, albedo, normal, visibility, color) {
  const cells = new Map();
  const {width, height} = uv.info;
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const i = 3 * (y * width + x);
      const [u, v, material] = uv.data.subarray(i, i + 3);
      if ((material !== 217 && material !== 241) || u % 8 !== 4 || v % 8 !== 4) continue;
      if (![3, -3, 3 * width, -3 * width].every(d => uv.data[i + d + 2] === material)) continue;
      const key = [material, u, v].join('/');
      const cell = cells.get(key) ?? {n: 0, albedo: 0, normal: [0, 0, 0], visibility: 0, color: 0};
      cell.n++;
      cell.color += luminance(color.data, i);
      cell.albedo += luminance(albedo.data, i);
      cell.visibility += visibility.data[i] / 255;
      for (let c = 0; c < 3; c++) cell.normal[c] += normal.data[i + c] / 127.5 - 1;
      cells.set(key, cell);
    }
  }
  return cells;
}

function compareCells(maps, material) {
  const result = {cells: 0, weight: 0, albedo: [0, 0, 0], visibility: [0, 0, 0], color: [0, 0, 0], normalAngle: 0};
  for (const key of maps[0].keys()) {
    if (!key.startsWith(material + '/')) continue;
    const cells = maps.map(map => map.get(key));
    if (cells.some(cell => !cell || cell.n < 3)) continue;
    const weight = Math.min(...cells.map(cell => cell.n));
    result.weight += weight;
    result.cells++;
    for (const field of ['color', 'albedo', 'visibility']) {
      cells.forEach((cell, index) => { result[field][index] += cell[field] / cell.n * weight; });
    }
    const [ref, gpu] = cells.map(cell => cell.normal.map(n => n / Math.hypot(...cell.normal)));
    const cosine = ref.reduce((sum, val, k) => sum + val * gpu[k], 0);
    result.normalAngle += weight * Math.acos(Math.max(-1, Math.min(1, cosine))) * 180 / Math.PI;
  }
  if (!result.weight) throw Error('No common UV cells for ' + material);
  for (const field of ['color', 'albedo', 'visibility']) result[field] = result[field].map(n => n / result.weight);
  result.normalAngle /= result.weight;
  return result;
}

function groundMetrics(fields) {
  const {width, height} = fields[0].info;
  const rows = {};
  const intersection = [0, 0], union = [0, 0];
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const i = 3 * (y * width + x);
      if (!fields.every(({data}) => [0, 3, -3, 3 * width, -3 * width]
        .every(d => data[i + d + 1] === 255 && data[i + d + 2] === 0))) continue;
      const v = fields.map(({data}) => data[i] / 255);
      const region = v[0] < 0.2 ? 'shade' : v[0] > 0.9 ? 'sun' : 'penumbra';
      for (const key of ['overall', region]) {
        const row = rows[key] ??= {pixels: 0, visibility: [0, 0, 0], error: [0, 0]};
        row.pixels++;
        v.forEach((n, j) => { row.visibility[j] += n; });
        for (let j = 0; j < 2; j++) row.error[j] += Math.abs(v[j + 1] - v[0]);
      }
      for (let j = 0; j < 2; j++) {
        intersection[j] += v[0] < 0.5 && v[j + 1] < 0.5;
        union[j] += v[0] < 0.5 || v[j + 1] < 0.5;
      }
    }
  }
  if (!rows.shade?.pixels || !rows.sun?.pixels) throw Error('Missing ground in light or shadow');
  for (const row of Object.values(rows)) {
    for (const key of ['visibility', 'error']) row[key] = row[key].map(n => n / row.pixels);
  }
  return {...rows, shadowIoU: intersection.map((n, j) => n / union[j])};
}

const [uv, albedo, normal, visibility, color, ground] = await Promise.all([
  panels('uv', 2), panels('albedo', 2), panels('normal', 2), panels('visibility', 3), panels('worker', 3), panels('ground-visibility', 3),
]);
const maps = color.map((image, i) => {
  const backend = Math.min(i, 1);
  return atlasCells(uv[backend], albedo[backend], normal[backend], visibility[i], image);
});
console.log(JSON.stringify({order: ['WebGL', 'WebGPU before', 'WebGPU after'],
  head: compareCells(maps, 241), body: compareCells(maps, 217), ground: groundMetrics(ground)}, null, 2));
