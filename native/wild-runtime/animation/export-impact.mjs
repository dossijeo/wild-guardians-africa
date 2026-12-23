// Offline generator: preserve the exact binary64 values from BALANCE.
import {realpathSync, writeFileSync} from 'node:fs';
import {join, resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
if (process.argv.length !== 4) throw Error('Usage: node export-impact.mjs <web-root> <header-path>');
const root = realpathSync(process.argv[2]),
  output = resolve(process.argv[3]);
const {BALANCE} = await import(pathToFileURL(join(root, 'src/simulation/balance.js')).href);
if (!Array.isArray(BALANCE?.spells)) throw Error('Missing BALANCE spells');
const attacks = BALANCE.spells.filter((spell) => spell?.id === 'attack');
if (attacks.length !== 1) throw Error('Expected exactly one attack spell');
const profiles = attacks[0].profiles;
if (!profiles || typeof profiles !== 'object' || Array.isArray(profiles))
  throw Error('Missing attack profiles');
const ids = ['warthog', 'hyena', 'buffalo', 'lion', 'rhino'];
function literal(value, label) {
  if (typeof value !== 'number' || !Number.isFinite(value)) throw Error('Invalid ' + label);
  let text = value.toString();
  if (!/[.eE]/.test(text)) text += '.0';
  return text;
}
const rows = ids.map((id) => {
  const p = profiles[id];
  if (!p || typeof p.mass !== 'number' || p.mass <= 0 || typeof p.reaction !== 'number')
    throw Error('Invalid attack profile: ' + id);
  return `  if (species == "${id}") return {${literal(p.mass, id + ' mass')}, ${literal(p.reaction, id + ' reaction')}};`;
});
const result = `#pragma once\n#include "impact.h"\n#include <string_view>\nnamespace wild::physics {\ninline constexpr ImpactProfile impactProfile(std::string_view species) noexcept {\n${rows.join('\n')}\n  return {0.0, 0.0};\n}\n} // namespace wild::physics\n`;
writeFileSync(output, result);
