// Produce the real serializable pre-bootstrap state, not a second balance table.
const fs = require('node:fs');
const path = require('node:path');
const [root, dest] = process.argv.slice(2);
const esbuild = require(path.join(root, 'node_modules/esbuild'));
const build = esbuild.buildSync({
  stdin: { contents: "export {newGame, BIOMES, CULTURES} from './src/simulation/game.js'; export {serialize} from './src/persistence/snapshots.js';", resolveDir: root },
  write: false, metafile: true, bundle: true, platform: 'node', format: 'cjs',
  absWorkingDir: root, define: { 'import.meta.env': '{}' }
});
const api = {};
new Function('module','exports',build.outputFiles[0].text)(api,{});
const {newGame, serialize, BIOMES, CULTURES} = api.exports;
const selector = JSON.parse(fs.readFileSync(path.join(root, 'public/content/selector.json')));
const assert = require('node:assert/strict');
assert.deepEqual(selector.biomes.map(b=>b.id), BIOMES);
assert.deepEqual(selector.cultures.map(b=>b.id), CULTURES);
const states = BIOMES.map(biome=>CULTURES.map(culture=>{
  const fresh = seed=>JSON.parse(serialize(newGame({biome,culture,seed,slotId:'native'})));
  const base=fresh(1);
  for (const seed of [0,4294967300,1797673238643]) {
    assert.deepEqual(fresh(seed), {...base,seed:String(seed),rng:(seed>>>0)||918271});
  }
  return base;
}));
fs.mkdirSync(path.dirname(dest), {recursive:true});
fs.writeFileSync(dest, '#pragma once\nstatic constexpr char campaignTemplates[] = R"WG(' + JSON.stringify(states).match(/.{1,4096}/g).join(')WG"\nR"WG(') + ')WG";\n');
const escape = s=>s.replaceAll('\\','/').replaceAll(' ','\\ ');
fs.writeFileSync(dest+'.d', escape(dest)+': '+Object.keys(build.metafile.inputs)
  .filter(s=>!s.startsWith('<')).map(s=>escape(path.resolve(root,s))).join(' ')+'\n');
