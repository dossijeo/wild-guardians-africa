'use strict';
const fs = require('node:fs'), path = require('node:path');
const effects = fs.readFileSync(path.join(__dirname, '../event-cues.inc'), 'utf8').trim().split(/\r?\n/).map(line => {
  const cue = /^WILD_CUE\("([a-z_]+)", [123](?:, \.[0-9]+f)?\)$/.exec(line);
  if (!cue) throw Error('Invalid event cue ' + line);
  return 'effects/' + cue[1] + '.opus';
});
const field = fs.readFileSync(path.join(__dirname, '../field-sounds.inc'), 'utf8').trim().split(/\r?\n/).map(line => {
  const cue = /^WILD_FIELD_SOUND\("([a-z_]+)",/.exec(line);
  if (!cue) throw Error('Invalid field sound ' + line);
  return 'effects/' + cue[1] + '.opus';
});
const graphicsNames = [
  'score-audio.mjs',
  'score-window.mjs',
  'music-audio.mjs',
  'field-audio.mjs',
  ...field.filter(name => !effects.includes(name)),
  'event-audio.mjs',
  'event-catalog.mjs',
  ...effects,
  'play.mjs',
  'licenses/meshoptimizer.txt',
  'opening.mjs',
  'intro.mp4',
  'home.wgu',
  'hud.mjs',
  'prop-stream.mjs',
  'campaign-playback.mjs',
  'tutorial-input.mjs',
  'tutorial-voice.mjs',
  'guide-audio.mjs',
  'campaign-channel.mjs',
  'campaign-cinematic.mjs',
  'chapter-session.mjs',
  'campaign-session.mjs',
  'campaign-store.mjs',
  'menu-input.mjs',
  'slot-menu.mjs',
  'site-ids.mjs',
  'fresh-site.mjs',
  'selector.wgu',
  'actor-stream.mjs',
  'placement-stream.mjs',
  'hud.wgu',
  'sky-day.rgba',
  'sky-night.rgba',
  'water-slope.rgba',
  'environment-day.rgba',
  'environment-night.rgba',
  'wild-webgpu.js',
  'wild-webgpu.wasm',
  ...Array.from({length: 6}, (_, i) => 'props' + i + '.wgl'),
  ...Array.from({length: 6}, (_, i) => 'ground' + i + '.wgl'),
  ...Array.from({length: 6}, (_, i) => 'full-biome' + i + '.rgba'),
  ...Array.from({length: 5}, (_, i) => 'full-culture' + i + '.rgba')
];
for (let v = 0; v < 2; v++)
  for (let b = 0; b < 6; b++)
    for (let c = 0; c < 5; c++) graphicsNames.push(`site-${v}-${b}-${c}.json`);
const workers = ['youngMale', 'youngFemale', 'olderMale', 'olderFemale'];
const models = [
  ...workers, 'buffalo', 'hyena', 'lion', 'rhino', 'warthog',
  'guardian'
];
const engineNames = ['campaign-worker.mjs', 'wild-native-worker.mjs', 'wild-native-worker.wasm'];
function musicFiles(g) {
  const marker = fs.readFileSync(path.join(g, 'event-catalog.mjs'), 'utf8').split(/\r?\n/, 1)[0];
  if (marker === 'export const musicEnabled = false;') return [];
  if (marker !== 'export const musicEnabled = true;') throw Error('Invalid music catalog');
  const src = fs.readFileSync(path.join(__dirname, '../gameplay-music-selection.h'), 'utf8');
  const ids = new Set(src.match(/WG_\d\d_[a-z]+/g));
  if (ids.size !== 22) throw Error('Invalid cue count');
  const files = ['A', 'B'].flatMap(bank => [...ids].map(id => 'music/' + bank + '/' + id + '.opus'));
  if (/^export const scoreEnabled = true;$/m.test(fs.readFileSync(path.join(g, 'event-catalog.mjs'), 'utf8'))) {
    files.push('score/index.json');
    for (const bank of ['a','b'])
      files.push('score/'+bank+'.wrs');
  }
  return files;
}
// Use the production allowlist in the browser harness too. Otherwise the
// harness can silently serve modules that are missing from the release.
function addRuntimeFiles(add, g, e, a, t, resources, worker = e) {
  for (const n of graphicsNames) add(n, g, n);
  for (const n of musicFiles(g)) add(n, g, n);
  const pages = fs.readdirSync(g).filter(n => /^placed\d+\.wgl$/.test(n)).sort();
  if (!pages.length) throw Error('Missing placement packs');
  for (const n of pages) add(n, g, n);
  for (const n of models) add('actors/' + n + '.wga', a, n + '.wga');
  add('actors/guardian.wgf', a, 'guardian.wgf');
  if (worker) for (const n of engineNames) add('engine/' + n, worker, n);
  for (const n of resources) add('engine/motion-packs/' + n, e, 'motion-packs/' + n);
  if (!t) return;
  const indexFile = path.join(t, 'index.json');
  if (fs.lstatSync(indexFile).isSymbolicLink()) throw Error('Linked tutorial index');
  const index = JSON.parse(fs.readFileSync(indexFile, 'utf8'));
  if (!Array.isArray(index.records)) throw Error('Invalid tutorial index');
  const names = new Set(['index.json', 'guardian-tracks.json', 'gestures.json']);
  for (const row of index.records) {
    if (typeof row?.path !== 'string' || !/^[a-zA-Z0-9._-]+\.opus$/.test(row.path))
      throw Error('Invalid tutorial asset');
    names.add(row.path)
  }
  for (const n of names) add('tutorial/' + n, t, n);
}
// Only ship files consumed by the chapter player. The native directory also
// holds PCM duplicates, menu music, UI sounds and possibly stale layers.
function addChapterFiles(add, media, parseTimeline) {
  const timeline = path.join(media, 'timeline.wgm');
  const stat = fs.lstatSync(timeline);
  if (!stat.isFile() || stat.size > 1024*1024) throw Error('Invalid cinematic index');
  const scenes = parseTimeline(fs.readFileSync(timeline));
  const include = file => add('media/' + file, media, file);
  include('timeline.wgm');
  for (const {id, audio, layers} of scenes) {
    for (const {file} of audio) include(file);
    for (const {file} of layers) include(file);
    include('guides/' + id + '.png');
  }
}
// Keep the synchronous file-list harness independent of ESM on Node 20.
// The release entry point checks the worker and guardian banks before copying.
async function stageRelease(graphics, engine, dest, resources, env = process.env, emit) {
  const {verifyReleaseBanks} = await import('../actors/verify-release-banks.mjs');
  const {parseTimeline} = await import('./campaign-cinematic.mjs');
  return stage(graphics, engine, dest, resources, env, verifyReleaseBanks, parseTimeline, emit);
}
function stage(graphics, engine, dest, resources, env = process.env, verifyReleaseBanks, parseTimeline, emit) {
  if (!path.isAbsolute(dest)) throw Error('Destination must be absolute');
  const g = fs.realpathSync(graphics), e = fs.realpathSync(engine),
        worker = fs.realpathSync(env.WILD_NATIVE_WORKER || e),
        media = fs.realpathSync(env.WILD_MEDIA_DIR || path.join(e, 'media')),
        a = fs.realpathSync(env.WILD_ACTOR_DIR || path.join(g, 'actors')),
        t = fs.realpathSync(env.WILD_TUTORIAL_DIR || path.join(g, 'tutorial'));
  const out = path.join(fs.realpathSync(path.dirname(dest)), path.basename(dest));
  if (fs.existsSync(out)) throw Error('Destination already exists');
  for (const source of [g, e, a, t, worker, media]) {
    const rel = path.relative(source, out);
    if (!rel || (!path.isAbsolute(rel) && rel !== '..' && !rel.startsWith('..' + path.sep)))
      throw Error('Destination overlaps source')
  }
  const files = new Map();
  function add(name, root, rel) {
    if (files.has(name)) throw Error('Duplicate output ' + name);
    let p = root;
    for (const part of rel.split('/')) {
      if (!part || part === '.' || part === '..') throw Error('Invalid input path');
      p = path.join(p, part);
      if (fs.lstatSync(p).isSymbolicLink()) throw Error('Linked input ' + p)
    }
    if (!fs.statSync(p).isFile()) throw Error('Not a file ' + p);
    files.set(name, p)
  }
  add('index.html', g, 'play.html');
  add('licenses/bcdec.txt', path.resolve(__dirname, '../third_party/bcdec'), 'LICENSE.txt');
  addRuntimeFiles(add, g, e, a, t, resources, worker);
  addChapterFiles(add, media, parseTimeline);
  // CMake copies these modules. An older client can lose tutorial focus or open the legacy store.
  for (const [file, source] of [['play.mjs', 'play.mjs'],
                                ['campaign-session.mjs', 'campaign-session.mjs'],
                                ['campaign-cinematic.mjs', 'campaign-cinematic.mjs'],
                                ['chapter-session.mjs', 'chapter-session.mjs'],
                                ['campaign-store.mjs', 'campaign-store.mjs'],
                                ['slot-menu.mjs', 'slot-menu.mjs'],
                                ['engine/campaign-worker.mjs', '../campaign-physics/native-worker.mjs']])
    if (!fs.readFileSync(files.get(file)).equals(fs.readFileSync(path.resolve(__dirname, source))))
      throw Error('Expected current native campaign entry point: ' + file);
  if (!WebAssembly.validate(fs.readFileSync(files.get('engine/wild-native-worker.wasm'))))
    throw Error('Invalid native campaign module');
  if (fs.readFileSync(files.get('wild-webgpu.js'), 'utf8').includes('_wildProbe'))
    throw Error('Configure with -DWILD_WEB_PROBE=OFF before staging');
  verifyReleaseBanks?.(id => fs.readFileSync(files.get('actors/' + id + '.wga')));
  fs.mkdirSync(out);
  // The itch.io writer compresses this exact validated list without a second full copy.
  if (emit) return emit(files, out);
  for (const [name, source] of files) {
    const target = path.join(out, ...name.split('/'));
    fs.mkdirSync(path.dirname(target), {recursive: true});
    fs.copyFileSync(source, target, fs.constants.COPYFILE_EXCL)
  }
  return files.size;
}
module.exports = {
  addRuntimeFiles,
  addChapterFiles,
  stage,
  stageRelease,
  graphicsNames,
  musicFiles,
  engineNames,
  models
};
async function main() {
  if (process.argv.length !== 5)
    throw Error('usage: stage-play.cjs <graphics> <engine> <new-absolute-directory>');
  const resources = require('../campaign-physics/web-resources.cjs').resources;
  console.log('Staged', await stageRelease(...process.argv.slice(2), resources), 'files');
}
if (require.main === module) main().catch(e => {
  console.error(e.message);
  process.exitCode = 1;
});
