// Offline generator; place beside walk.h in animation/.
import {readFileSync, writeFileSync, realpathSync} from 'node:fs';
import {join, resolve} from 'node:path';
import {createRequire} from 'node:module';
import {openPhysicsAsset} from '../actors/index.mjs';
import {prepareHoofData} from '../actors/physics-walk-hooves.mjs';
if (process.argv.length !== 4) throw Error('Usage: node export-walk.mjs <web-root> <output-file>');
const root = realpathSync(process.argv[2]),
  output = resolve(process.argv[3]),
  requireRoot = createRequire(join(root, 'package.json')),
  decoder = requireRoot('meshoptimizer/decoder.cjs');
async function read(id) {
  return openPhysicsAsset(
    readFileSync(join(root, 'public/content/character-preview', id, 'preview.glb')),
    decoder,
  );
}
const hog = await read('warthog'),
  lion = await read('lion'),
  feet = prepareHoofData(hog);
if (feet.length !== 2) throw Error('Expected two hooves');
const spine = lion.skeleton.order.findIndex((id) => lion.skeleton.nodes[id].name === 'Spine1');
if (spine < 0) throw Error('Lion Spine1 missing');
function n(value) {
  if (!Number.isFinite(value)) throw Error('Invalid hoof value');
  return Object.is(value, -0) ? '0.0' : Number(value).toPrecision(17);
}
const entries = feet.map((foot) => {
  const index = hog.skeleton.order.indexOf(foot.id);
  if (index < 0 || foot.anchor.length !== 3 || foot.normal.length !== 3) throw Error('Invalid hoof node');
  return `  Hoof{${index}, {${Array.from(foot.anchor, n).join(', ')}}, {${Array.from(foot.normal, n).join(', ')}}}`;
});
const text = `#pragma once\n#include "walk.h"\n#include <array>\n#include <cstddef>\nnamespace wild::animation {\ninline constexpr std::array<Hoof, 2> warthogFeet{{\n${entries.join(',\n')}\n}};\ninline constexpr std::size_t lionSpine = ${spine};\n} // namespace wild::animation\n`;
writeFileSync(output, text);
