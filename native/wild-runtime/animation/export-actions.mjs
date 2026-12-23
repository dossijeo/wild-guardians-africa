// Offline, lossless-double duration table from the canonical animal metadata.
import {readFileSync, writeFileSync, realpathSync} from 'node:fs';
import {join, resolve} from 'node:path';
if (process.argv.length !== 4) throw Error('Usage: node export-actions.mjs <web-root> <header-path>');
const root = realpathSync(process.argv[2]),
  output = resolve(process.argv[3]),
  text = readFileSync(join(root, 'public/content/animal-actions.json'), 'utf8');
const source = JSON.parse(text);
// JSON.parse accepts repeated keys. On syntactically valid JSON, inspect only
// object boundaries and quoted tokens to reject duplicates, including escapes.
const stack = [];
for (const [token, string, colon] of text.matchAll(/("(?:[^"\\]|\\.)*")(\s*:)?|[{}]/g)) {
  if (token === '{') stack.push(new Set());
  else if (token === '}') stack.pop();
  else if (colon) {
    const key = JSON.parse(string),
      keys = stack.at(-1);
    if (keys.has(key)) throw Error('Duplicate JSON key: ' + key);
    keys.add(key);
  }
}
if (source.schema !== 'wg-animal-actions/1' || !source.animals) throw Error('Invalid animal action metadata');
const species = ['warthog', 'hyena', 'buffalo', 'lion', 'rhino'],
  rows = [];
for (const id of species) {
  const clips = source.animals[id]?.clips;
  if (!clips || typeof clips !== 'object' || Array.isArray(clips)) throw Error('Missing clips: ' + id);
  const names = new Set();
  for (const [name, clip] of Object.entries(clips)) {
    if (!/^[A-Za-z0-9_]+$/.test(name) || names.has(name)) throw Error('Invalid clip name: ' + name);
    names.add(name);
    const duration = clip?.duration;
    if (typeof duration !== 'number' || !Number.isFinite(duration) || duration <= 0)
      throw Error('Invalid duration: ' + id + '/' + name);
    let literal = duration.toString();
    if (!/[.eE]/.test(literal)) literal += '.0';
    rows.push(`  if (species == "${id}" && clip == "${name}") return ${literal};`);
  }
  if (!names.has('Running') || !names.has('Walking')) throw Error('Missing locomotion: ' + id);
}
const header = `#pragma once\n#include <string_view>\nnamespace wild::animation {\ninline constexpr double actionDuration(std::string_view species, std::string_view clip) noexcept {\n${rows.join('\n')}\n  return 0.0;\n}\n} // namespace wild::animation\n`;
writeFileSync(output, header);
