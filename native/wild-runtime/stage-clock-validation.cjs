'use strict';
// A fresh local test application. Copy executables and share only read-only assets.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const [exe, runtime, engine, output, source, revision, music] = process.argv.slice(2);
if (![exe,runtime,engine,output,source,music].every(p => p && path.isAbsolute(p)) ||
    !/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(revision || ''))
  throw Error('Expected absolute build paths and a full native revision');
const canonical = fs.realpathSync;
const stage = path.join(canonical(path.dirname(output)),path.basename(output));
for (const root of [runtime,engine,source,music]) {
  const relative = path.relative(canonical(root),stage);
  if (!relative || !(relative.startsWith('..'+path.sep) || path.isAbsolute(relative)))
    throw Error('Stage overlaps existing inputs');
}
if (fs.readFileSync(path.join(source,'revision.txt'),'utf8').trim() !== revision)
  throw Error('Source revision mismatch');
const report = JSON.parse(fs.readFileSync(path.join(engine,'campaign.provenance.json'),'utf8'));
if (canonical(report.sourceRoot) !== canonical(source)) throw Error('Unexpected rules directory');
const hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
for (const [file,expected] of [
  [path.join(engine,'campaign.cjs'),report.bundleSha256],
  [path.join(engine,'spatial-savanna.wasm'),report.wasmSha256],
  [path.join(source,'src/world/wild-engine/spatial-savanna.wasm'),report.wasmSha256],
  [path.join(source,'src/simulation/game.js'),report.gameSha256],
  [path.join(source,'src/simulation/simulation-authority.js'),report.authoritySha256],
  [path.join(source,'package-lock.json'),report.lockSha256]
]) if (hash(file) !== expected) throw Error('Changed validation input '+file);

function linkAsset(from,to) {
  const stat = fs.lstatSync(from);
  if (stat.isSymbolicLink()) throw Error('Linked directory or file '+from);
  if (stat.isFile()) return fs.linkSync(from,to);
  if (!stat.isDirectory()) throw Error('Unsupported asset '+from);
  fs.mkdirSync(to);
  for (const name of fs.readdirSync(from)) linkAsset(path.join(from,name),path.join(to,name));
}
fs.mkdirSync(stage); // Never reuse an earlier stage or a player's profile.
fs.mkdirSync(path.join(stage,'private-profile'));
for (const name of ['ambient','defense','licenses','loading','media','tutorial','world',
                    'wild-labs.wgl','wild-menu.wgn','wild-ui.wgu'])
  linkAsset(path.join(runtime,name),path.join(stage,name));
linkAsset(music,path.join(stage,'gameplay-music'));
fs.copyFileSync(path.join(runtime,'SDL3.dll'),path.join(stage,'SDL3.dll'));
fs.copyFileSync(exe,path.join(stage,'wild-clock-validation.exe'));
fs.cpSync(engine,path.join(stage,'engine'),{recursive:true});
const marker = {revision,profile:'private-profile',exeSha256:hash(exe),
  bundleSha256:report.bundleSha256,wasmSha256:report.wasmSha256,
  nodeSha256:hash(path.join(stage,'engine/node.exe'))};
fs.writeFileSync(path.join(stage,'validation-stage.json'),JSON.stringify(marker,null,2)+'\n',{flag:'wx'});
console.log('Prepared isolated clock validation at '+stage);
