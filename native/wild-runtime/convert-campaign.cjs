// Produce the real serializable pre-bootstrap state, not a second balance table.
const fs = require('node:fs');
const path = require('node:path');
const [root, dest, hiring, balance] = process.argv.slice(2);
require('./campaign/build-data.cjs')(root,balance,{
  stdin: { contents: "export {nativeGateFrames} from './src/world/gate-frames-native.js'; export {gateScale,WALL_UNIT} from './src/world/wall-layout.js'; export {AGRICULTURAL_POWER} from './src/simulation/agricultural-power.js'; export {AWAKENINGS} from './src/simulation/awakening-config.js'; export {ANIMAL_ACTIONS} from './src/simulation/animal-actions-data.js'; export {raidStrikeClips} from './src/simulation/raids.js'; export {CENTER_COLLAPSE_SECONDS,WALL_COLLAPSE_SECONDS,collapseThreshold} from './src/simulation/rules.js'; export {createRaidCompositionIndex} from './src/simulation/raid-composition-index.js'; export {threatTier} from './src/simulation/rules.js'; export {activeRaidPressureCandidate,raidCompositionWeights,raidSpeciesPressure} from './src/simulation/raid-pressure-budget.js'; export {structureHealth} from './src/simulation/rules.js'; export {FIRST_CENTER_RADIUS} from './src/tutorial/center-placement.js'; export {BASIC_MESSAGES,TUTORIAL_MESSAGES,DEFENSES_FOLLOWUP} from './src/tutorial/messages.js'; export {translate} from './public/i18n/catalog.js'; export {newGame, BIOMES, CULTURES, spellRadius} from './src/simulation/game.js'; export {serialize} from './src/persistence/snapshots.js'; export {dailyRunMetres} from './src/simulation/locomotion.js'; export {BALANCE} from './src/simulation/balance.js'; export {WORKER_SPATIAL_PROFILE,ANIMAL_SPATIAL_PROFILES} from './src/world/wild-engine/spatial-movement-profiles.js'; export {PROFILES} from './src/simulation/workforce.js'; export {WORKER_RECOVERY, RECOVERY_EXIT_SECONDS} from './src/simulation/worker-recovery.js'; export {default as workers} from './public/content/worker-actions.json'; export {GUARDIAN_ATTACK_TIMING} from './src/simulation/guardian-timing.js';", resolveDir: root },
  write: false, metafile: true, bundle: true, platform: 'node', format: 'cjs',
  absWorkingDir: root, define: { 'import.meta.env': '{}' }
}).then(emit).catch(error=>{ console.error(error); process.exitCode=1; });

