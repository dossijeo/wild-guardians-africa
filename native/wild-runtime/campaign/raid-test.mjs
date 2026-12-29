import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {existsSync, readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {spawnSync} from 'node:child_process';

const [root,program]=process.argv.slice(2);
const require=createRequire(resolve(root,'package.json'));
// The desktop asset root can still contain the previous campaign rules.
// Exercise this checkout's weather module with the same dependency tree.
const weatherSource=new URL('../../../src/simulation/events.js',import.meta.url);
const weather=readFileSync(existsSync(weatherSource)?weatherSource:resolve(root,'src/simulation/events.js'),'utf8');
const build=require('esbuild').buildSync({
  stdin:{contents:`export {preparePressureNight} from './raid-pressure-plan.js';
    export {createRaidCompositionIndex} from './raid-composition-index.js';
    export {retireFarmHistory} from './retire-farm-history.js';
    export {scoreAwakeningDay} from './awakenings.js';
    export {createPlant} from './crops.js';
    export {dawnMinimum} from './rules.js';
    ${weather}
    export {attraction,nextRandom,randomInt,threatTier} from './rules.js';
    export {BALANCE} from './balance.js';`,resolveDir:resolve(root,"src/simulation")},
  bundle:true,platform:'node',format:'esm',target:'node20',write:false,
  define:{'import.meta.env':'{"DEV":false}'},loader:{'.wasm':'empty'}
});
const {preparePressureNight,createRaidCompositionIndex,selectEvent,applyEvent,retireFarmHistory,scoreAwakeningDay,createPlant,dawnMinimum,attraction,nextRandom,randomInt,threatTier,BALANCE}=await import('data:text/javascript;base64,'+
  Buffer.from(build.outputFiles[0].contents).toString('base64'));

function compare(got,expected,key) {
  if (typeof expected==='number' && !Number.isInteger(expected)) {
    assert.ok(typeof got==='number' && Math.abs(got-expected)<=1e-10,key+' '+got+' != '+expected);
  } else if (expected && typeof expected==='object') {
    assert.ok(got && typeof got==='object',key);
    assert.equal(Array.isArray(got),Array.isArray(expected),key);
    assert.deepEqual(Object.keys(got).sort(),Object.keys(expected).sort(),key);
    for(const k of Object.keys(expected)) compare(got[k],expected[k],key+'.'+k);
  } else assert.equal(got,expected,key);
}

let verified=0,waves=0;
function run(inputs) {
  const cmd=spawnSync(program,[],{input:inputs.map(v=>JSON.stringify(v)).join('\n')+'\n',
    encoding:'utf8',maxBuffer:24*1024*1024});
  assert.equal(cmd.status,0,cmd.stderr||cmd.error?.message);
  const rows=cmd.stdout.trim().split(/\r?\n/).map(line=>JSON.parse(line));
  assert.equal(rows.length,inputs.length);
  for(const [i,state] of inputs.entries()) {
    const {plan,memory,rng}=preparePressureNight(state);
    compare(rows[i],{plan,memory,rng},'night '+state.day+' plants '+state.plants.length);
    verified++;
    if (plan.waves.length>1) waves++;
  }
}

for(const density of [0,1,7,30,120,420]) {
  const cases=[];
  let memory=null;
  for(let day=1;day<=101;day++) {
    const plants=Array.from({length:day%7===0?0:density},(_,i)=>({
      species:BALANCE.crops[(i+day)%BALANCE.crops.length].id,alive:i%13!==12
    }));
    const state={day,postgame:day===101,rng:Math.imul(day+1,2654435761)>>>0,plants,raidPressureMemory:memory};
    cases.push(state);
    memory=preparePressureNight(state).memory;
    // A re-evaluation on the same day preserves the first pressure sample.
    if(day%10===0) cases.push({...state,plants:[],raidPressureMemory:memory});
  }
  run(cases);
}
assert.ok(waves>0);
const missing={day:9,plants:[],rng:42,raidPressureMemory:{version:1,lastDay:5,sample:10,ema:5}};
assert.throws(()=>preparePressureNight(missing));
const rejected=spawnSync(program,[],{input:JSON.stringify(missing)+'\n',encoding:'utf8'});
assert.equal(rejected.status,0);
assert.equal(rejected.stdout.trim(),'null');
console.log(verified+' night plans matched, '+waves+' multi-wave, retries stable and skipped samples rejected');
// Reuse a committed same-night sample so the EMA crosses each tier
// without depending on which coin totals a crop combination can express.
const boundaries=[];
for(const {attraction_min:cut} of BALANCE.threat_tiers) {
  for(const delta of [-1,0,1]) {
    const value=cut+delta;
    if(value<0) continue;
    for(const day of [6,51,100]) boundaries.push({
      day,plants:[],rng:19573,raidPressureMemory:{version:1,lastDay:day,sample:value,ema:value}
    });
  }
}
run(boundaries);
console.log(boundaries.length+' night plans matched at and around attraction thresholds');
const calendar=[];
for (let seed=1;seed<=256;++seed) {
  const count=seed%3===0?1:seed%3===1?150:60;
  const plants=Array.from({length:count},(_,i)=>({alive:true,species:i%3===0?'mijo':'platano'}));
  calendar.push({day:1+seed%100,rng:Math.imul(seed,0x9e3779b9)>>>0,plants,dayPlan:{at:90,done:false},
    eventPlan:null,nightPlan:null,sequence:1,elapsed:300,events:[]});
}
const processResult=spawnSync(program,[],{input:calendar.map(v=>JSON.stringify(v)).join('\n')+'\n',
  encoding:'utf8',maxBuffer:24*1024*1024});
assert.equal(processResult.status,0,processResult.stderr);
const results=processResult.stdout.trim().split(/\r?\n/).map(line=>JSON.parse(line));
assert.equal(results.length,calendar.length);
let daytime=0,events=0;
for(const [i,state] of calendar.entries()) {
  const value=attraction(state.plants);
  if(value>=10000 && nextRandom(state)<.1) {
    const legal=createRaidCompositionIndex(randomInt(state,7,10),threatTier(value).unlocked_species);
    state.dayPlan.group=legal.at(randomInt(state,0,legal.count-1));
    ++daytime;
  } else state.dayPlan.done=true;
  const {plan,rng}=preparePressureNight(state);
  state.rng=rng;
  selectEvent(state);
  if(state.eventPlan) ++events;
  compare(results[i],{dayPlan:state.dayPlan,nightPlan:plan,eventPlan:state.eventPlan,rng:state.rng,events:1},'calendar '+i);
}
assert.ok(daytime && events);
console.log(calendar.length+' calendars, '+daytime+' daytime groups and '+events+' events matched');

// Compare dawn's persisted facts directly with the campaign data source.
// The inputs cover claimed crates, blessed crops and every weather recipe.
const dawn=[];
for (let seed=1;seed<=240;++seed) {
  const day=seed%100+1,active=seed%9, balance=seed*17%200;
  const kind=['frost','plague','favorable','fertile','season'][seed%5];
  const plants=Array.from({length:seed%19},(_,i)=>{
    const p=createPlant('plant-'+i,i%2?'platano':'mijo',0,0,'structure-1');
    const spec=BALANCE.crops.find(c=>c.id===p.species);
    p.growth=spec.growth_seconds*(i%5)/4;
    if(i%4)p.water[0].status='manual';
    if(i%7===2)p.blessing={};
    if(i%6===0)p.alive=false;
    return p;
  });
  const crates=[{id:'crate-1',sourcePlantId:'plant-0',centerId:'structure-1',delivered:seed%4!==0},{id:'crate-2',delivered:true}];
  const structures=seed%3?[{id:'structure-1',kind:'center',status:'intact',hp:600}]:[];
  const score={opportunity:seed%9,productive:(seed%13)/7,delivered:seed%160,seedBasis:seed%40,
    wages:seed%61,repairs:seed%14,exposed:seed%7,losses:seed%3,threat:(seed%6)/4,eventsCompleted:seed%5};
  dawn.push({day,active,score,plants,crates,structures,spells:[],ledger:{balance:{n:String(balance),d:'1'}},
    eventPlan:{id:'agricultural-'+seed,kind,species:seed%3===0?'mijo':null,severity:seed%3,magnitude:[.1,.2,.3][seed%3],
      affectedFraction:.28,negative:['frost','plague'].includes(kind),applied:false},
    rng:Math.imul(seed,0x9e3779b9)>>>0,sequence:1,elapsed:600,messages:[],events:[],awakenings:{enabled:false}});
}
const settlement=spawnSync(program,[],{input:dawn.map(v=>JSON.stringify(v)).join('\n')+'\n',encoding:'utf8',maxBuffer:24*1024*1024});
assert.equal(settlement.status,0,settlement.stderr);
const resolved=settlement.stdout.trim().split(/\r?\n/).map(line=>JSON.parse(line));
assert.equal(resolved.length,dawn.length);
for (const [i,state] of dawn.entries()) {
  const summary=scoreAwakeningDay(state.score,{day:state.day,active:state.active,hasCenter:!!state.structures.length,
    balance:Number(state.ledger.balance.n),reserve:Math.max(30,state.score.wages)});
  retireFarmHistory(state);
  const minimum=dawnMinimum(state);
  applyEvent(state);
  const {rng,plants,crates,eventPlan}=state;
  compare(resolved[i],{summary,minimum,rng,plants,crates,eventPlan},'dawn '+i);
}
console.log(dawn.length+' dawn scores, reserves, weather and retained cargo matched');
