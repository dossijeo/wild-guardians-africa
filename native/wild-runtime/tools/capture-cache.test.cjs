'use strict';
const fs = require('node:fs'), {join} = require('node:path'), os = require('node:os');
const {test} = require('node:test'), assert = require('node:assert/strict');
const {register, pruneReviewed} = require('./capture-cache.cjs');
const sha = 'a'.repeat(40);
function setup(t) {
  const tmp = fs.mkdtempSync(join(os.tmpdir(), 'wild-capture-'));
  t.after(() => fs.rmSync(tmp, {recursive: true, force: true}));
  const root = join(tmp, '.cache', 'sdl3-phase3');
  fs.mkdirSync(root, {recursive: true});
  function put(name) {
    const file = join(root, name);
    fs.mkdirSync(require('node:path').dirname(file), {recursive: true});
    fs.writeFileSync(file, Buffer.from('89504e470d0a1a0a0123', 'hex'));
    return file;
  }
  function batch(n) {
    const file = put('preview' + n + 'h.png.day.png');
    put('world' + n + 'a/biome0-day.png');
    assert.equal(register(tmp, n, sha, ['preview' + n + 'h', 'world' + n + 'a']), 2);
    return file;
  }
  return {tmp, root, put, batch};
}
test('only reviewed PNGs expire after two newer reviewed batches', t => {
  const {tmp, put, batch} = setup(t);
  const a = batch(260), b = batch(261);
  const failed = put('preview260e.png'), note = put('world260a/notes.txt');
  assert.deepEqual(pruneReviewed(tmp, true), []);
  const c = batch(262);
  assert.equal(pruneReviewed(tmp)[0].files, 2);
  assert.ok(fs.existsSync(a));
  assert.equal(pruneReviewed(tmp, true)[0].files, 2);
  assert.ok(!fs.existsSync(a));
  for (const f of [b, c, failed, note]) assert.ok(fs.existsSync(f));
  assert.deepEqual(pruneReviewed(tmp, true), []);
});
test('world series include face and sky but exclude custom evidence', t => {
  const {tmp, put} = setup(t);
  for (const name of ['face-EN_01', 'sky-day', 'issue', 'biome9-yaw']) put('packed265c/' + name + '.png');
  assert.equal(register(tmp, 265, sha, ['packed265c']), 2);
});
test('pins, links, changes and missing runs are safe', t => {
  const {tmp, root, put, batch} = setup(t);
  const a = batch(260), b = batch(261);
  batch(262);
  batch(263);
  put('world260a/.keep');
  put('preview260h.keep');
  fs.appendFileSync(b, 'changed');
  fs.linkSync(join(root, 'world261a/biome0-day.png'), join(root, 'linked.png'));
  assert.deepEqual(pruneReviewed(tmp, true).map(x => x.held), [2, 2]);
  assert.ok(fs.existsSync(a) && fs.existsSync(b));
  assert.throws(() => register(tmp, 264, sha, ['preview264h']));
  assert.throws(() => register(tmp, 264, sha, ['../preview264h']));
});
test('tampered receipt cannot expire a file outside the batch', t => {
  const {tmp, root, batch} = setup(t);
  const a = batch(260);
  batch(261);
  batch(262);
  const file = join(root, '.reviewed-260.json');
  const data = JSON.parse(fs.readFileSync(file));
  data.files[1].name = 'world260a/../biome0-day.png';
  fs.writeFileSync(file, JSON.stringify(data));
  assert.throws(() => pruneReviewed(tmp, true));
  assert.ok(fs.existsSync(a));
});
