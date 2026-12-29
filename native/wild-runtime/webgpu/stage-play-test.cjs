'use strict';
const {test} = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'),
      path = require('node:path');
const {stage, stageRelease, graphicsNames, engineNames, models} = require('./stage-play.cjs');
const root =
    fs.mkdtempSync(path.join(process.env.WG_BETA_TMP || require('node:os').tmpdir(), 'wild-stage-test-'));
const resources = require('../campaign-physics/web-resources.cjs').resources;
function put(root, name, data = '') {
  let p = path.join(root, ...name.split('/'));
  fs.mkdirSync(path.dirname(p), {recursive: true});
  fs.writeFileSync(p, data)
}
test('closed whitelist, isolated assets, preflight and no overwrite', async () => {
  let g = path.join(root, 'graphics'), e = path.join(root, 'engine'), a = path.join(root, 'actors'),
      t = path.join(root, 'tutorial'), out = path.join(root, 'out');
  for (const n of graphicsNames) put(g, n);
  put(g, 'event-catalog.mjs', 'export const musicEnabled = false;');
  put(g, 'music/A/WG_01_fundacion.opus');
  put(g, 'play.html', 'PLAY');
  put(g, 'index.html', 'TEST');
  put(g, 'placed0.wgl');
  put(g, 'verify.cjs');
  put(g, 'raid-motion.json');
  put(g, 'effects/unlisted.opus');
  const clients = ['play.mjs', 'campaign-session.mjs', 'campaign-store.mjs', 'slot-menu.mjs'];
  for (const n of clients) put(g, n, fs.readFileSync(path.join(__dirname, n)));
  for (const n of engineNames) put(e, n);
  const entry = fs.readFileSync(path.resolve(__dirname, '../campaign-physics/native-worker.mjs'));
  put(e, 'campaign-worker.mjs', entry);
  put(e, 'wild-native-worker.wasm', Buffer.from('0061736d01000000', 'hex'));
  put(e, 'spatial-simd.wasm');
  put(e, 'wild-campaign-physics.mjs');
  for (const n of resources) put(e, 'motion-packs/' + n);
  put(e, 'campaign.cjs');
  for (const n of models) put(a, n + '.wga');
  put(a, 'guardian.wgf');
  put(a, 'other.wga');
  put(t, 'index.json', JSON.stringify({records: [{path: 'voice.opus'}, {path: 'voice.opus'}]}));
  for (const n of ['voice.opus', 'guardian-tracks.json', 'gestures.json', 'other.opus']) put(t, n);
  let env = {WILD_ACTOR_DIR: a, WILD_TUTORIAL_DIR: t};
  assert(graphicsNames.includes('opening.mjs'));
  assert(graphicsNames.includes('prop-stream.mjs'));
  assert(graphicsNames.includes('licenses/meshoptimizer.txt'));
  assert(graphicsNames.includes('intro.mp4'));
  // The whitelist fixture has empty WGA files. The release must reject
  // them before creating a partial output even with an actor override.
  await assert.rejects(stageRelease(g, e, out, resources, env), /WGA1: truncated header/);
  assert(!fs.existsSync(out));
  let count = stage(g, e, out, resources, env);
  assert(count > 100);
  assert.deepEqual(fs.readdirSync(path.join(out, 'engine')).sort(), [...engineNames, 'motion-packs'].sort());
  const stale = path.join(root, 'stale');
  put(e, 'campaign-worker.mjs', 'old');
  assert.throws(() => stage(g, e, stale, resources, env), /native campaign entry point/);
  assert(!fs.existsSync(stale));
  put(e, 'campaign-worker.mjs', entry);
  for (const n of clients) {
    put(g, n, 'old');
    assert.throws(() => stage(g, e, stale, resources, env), /native campaign entry point/);
    assert(!fs.existsSync(stale));
    put(g, n, fs.readFileSync(path.join(__dirname, n)));
  }
  assert.match(fs.readFileSync(path.join(out, 'licenses/bcdec.txt'), 'utf8'), /Sergii Kudlai/);
  assert.equal(fs.readdirSync(path.join(out, 'effects')).length, 31);
  assert(fs.existsSync(path.join(out, 'effects/farm_sow.opus')));
  assert(fs.existsSync(path.join(out, 'effects/spirit_power_activate.opus')));
  assert(!fs.existsSync(path.join(out, 'effects/unlisted.opus')));
  assert.equal(fs.readFileSync(path.join(out, 'index.html'), 'utf8'), 'PLAY');
  assert(fs.existsSync(path.join(out, 'opening.mjs')));
  assert(fs.existsSync(path.join(out, 'intro.mp4')));
  for (const name
           of ['verify.cjs', 'raid-motion.json', 'actors/other.wga', 'engine/campaign.cjs',
               'tutorial/other.opus'])
    assert.equal(fs.existsSync(path.join(out, name)), false);
  assert(fs.existsSync(path.join(out, 'tutorial/voice.opus')));
  assert.throws(() => stage(g, e, out, resources, env), /already exists/);
  assert.throws(() => stage(g, e, 'relative', resources, env), /absolute/);
  let bad = path.join(root, 'bad');
  assert(!fs.existsSync(path.join(out, 'music')));
  put(g, 'event-catalog.mjs', 'export const musicEnabled = true;');
  assert.throws(() => stage(g, e, bad, resources, env), /ENOENT/);
  assert(!fs.existsSync(bad));
  put(g, 'event-catalog.mjs', 'export const musicEnabled = true;\nexport const scoreEnabled = true;');
  const music = require('./stage-play.cjs').musicFiles(g);
  assert.equal(music.filter(n => n.endsWith('.opus')).length, 44);
  assert.deepEqual(music.filter(n => n.startsWith('score/')), ['score/index.json','score/a.wrs','score/b.wrs']);
  for (const n of music) put(g, n);
  put(g, 'score/a/s0.mp3');
  put(g, 'music/A/WG_01_fundacion.wav');
  const withMusic = path.join(root, 'with-music');
  assert.equal(stage(g, e, withMusic, resources, env), count + 47);
  for (const n of music) assert(fs.existsSync(path.join(withMusic, n)));
  assert(!fs.existsSync(path.join(withMusic, 'score/a/s0.mp3')));
  assert(!fs.existsSync(path.join(withMusic, 'music/A/WG_01_fundacion.wav')));
  put(g, 'event-catalog.mjs', 'export const musicEnabled = false;');
  put(g, 'wild-webgpu.js', '_wildProbe');
  assert.throws(() => stage(g, e, bad, resources, env), /WILD_WEB_PROBE=OFF/);
  assert.equal(fs.existsSync(bad), false);
  put(g, 'wild-webgpu.js');
  fs.unlinkSync(path.join(g, 'effects/ui_click.opus'));
  assert.throws(() => stage(g, e, bad, resources, env));
  assert.equal(fs.existsSync(bad), false);
  put(g, 'effects/ui_click.opus');
  fs.unlinkSync(path.join(g, 'intro.mp4'));
  assert.throws(() => stage(g, e, bad, resources, env));
  assert.equal(fs.existsSync(bad), false);
  put(g, 'intro.mp4');
  fs.unlinkSync(path.join(g, 'hud.mjs'));
  assert.throws(() => stage(g, e, bad, resources, env));
  assert.equal(fs.existsSync(bad), false);
  put(g, 'hud.mjs');
  fs.unlinkSync(path.join(g, 'prop-stream.mjs'));
  assert.throws(() => stage(g, e, bad, resources, env), /prop-stream/);
  assert(!fs.existsSync(bad));
  put(g, 'prop-stream.mjs');
  put(t, 'index.json', JSON.stringify({records: [{path: '../bad.opus'}]}));
  assert.throws(() => stage(g, e, bad, resources, env), /Invalid tutorial/);
  assert.equal(fs.existsSync(bad), false)
});
