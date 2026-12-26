'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {spawnSync} = require('node:child_process');
const [dir, build, packs, file, reference] = process.argv.slice(2);
if (!reference)
  throw Error('usage: guide-test.cjs <experimental> <wasm-build> <packs> <snapshot.json> <control>');
const snapshot = fs.readFileSync(file, 'utf8');
const env = {
  ...process.env,
  WG_CAMPAIGN_PHYSICS: path.resolve(build),
  WG_MOTION_PACKS: path.resolve(packs)
};
function run(engine, commands) {
  const result = spawnSync(process.execPath, [path.resolve(engine, 'campaign.cjs')], {
    env,
    input: commands.map(x => JSON.stringify(x) + '\n').join(''),
    encoding: 'utf8',
    timeout: 90000,
    maxBuffer: 32 << 20
  });
  if (result.error) throw result.error;
  if (result.stderr) process.stderr.write(result.stderr.slice(-1200));
  const replies = result.stdout.trim().split('\n').filter(Boolean).map(JSON.parse);
  if (result.status !== 0 || replies.length !== commands.length)
    throw Error(
        'host failed after ' + replies.length + ' replies: ' + (replies.at(-1)?.error ?? result.status));
  for (const [i, r] of replies.entries()) {
    assert(!r.error && !r.localPhysics && Array.isArray(r.palettes) && !r.palettes.length);
    assert.equal(r.impactOwners.session, replies[0].impactOwners.session);
    assert.equal(r.impactOwners.seq, i + 1);
    assert(r.tutorial && typeof r.tutorial === 'object');
  }
  return replies;
}
for (const language of ['es', 'en']) {
  const start = {
    action: 'start',
    snapshot,
    nativeAnimals: 1,
    traceImpact: 1,
    impactMetadataOnly: 1,
    tutorial: {enabled: true, seen: [], language}
  };
  const commands = [
    start, {action: 'tutorialUpdate'}, {action: 'tutorialPresent'},
    {action: 'tutorialGuide', toolKind: 'center'}, {action: 'tutorialGuide', toolKind: 'plant'}
  ];
  const actual = run(dir, commands), expected = run(reference, commands);
  for (let i = 0; i < commands.length; i++) {
    for (const key of ['day', 'elapsed', 'money', 'note', 'pauses', 'result', 'tutorial'])
      assert.deepEqual(actual[i][key], expected[i][key], `${language} ${commands[i].action} ${key}`);
    if (commands[i].action === 'tutorialGuide') {
      assert(actual[i].guide && expected[i].guide);
      for (const key of ['toolKind', 'target', 'rejection'])
        assert.deepEqual(actual[i].guide[key], expected[i].guide[key], `${language} guide ${key}`);
    }
  }
  console.log(language, 'tutorial and guide protocol matched', commands.length, 'replies');
}

// Use the same published opening as Profile::prepareStart(0,0,true).
const sites = fs.readFileSync(path.join(path.dirname(file), 'generated/world-sites.h'), 'utf8');
const first = sites.split(')WG",', 1)[0].split('R"WG(').slice(1).join('').replace(/\)WG"\s*/g, '');
const opening = JSON.parse(first);
assert.equal(opening.day, 1);
assert.equal(opening.elapsed, 0);
const names = new Set();
for (const language of ['es', 'en']) {
  const commands = [
    {
      action: 'start',
      snapshot: JSON.stringify(opening),
      nativeAnimals: 1,
      traceImpact: 1,
      impactMetadataOnly: 1,
      tutorial: {enabled: true, seen: [], language}
    },
    {action: 'tutorialDismiss', messageId: 'basic.introduction'},
    {action: 'tutorialGuide', toolKind: 'center'},
    {action: 'recommended'},
    {action: 'tutorialGuide', toolKind: 'plant'},
  ];
  const sample = run(reference, commands);
  assert.equal(sample[2].guide.target?.target, 'center-site');
  assert.equal(sample[4].guide.target?.target, 'plant-site');
  const [x, , z] = sample[4].guide.target.position;
  commands.push(
      {action: 'plant', x, z, crop: 0}, {action: 'hire', crew: [1, 1, 1, 1]},
      {action: 'tutorialDismiss', messageId: 'basic.work'});
  for (let i = 1; i <= 36; ++i) commands.push({action: 'advance', seconds: .25, requestId: i});
  const actual = run(dir, commands), control = run(reference, commands);
  assert.equal(actual[0].tutorial.presentation.id, 'basic.introduction');
  names.add(actual[0].tutorial.presentation.text);
  assert.equal(actual[5].tutorial.hiringNarration.id, 'basic.hiring');
  assert.equal(actual[6].workers, 4);
  assert.equal(actual[6].tutorial.presentation.id, 'basic.work');
  const profiles = new Set();
  for (const [i, r] of actual.entries()) {
    for (const key
             of ['day', 'elapsed', 'money', 'note', 'pauses', 'tutorial', 'guide', 'advanceAck',
                 'advanceUnconfirmed', 'placed', 'actors'])
      assert.deepEqual(r[key], control[i][key], language + ' ' + commands[i].action + ' ' + key + ' at ' + i);
    for (const actor of r.actors) profiles.add(actor[1]);
  }
  assert.equal(profiles.size, 4);
  assert(actual.at(-1).elapsed > 0);
  console.log(
      language, 'fresh tutorial', actual.length, 'replies, profiles', [...profiles], actual.at(-1).elapsed);
}
assert.equal(names.size, 2);
