'use strict';
const fs = require('node:fs'), path = require('node:path'), os = require('node:os'),
      crypto = require('node:crypto');
const test = require('node:test'), assert = require('node:assert/strict');
const {prune} = require('./validation-cache.cjs');
const join = path.join, digest = crypto.createHash('sha256').update('binary').digest('hex');
function setup(t) {
  const tmp = fs.mkdtempSync(join(os.tmpdir(), 'wild-stage-test-'));
  t.after(() => fs.rmSync(tmp, {recursive: true, force: true}));
  const root = join(tmp, '.cache', 'sdl3-phase3');
  fs.mkdirSync(join(root, 'menu4', 'bin', 'Release', 'engine'), {recursive: true});
  function stage(n, engine = 'nodeSha256', age = 24 - n) {
    const dir = join(root, 'SDL10' + n + 'a');
    fs.mkdirSync(join(dir, 'private-profile'), {recursive: true});
    fs.mkdirSync(join(dir, 'engine'));
    const stamp = Date.now() / 1000 - 3600 * age;
    function put(key, data) {
      const f = join(dir, key);
      fs.writeFileSync(f, data);
      fs.utimesSync(f, stamp - 1, stamp - 1);
    }
    put('wild-campaign-app.exe', 'binary');
    put(engine === 'nodeSha256' ? 'engine/node.exe' : 'mini_racer.dll', 'binary');
    put('engine/spatial-savanna.wasm', 'binary');
    put('validation-stage.json', JSON.stringify({
      profile: 'private-profile',
      [engine]: digest,
      exeSha256: digest,
      engine: {version: 1, files: [{path: 'spatial-savanna.wasm', sha256: digest, size: 6}]}
    }));
    return dir;
  }
  for (const n of [6, 7, 8, 9]) stage(n);
  return {stage, tmp, root};
}
test('preview, newest three, last engine, age, pin and repeat', t => {
  const {tmp, stage, root} = setup(t);
  stage(1, 'v8LibrarySha256');
  fs.writeFileSync(join(stage(2), '.keep'), '');
  assert.deepEqual(prune(tmp), [{
                     stage: 'SDL106a',
                     files: 4,
                     logicalBytes: fs.statSync(join(root, 'SDL106a', 'validation-stage.json')).size + 18,
                     applied: false
                   }]);
  assert.equal(prune(tmp, true)[0].applied, true);
  assert(!fs.existsSync(join(root, 'SDL106a')));
  assert.deepEqual(prune(tmp, true), []);
  const fresh = stage(0, 'nodeSha256', 1);
  assert.deepEqual(prune(tmp, true).map(x => x.stage), ['SDL107a']);
  assert(fs.existsSync(fresh));
});
test('profiles, changed files, links and foreign trees stay untouched', t => {
  const {tmp, stage, root} = setup(t);
  fs.writeFileSync(join(stage(0), 'private-profile', 'save.json'), 'saved');
  fs.writeFileSync(join(stage(1), 'mine.txt'), 'keep');
  const target = join(root, 'menu4');
  fs.symlinkSync(target, join(stage(2), 'shortcut'), 'junction');
  fs.writeFileSync(join(stage(3), 'wild-campaign-app.exe'), 'changed');
  fs.mkdirSync(join(root, 'SDL200x'));
  const logs = prune(tmp, true);
  assert.equal(logs.filter(x => x.skip).length, 4);
  assert.equal(fs.readFileSync(join(root, 'SDL100a', 'private-profile', 'save.json'), 'utf8'), 'saved');
  assert(fs.existsSync(join(root, 'SDL200x')));
  assert(fs.existsSync(target));
});
