'use strict';
const fs = require('node:fs'), path = require('node:path');
const assert = require('node:assert/strict');
const {execFileSync} = require('node:child_process');
const {pack} = require('./pack.cjs');
const {planner, readMember} = require('./stage.cjs');
const root = fs.mkdtempSync(path.join(process.cwd(), 'wrs-test-'));
try {
  const stage = path.join(root, 'stage');
  const plan = planner(root, stage);
  const names = ['world/actors/lion.wga','motion-packs/lion.wgm2','motion-packs/lion.recovery.wgs1',
    'world/biome0.wgl','world/geometry/biome0.wvg','world/village0.wgl','world/geometry/village0.wvg',
    'media/audio/07-en.opus','media/images/07-0.png','media/guides/07.png',
    'media/images/06-0.png','media/audio/10-es.wav','media/guides/05.png','media/guides/50.png',
    'tutorial/story--es.opus','media/menu.opus','media/click.opus','loading/garden.opus',
    'defense/alert.opus','ambient/wind.opus','gameplay-music/audio/A/WG_01_fundacion.opus',
    'gameplay-music/audio/B/WG_01_fundacion.opus'];
  for (const [i,name] of names.entries()) {
    const file = path.join(root, name);
    fs.mkdirSync(path.dirname(file), {recursive:true});
    fs.writeFileSync(file, Buffer.alloc(i === 0 ? 1 : i*8193, i));
    assert(!plan.include(file));
  }
  const groups = plan.finish();
  assert.equal(groups.size, 13);
  assert.equal(groups.get('media/audio.wrs').length, 2);
  assert.equal(groups.get('gameplay-music/audio/B.wrs').length, 1);
  const scoreFile = path.join(root, 'gameplay-music/a.wrs');
  pack(scoreFile, [{file:path.join(root, 'media/menu.opus'), name:'s0-000.opus'}]);
  assert(plan.include(scoreFile));
  assert.throws(() => plan.include(path.join(root, 'world/actors/unexpected.wrs')));
  assert.equal(groups.get('media/act02.wrs').length, 5);
  assert.equal(groups.get('media/act10.wrs').length, 1);
  const archive = 'world/actors/lion.wrs', file = path.join(stage, archive);
  const bytes = fs.readFileSync(file);
  const other = path.join(stage, 'again.wrs');
  pack(other, groups.get(archive).slice().reverse());
  assert.deepEqual(fs.readFileSync(other), bytes);
  assert.throws(() => pack(other, [{file,name:'a'}]));
  for (const name of ['../foo', '/root', 'a\\b', 'A', 'x'.repeat(128)])
    assert.throws(() => pack(other + 'x', [{file, name:'a'}, {file, name}]));
  const cases = [
    b => b.subarray(0, b.length-1),
    b => { b[0] = 0; },
    b => { b.writeUInt32LE(65536, 4); },
    b => { b.writeUInt32LE(0xffffffff, 8); },
    b => { b.writeBigUInt64LE(0n, 24); },
    b => { b.writeBigUInt64LE(2n**64n-1n, 32); },
    b => { b[41] = 47; },
    b => { b.writeBigUInt64LE(b.readBigUInt64LE(24), 41+b[40]); }
  ];
  for (const [i,change] of cases.entries()) {
    const name = 'broken'+i+'.wrs', target = path.join(stage, name);
    const copy = Buffer.from(bytes);
    fs.writeFileSync(target, change(copy) || copy);
    assert.throws(() => readMember(target, 'lion.wga'));
    names.push('!'+name);
  }
  const list = path.join(root, 'members.txt');
  fs.writeFileSync(list, names.join('\n')+'\n');
  execFileSync(process.argv[2], [root, stage, list], {stdio:'inherit'});
} finally { fs.rmSync(root, {recursive:true, force:true}); }
