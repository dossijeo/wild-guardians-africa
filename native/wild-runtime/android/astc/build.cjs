'use strict';
// A separate host process keeps the Android texture choice out of desktop builds.
const path = require('node:path');
const {execFileSync} = require('node:child_process');

if (process.argv.length !== 7) throw Error(
    'Usage: node astc/build.cjs <asset-root> <WRS game> <new work directory> <encoder> <Arm license>');
const [assets, game, work, exe, license] = process.argv.slice(2).map(p => path.resolve(p));
const runtime = path.resolve(__dirname, '../..');
const output = path.join(work, 'mobile');
const env = {...process.env, WILD_ANDROID_ASTC:exe, WILD_ANDROID_ASTC_CACHE:path.join(work, 'astc-cache')};
function run(script, ...args) {
  execFileSync(process.execPath, [path.join(runtime, script), ...args],
               {env, stdio: 'inherit', windowsHide: true});
}
run('convert-actors.cjs', assets, path.join(output, 'actors'));
// WGF binds the entire model, including its platform-specific texture payload.
run('convert-guardian-face.cjs', assets, path.join(output, 'actors/guardian.wga'),
    path.join(output, 'actors/guardian.wgf'));
run('android/astc/guardian-test.mjs', path.join(output, 'actors'), path.join(game, 'tutorial'));
run('convert-world.cjs', assets, output);
run('convert-villages.cjs', assets, output);
run('android/astc/stage.cjs', assets, game, output, path.join(work, 'assets'), license);
