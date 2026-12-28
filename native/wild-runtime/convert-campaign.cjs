// Produce the real serializable pre-bootstrap state, not a second balance table.
const fs = require('node:fs');
const path = require('node:path');
const [root, dest] = process.argv.slice(2);
const esbuild = require(path.join(root, 'node_modules/esbuild'));
const build = esbuild.buildSync({
  stdin: { contents: "export {structureHealth} from './src/simulation/rules.js'; export {FIRST_CENTER_RADIUS} from './src/tutorial/center-placement.js'; export {BASIC_MESSAGES,TUTORIAL_MESSAGES} from './src/tutorial/messages.js'; export {translate} from './public/i18n/catalog.js'; export {newGame, BIOMES, CULTURES} from './src/simulation/game.js'; export {serialize} from './src/persistence/snapshots.js'; export {dailyRunMetres} from './src/simulation/locomotion.js'; export {BALANCE} from './src/simulation/balance.js'; export {WORKER_SPATIAL_PROFILE} from './src/world/wild-engine/spatial-movement-profiles.js'; export {PROFILES} from './src/simulation/workforce.js'; export {WORKER_RECOVERY, RECOVERY_EXIT_SECONDS} from './src/simulation/worker-recovery.js'; export {default as workers} from './public/content/worker-actions.json'; export {GUARDIAN_ATTACK_TIMING} from './src/simulation/guardian-timing.js';", resolveDir: root },
  write: false, metafile: true, bundle: true, platform: 'node', format: 'cjs',
  absWorkingDir: root, define: { 'import.meta.env': '{}' }
});
const api = {};
new Function('module','exports',build.outputFiles[0].text)(api,{});
const {newGame, serialize, BIOMES, CULTURES} = api.exports;
const selector = JSON.parse(fs.readFileSync(path.join(root, 'public/content/selector.json')));
const assert = require('node:assert/strict');
assert.deepEqual(selector.biomes.map(b=>b.id), BIOMES);
assert.deepEqual(selector.cultures.map(b=>b.id), CULTURES);
const states = BIOMES.map(biome=>CULTURES.map(culture=>{
  const fresh = seed=>JSON.parse(serialize(newGame({biome,culture,seed,slotId:'native'})));
  const base=fresh(1);
  for (const seed of [0,4294967300,1797673238643]) {
    assert.deepEqual(fresh(seed), {...base,seed:String(seed),rng:(seed>>>0)||918271});
  }
  return base;
}));
fs.mkdirSync(path.dirname(dest), {recursive:true});
fs.writeFileSync(dest, '#pragma once\nstatic constexpr char campaignTemplates[] = R"WG(' + JSON.stringify(states).match(/.{1,4096}/g).join(')WG"\nR"WG(') + ')WG";\n');
if (process.argv[4]) {
  const {young_wage:young, older_wage:older} = api.exports.BALANCE.workers;
  const metres = api.exports.dailyRunMetres();
  assert.ok([young,older].every(n=>Number.isSafeInteger(n) && n>0) && Number.isFinite(metres) && metres>0);
  const names = ['Idle','Walk_Skip','Run','Plant','Water','Harvest','Carry_Crate','Alert','Fall','Worker_GetUp','Dig'];
  const {workers, PROFILES, WORKER_RECOVERY, RECOVERY_EXIT_SECONDS} = api.exports;
  const prices = api.exports.BALANCE.walls.map(w=>w.cost);
  assert.ok(prices.length && prices.every(n=>Number.isSafeInteger(n)&&n>0));
  const spellSeconds = ['shield','growth','multiply','attack'].map(id=>api.exports.BALANCE.spells.find(v=>v.id===id).duration_seconds);
  assert.ok(spellSeconds.every(n=>Number.isFinite(n)&&n>=0));
  const goods = api.exports.BALANCE.crops.map(({id,plant_cost,total_waters,derived_tolerance_seconds,base_harvest_value})=>{
    assert.ok(typeof id==='string' && [plant_cost,total_waters,base_harvest_value].every(n=>Number.isSafeInteger(n)&&n>0));
    assert.ok(Number.isFinite(derived_tolerance_seconds) && derived_tolerance_seconds>=0);
    return '{'+JSON.stringify(id)+','+plant_cost+','+total_waters+','+derived_tolerance_seconds+','+base_harvest_value+'}';
  });
  const rows = [
    'inline constexpr int centerPrice = '+api.exports.BALANCE.work_center.cost+';',
    'inline constexpr int centerHealth = '+api.exports.structureHealth('center')+';',
    'inline constexpr double firstCenterRadius = '+api.exports.FIRST_CENTER_RADIUS+';',
    'inline constexpr int cropHealth = '+api.exports.BALANCE.raids.crop_hit_points+';',
    'struct Crop { const char *species; int cost, waters; double tolerance; int value; };',
    'inline constexpr Crop crops[] = {' + goods.join(', ') + '};',
    'inline constexpr int wallPrices[] = {' + prices.join(', ') + '};',
    'inline constexpr double spellSeconds[] = {' + spellSeconds.join(', ') + '};',
    'inline constexpr double gestureEnd = ' + api.exports.GUARDIAN_ATTACK_TIMING.gestureEnd + ';',
    'inline constexpr Terms terms{' + [young,older,metres].join(', ') + '};',
    'inline constexpr double workerRadius = ' + api.exports.WORKER_SPATIAL_PROFILE.radius + ';',
    'inline constexpr double exitSeconds = ' + RECOVERY_EXIT_SECONDS + ';',
    'inline constexpr WorkerClips workers[] = {'];
  for (const {id,speed,male} of PROFILES) {
    assert.match(id,/^[a-zA-Z]+$/);
    const clips = names.map(name=>{
      const spec = name==='Worker_GetUp' ? WORKER_RECOVERY[id] : workers[id].actions[name];
      assert.ok(Number.isFinite(spec.duration) && spec.duration>0);
      return '{' + spec.duration + ', ' + (name!=='Worker_GetUp' && !!spec.loop) + '}';
    });
    rows.push('    {"'+id+'", '+speed+', '+Boolean(male)+', {'+clips.join(', ')+'}},');
  }
  const {BASIC_MESSAGES: steps,TUTORIAL_MESSAGES: messages,translate} = api.exports;
  const english = {};
  for (const [id,message] of Object.entries(messages)) english[id] = translate(message.text,'en');
  for (const id of Object.values(steps)) assert.ok(messages[id]?.text && english[id]);
  const data = JSON.stringify({steps,messages,english});
  assert.ok(!data.includes(')WG"'));
  rows.push('};','inline constexpr char lessonData[] = R"WG(' + data.match(/.{1,4096}/gu).join(')WG"\nR"WG(') + ')WG";');
  fs.writeFileSync(process.argv[4], rows.join('\n') + '\n');
}
const escape = s=>s.replaceAll('\\','/').replaceAll(' ','\\ ');
fs.writeFileSync(dest+'.d', escape(dest)+': '+Object.keys(build.metafile.inputs)
  .filter(s=>!s.startsWith('<')).map(s=>escape(path.resolve(root,s))).join(' ')+'\n');
