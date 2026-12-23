// Offline test oracle: execute the bundled production animalPose against real save rows.
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const {createRequire} = require('node:module');
if (process.argv.length !== 4) throw Error('Usage: node campaign-reference.cjs <rootWeb> <outputJson>');
const root = fs.realpathSync(process.argv[2]);
const destination = path.resolve(process.argv[3]);
const rootRequire = createRequire(path.join(root, 'package.json'));
const esbuild = rootRequire('esbuild');
const built = esbuild.buildSync({
  stdin: {contents: "export {animalPose} from './src/rendering/animal-actions.js';", resolveDir: root},
  absWorkingDir: root, write: false, metafile: true, bundle: true, platform: 'node', format: 'cjs',
  define: {'import.meta.env': '{}'},
});
const mod = {exports: {}};
new Function('module', 'exports', 'require', built.outputFiles[0].text)(mod, mod.exports, rootRequire);
const {animalPose} = mod.exports;
if (typeof animalPose !== 'function') throw Error('animalPose export missing');
const names = [
  'sabana712-blessed-millet', 'sabana712-d1-native-active-raid',
  'sabana712-d9-native-stalled-raid', 'manglares-123-d10-raid-state',
];
const inputs = names.map(name => path.join(root, 'tests', 'fixtures', name + '.json.gz'));
const output = inputs.map((file, i) => {
  const state = JSON.parse(zlib.gunzipSync(fs.readFileSync(file)).toString('utf8'));
  if (!Number.isFinite(state.elapsed)) throw Error('Missing elapsed: ' + file);
  const animals = state.raid?.animals ?? [];
  if (!Array.isArray(animals) || !animals.length) throw Error('Invalid raid animals: ' + file);
  return {
    source: names[i],
    elapsed: state.elapsed,
    rows: animals.map(animal => ({
      animal,
      pose: animal.status === 'gone' || animal.magicDown ? null : animalPose(animal, state.elapsed),
    })),
  };
});
fs.mkdirSync(path.dirname(destination), {recursive: true});
fs.writeFileSync(destination, JSON.stringify(output));
// Ninja/GCC-style depfile; retain all bundled inputs plus exact fixture paths.
const escape = s => path.resolve(s).replace(/\\/g, '/').replace(/\$/g, () => '$').replace(/ /g, '\\ ').replace(/#/g, '\\#').replace(/:/g, '\\:');
const dependencies = new Set([__filename, ...inputs]);
for (const name of Object.keys(built.metafile.inputs))
  if (!name.startsWith('<')) dependencies.add(path.resolve(root, name));
fs.writeFileSync(destination + '.d', escape(destination) + ': ' + [...dependencies].map(escape).join(' ') + '\n');
