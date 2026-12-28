import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {resolve} from 'node:path';
import {spawnSync} from 'node:child_process';

const [root,program]=process.argv.slice(2);
const require=createRequire(resolve(root,'package.json'));
const build=require('esbuild').buildSync({
  stdin:{contents:`export {preparePressureNight} from './src/simulation/raid-pressure-plan.js';
    export {createRaidCompositionIndex} from './src/simulation/raid-composition-index.js';
    export {selectEvent} from './src/simulation/events.js';
    export {attraction,nextRandom,randomInt,threatTier} from './src/simulation/rules.js';
    export {BALANCE} from './src/simulation/balance.js';`,resolveDir:root},
  bundle:true,platform:'node',format:'esm',target:'node20',write:false,
  define:{'import.meta.env':'{"DEV":false}'},loader:{'.wasm':'empty'}
});
const {preparePressureNight,createRaidCompositionIndex,selectEvent,attraction,nextRandom,randomInt,threatTier,BALANCE}=await import('data:text/javascript;base64,'+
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