function emit(build) {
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
if (hiring) {
  const {young_wage:young, older_wage:older} = api.exports.BALANCE.workers;
  const metres = api.exports.dailyRunMetres();
  assert.ok([young,older].every(n=>Number.isSafeInteger(n) && n>0) && Number.isFinite(metres) && metres>0);
  const names = ['Idle','Walk_Skip','Run','Plant','Water','Harvest','Carry_Crate','Alert','Fall','Worker_GetUp','Dig'];
  const {workers, PROFILES, WORKER_RECOVERY, RECOVERY_EXIT_SECONDS} = api.exports;
  const materials = api.exports.BALANCE.walls.map(({id,cost,hp})=>{
    const scale=api.exports.gateScale(id);
    const gateHp=api.exports.structureHealth("wall",id,true);
    const posts=api.exports.nativeGateFrames[id].map(points=>{
      const x=points.map(p=>p[0]), z=points.map(p=>p[1]);
      const box=[Math.min(...x),Math.max(...x),Math.min(...z),Math.max(...z)];
      assert.ok(box.every(Number.isFinite) && box[1]>box[0] && box[3]>box[2]);
      return "{"+box.join(",")+"}";
    });
    assert.equal(posts.length,2);
    assert.ok(/^[a-z]+$/.test(id) && [cost,hp,gateHp].every(n=>Number.isSafeInteger(n)&&n>0) && Number.isFinite(scale) && scale>=1);
    return '{'+[JSON.stringify(id),cost,hp,scale,gateHp,"{"+posts.join(",")+"}"].join(', ')+'}';
  });
  assert.ok(materials.length===5 && Number.isFinite(api.exports.WALL_UNIT) && api.exports.WALL_UNIT>0);
  const power = api.exports.AGRICULTURAL_POWER;
  const farm = [power.growth,power.multiply,power.plantGrowthCap,power.plantMultiplyCap,power.referenceGrowth];
  assert.ok(power.version===1 && farm.every(v=>Number.isFinite(v) && v>0));
  const spellSeconds = ['shield','growth','multiply','attack'].map(id=>api.exports.BALANCE.spells.find(v=>v.id===id).duration_seconds);
  assert.ok(spellSeconds.every(n=>Number.isFinite(n)&&n>=0));
  const goods = api.exports.BALANCE.crops.map(({id,plant_cost,total_waters,derived_tolerance_seconds,base_harvest_value})=>{
    assert.ok(typeof id==='string' && [plant_cost,total_waters,base_harvest_value].every(n=>Number.isSafeInteger(n)&&n>0));
    assert.ok(Number.isFinite(derived_tolerance_seconds) && derived_tolerance_seconds>=0);
    return '{'+JSON.stringify(id)+','+plant_cost+','+total_waters+','+derived_tolerance_seconds+','+base_harvest_value+'}';
  });
  // Bake the production recipe and the original species order once. Use
  // neutral pressure to obtain each species' unscaled damage and radius.
  const {activeRaidPressureCandidate, raidCompositionWeights, raidSpeciesPressure, BALANCE} = api.exports;
  const recipe = activeRaidPressureCandidate();
  const ids = BALANCE.animals.map(a=>a.id);
  const weights = raidCompositionWeights(1,ids);
  assert.deepEqual(ids,['warthog','hyena','buffalo','lion','rhino']);
  assert.equal(recipe.referenceConeRadians,Math.PI/2);
  assert.equal(weights.length,ids.length);
  const blessing=api.exports.AWAKENINGS;
  const passive=['maximum','radius','growth','harvest','overlapCap','waterTolerance','plantHitPoints','wallReduction','neighborReduction'];
  assert.ok(passive.every(k=>Number.isFinite(blessing[k])&&blessing[k]>0));
  const shield=BALANCE.spells.find(v=>v.id==='shield');
  const radius=api.exports.spellRadius('shield');
  assert.ok([radius,shield.cooldown_seconds].every(v=>Number.isFinite(v)&&v>0));
  assert.ok(shield.cooldown_seconds>=shield.duration_seconds && shield.duration_seconds>0);
  const magic=BALANCE.spells.find(v=>v.id==='attack');
  const timing=api.exports.GUARDIAN_ATTACK_TIMING;
  assert.ok([magic.damage,timing.release,timing.impact].every(v=>Number.isFinite(v)&&v>0));
  const kinds = BALANCE.animals.map(({id,hit_budget_min,hit_budget_max,structure_hit_damage},i)=>{
    const spec = raidSpeciesPressure(id,0);
    const profile = api.exports.ANIMAL_SPATIAL_PROFILES[id];
    const {resilience,stun}=magic.profiles[id];
    assert.ok([resilience,stun].every(v=>Number.isFinite(v)&&v>0));
    const clips=api.exports.raidStrikeClips.map(name=>api.exports.ANIMAL_ACTIONS.animals[id].clips[name].duration);
    assert.ok(clips.length===4 && clips.every(v=>Number.isFinite(v)&&v>0));
    return '{'+[JSON.stringify(id),hit_budget_min,hit_budget_max,structure_hit_damage,
      spec.cropDamage,spec.attackRadius,weights[i],profile.radius,profile.index,resilience,stun,'{'+clips.join(',')+'}'].join(',')+'}';
  });
  const tiers = BALANCE.threat_tiers.map(tier=>{
    const mask=tier.unlocked_species.reduce((bits,id)=>{
      assert.ok(ids.includes(id));
      return bits | (1 << ids.indexOf(id));
    },0);
    return '{'+[tier.attraction_min,tier.attraction_max_exclusive??-1,mask].join(',')+'}';
  });
  const scale=recipe.experiment;
  const {day_attraction_min:minimum,day_probability:chance,day_threat:[lo,hi]}=BALANCE.raids;
  const daySpecies=api.exports.threatTier(minimum).unlocked_species;
  assert.deepEqual(daySpecies,ids);
  assert.ok(ids.length<10);
  const formations=[],ranges=[];
  for(let n=lo;n<=hi;++n) {
    const index=api.exports.createRaidCompositionIndex(n,daySpecies);
    ranges.push('{'+formations.length+','+index.count+'}');
    for(let i=0;i<index.count;i++) {
      const row=index.at(i).map(id=>ids.indexOf(id)).join('');
      assert.match(row,/^[0-9]+$/);
      formations.push(JSON.stringify(row));
    }
  }
  const raidData=[
    'namespace pressure {',
    'inline constexpr double dayMinimum='+minimum+', dayChance='+chance+';',
    'struct Range {int first,count;};',
    'inline constexpr Range ranges[]={'+ranges.join(',')+'};',
    'inline constexpr const char *formations[]={'+formations.join(',')+'};',
    'struct Animal {const char *id; int low,high,structure,crop; double radius,share,body; int context; double resilience,stun; double durations[4];};',
    'inline constexpr const char *strikes[] = {'+api.exports.raidStrikeClips.map(id=>JSON.stringify(id)).join(',')+'};',
    'inline constexpr double wallThreshold='+api.exports.collapseThreshold({kind:'wall',maxHp:1})+', wallSeconds='+api.exports.WALL_COLLAPSE_SECONDS+';',
    'inline constexpr double centerThreshold='+api.exports.collapseThreshold({kind:'center',maxHp:1})+', collapseSeconds='+api.exports.CENTER_COLLAPSE_SECONDS+';',
    'inline constexpr double magicDamage='+magic.damage+', magicRelease='+timing.release+', magicImpact='+timing.impact+';',
    'inline constexpr Animal animals[] = {'+kinds.join(',')+'};',
    'struct Tier {double min,max; unsigned unlocked;};',
    'inline constexpr Tier tiers[] = {'+tiers.join(',')+'};',
    'inline constexpr char identity[] = '+JSON.stringify(scale.id)+', signature[] = '+JSON.stringify(scale.signature)+';',
    ...['version','activeWaveLimit','introCountStart','introCountRise','hitPressureSteps','emaAlpha','referenceSpacing',
      'peripheralWeight','qMeanMultiplier','countPower'].map(field=>{
      assert.ok(Number.isFinite(recipe[field]));
      return 'inline constexpr '+(Number.isInteger(recipe[field])?'int':'double')+' '+field+' = '+recipe[field]+';';
    }),
    'inline constexpr double half = '+scale.halfSaturation+';',
    ...['count','hits','structure'].map(field=>'inline constexpr double '+field+'[2] = {'+scale[field].join(',')+'};'),
    '} // namespace pressure'
  ];
  const rows = [
    ...raidData,
    'struct Blessing { double '+passive.join(', ')+'; };',
    'inline constexpr Blessing blessing{'+passive.map(k=>blessing[k]).join(', ')+'};',
    'inline constexpr double diminishing = '+api.exports.AWAKENINGS.diminishing+';',
    'inline constexpr int centerPrice = '+api.exports.BALANCE.work_center.cost+';',
    'inline constexpr int centerHealth = '+api.exports.structureHealth('center')+';',
    'inline constexpr double firstCenterRadius = '+api.exports.FIRST_CENTER_RADIUS+';',
    'inline constexpr int cropHealth = '+api.exports.BALANCE.raids.crop_hit_points+';',
    'struct Crop { const char *species; int cost, waters; double tolerance; int value; };',
    'inline constexpr Crop crops[] = {' + goods.join(', ') + '};',
    'struct GatePost { double left,right,nearZ,farZ; };',
    'struct WallMaterial { const char *id; int price, hp; double gateScale; int gateHp; GatePost posts[2]; };',
    'inline constexpr WallMaterial wallMaterials[] = {' + materials.join(', ') + '};',
    'inline constexpr double wallUnit = ' + api.exports.WALL_UNIT + ';',
    'struct FarmPower { double growth, multiply, growthCap, multiplyCap, referenceGrowth; };',
    'inline constexpr FarmPower farmPower{' + farm.join(', ') + '};',
    'inline constexpr double spellSeconds[] = {' + spellSeconds.join(', ') + '};',
    'inline constexpr double shieldRadius='+radius+', shieldCooldown='+shield.cooldown_seconds+';',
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
  const {BASIC_MESSAGES: steps,TUTORIAL_MESSAGES,DEFENSES_FOLLOWUP,translate} = api.exports;
  const messages = {...TUTORIAL_MESSAGES, 'mechanic.defenses:after-raid':DEFENSES_FOLLOWUP,
    'basic.harvest:delivery':{gesture:'idle',text:'Paciencia: la cosecha aún tiene camino. La caja va al centro; cobrarás al entregarla. Si queda en el suelo, no pierde su valor: esperará a que tu equipo vuelva por ella.'},
    'result.defeat':{gesture:'warning',text:'Faltan recursos para alimentar otro mañana.'}};
  const english = {};
  for (const [id,message] of Object.entries(messages)) english[id] = translate(message.text,'en');
  for (const id of Object.values(steps)) assert.ok(messages[id]?.text && english[id]);
  const data = JSON.stringify({steps,messages,english});
  assert.ok(!data.includes(')WG"'));
  rows.push('};','inline constexpr char lessonData[] = R"WG(' + data.match(/.{1,4096}/gu).join(')WG"\nR"WG(') + ')WG";');
  fs.writeFileSync(hiring, rows.join('\n') + '\n');
}
const escape = s=>s.replaceAll('\\','/').replaceAll(' ','\\ ');
fs.writeFileSync(dest+'.d', escape(dest)+': '+Object.keys(build.metafile.inputs)
  .filter(s=>!s.startsWith('<')).map(s=>escape(path.resolve(root,s))).join(' ')+'\n');
}
