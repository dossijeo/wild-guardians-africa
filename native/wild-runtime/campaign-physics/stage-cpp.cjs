'use strict';
// A separate Windows validation tree. Only SDL, the game and its data belong here.
const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto');
const {checkAssets, checkBinary, copyRuntime} = require('./preflight-embedded.cjs');
const {planner} = require('../resources/stage.cjs');

const args = process.argv.slice(2);
if (args.length !== 3 || args.some(arg => !arg.trim()))
  throw Error('usage: stage-cpp.cjs <app> <runtime> <new-directory>');
const [app, assets, output] = args.map(p => path.resolve(p));
const inside = path.relative(assets, output);
if (!path.isAbsolute(inside) && inside !== '..' && !inside.startsWith('..' + path.sep))
  throw Error('Output inside runtime');
const inventory = checkAssets(assets);
for (const binary of [app, path.join(assets, 'SDL3.dll')]) {
  const {imports, delayImports} = checkBinary(binary);
  if ([...imports, ...delayImports].some(name => /^(mini_racer|v8(?:_.*)?)\.dll$/i.test(name)))
    throw Error('Unexpected V8 dependency in ' + binary);
}
fs.mkdirSync(output);
copyRuntime(assets, output, planner(assets, output));
const exe = path.join(output, 'wild-campaign-cpp.exe');
fs.copyFileSync(app, exe, fs.constants.COPYFILE_EXCL);
for (const file of fs.readdirSync(output, {recursive: true})) {
  if (/\.(?:wasm|[mc]?js|node)$/i.test(file) ||
      (/\.(exe|dll)$/i.test(file) && file !== 'wild-campaign-cpp.exe' && file !== 'SDL3.dll'))
    throw Error('Unexpected executable in native package: ' + file);
}
const receipt = {
  profile: 'private-profile',
  host: 'NativeSession',
  exeSha256: crypto.createHash('sha256').update(fs.readFileSync(exe)).digest('hex')
};
fs.mkdirSync(path.join(output, receipt.profile));
fs.writeFileSync(path.join(output, 'validation-stage.json'), JSON.stringify(receipt, null, 2) + '\n', {flag: 'wx'});
console.log('Native C++ campaign', output, receipt, inventory);
