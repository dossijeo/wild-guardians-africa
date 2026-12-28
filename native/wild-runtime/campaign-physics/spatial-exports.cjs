'use strict';
// Preserve the game's C exports in sparse checkouts too. Emscripten emits
// its own startup and stack helpers for each standalone module.
const fs = require('node:fs');
const [input, output] = process.argv.slice(2);
const runtime = new Set(['_initialize', '_emscripten_stack_restore', 'emscripten_stack_get_current']);
const names = WebAssembly.Module.exports(new WebAssembly.Module(fs.readFileSync(input)))
  .filter(e => e.kind === 'function' && !runtime.has(e.name)).map(e => '_' + e.name);
if (!names.includes('_spatial_walkable') || !names.includes('_setThrew')) throw Error('Invalid spatial ABI');
fs.writeFileSync(output, JSON.stringify(names));
