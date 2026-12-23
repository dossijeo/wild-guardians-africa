// Offline generator: preserve the exact authored ragdoll link specifications.
import {realpathSync, writeFileSync} from 'node:fs';
import {join, resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
if (process.argv.length !== 4) throw Error('Usage: node export-ragdoll.mjs <web-root> <header-path>');
const root = realpathSync(process.argv[2]),
  output = resolve(process.argv[3]);
const {RAGDOLL_LINKS: links} = await import(
  pathToFileURL(join(root, 'src/simulation/beast-ragdoll.js')).href
);
if (!Array.isArray(links) || links.length !== 14) throw Error('Expected 14 ragdoll links');
const names = new Set();
function literal(x) {
  if (typeof x !== 'number' || !Number.isFinite(x)) throw Error('Invalid link value');
  let text = x.toString();
  if (!/[.eE]/.test(text)) text += '.0';
  return text;
}
const rows = links.map((link, i) => {
  if (!Array.isArray(link) || link.length !== 7) throw Error('Invalid link');
  const [bone, tip, parent, radius, axis, low, high] = link;
  if (
    typeof bone !== 'string' ||
    !/^[A-Za-z0-9_]+$/.test(bone) ||
    names.has(bone) ||
    typeof tip !== 'string' ||
    !/^[A-Za-z0-9_]+$/.test(tip) ||
    !Number.isInteger(parent) ||
    parent < -1 ||
    parent >= i ||
    typeof radius !== 'number' ||
    radius <= 0 ||
    !['x', 'y', 'z'].includes(axis) ||
    !Number.isFinite(low) ||
    !Number.isFinite(high) ||
    low > high
  )
    throw Error('Invalid link ' + i);
  names.add(bone);
  return `  LinkSpec{"${bone}", "${tip}", ${parent}, ${literal(radius)}, '${axis}', ${literal(low)}, ${literal(high)}}`;
});
writeFileSync(
  output,
  `#pragma once\n#include "ragdoll.h"\nnamespace wild::physics {\ninline constexpr LinkSpecs ragdollSpecs{{\n${rows.join(',\n')}\n}};\n} // namespace wild::physics\n`,
);
