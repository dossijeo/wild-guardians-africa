import {createRequire} from 'node:module';
import {createPoseResolver} from '../actors/actor-poses.mjs';
import {temperament} from '../actors/temperament.mjs';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
import {spawnSync} from 'node:child_process';
import assert from 'node:assert/strict';

const [root, program] = process.argv.slice(2);
const require = createRequire(resolve(root, 'package.json'));
// Use the actual game modules, including their JSON imports, in the test
// process only. Neither esbuild nor a JS engine is linked to the C++ rules.
const build = require('esbuild').buildSync({
  stdin:{contents:`
    export {defenseView} from '${fileURLToPath(new URL('../defense.mjs',import.meta.url)).replaceAll('\\','/')}';
    export {commitAgriculturalPower,settleMultiplyPower} from './src/simulation/agricultural-power.js';
    export {transact,negate,rational} from './src/simulation/money.js';
    export {wallStroke,WALL_UNIT} from './src/world/wall-layout.js';
    export {awakeningState} from './src/simulation/awakenings.js';
    export {AWAKENINGS} from './src/simulation/awakening-config.js';
    export {blessingInfluence} from './src/simulation/blessing-influence.js';
    export {bless} from './src/simulation/game.js';
    export {structureHealth} from './src/simulation/rules.js';
    export {newGame,cast,hire,hireAdditional,repairCost,prepareHarvestConsequence} from './src/simulation/game.js';
    export {PROFILES} from './src/simulation/workforce.js';
    export {BALANCE} from './src/simulation/balance.js';
    export {createPlant,advancePlant,waterPlant} from './src/simulation/crops.js';
    export {WORKER_RECOVERY,RECOVERY_EXIT_SECONDS} from './src/simulation/worker-recovery.js';
    export {dailyRunMetres} from './src/simulation/locomotion.js';`,resolveDir:root},
  alias:{game:resolve(root)}, bundle:true, platform:'node', format:'esm', target:'node20', write:false,
  define:{'import.meta.env':'{"DEV":false}'},loader:{'.wasm':'empty'}
});
const {AWAKENINGS,wallStroke,WALL_UNIT,bless,awakeningState,blessingInfluence,defenseView,newGame,cast,commitAgriculturalPower,settleMultiplyPower,transact,negate,rational,structureHealth,repairCost,prepareHarvestConsequence,hire,hireAdditional,PROFILES,BALANCE,createPlant,advancePlant,waterPlant,dailyRunMetres,WORKER_RECOVERY,RECOVERY_EXIT_SECONDS} =
  await import('data:text/javascript;base64,' + Buffer.from(build.outputFiles[0].contents).toString('base64'));
const keys = ['youngMale','youngFemale','olderMale','olderFemale'];
const requests = [], expected = [];
function send(game, crew, {extra=false,center='structure-1',reject=false}={}) {
  const id = 'hire-'+requests.length;
  const selection = Object.fromEntries(keys.map((key,i)=>[key,crew[i]]));
  const terms = {young:BALANCE.workers.young_wage,older:BALANCE.workers.older_wage,dailyRun:dailyRunMetres()};
  requests.push(JSON.stringify({game,id,crew,extra,center,...terms}));
  const execute = () => extra ? hireAdditional(game,id,selection,center) : hire(game,id,selection);
  if (reject) assert.throws(execute);
  else assert.notEqual(execute(),false);
  expected.push(JSON.stringify({game,accepted:!reject}));
}

for (let variant=0;variant<16;variant++) {
  const g = newGame({seed:321+variant,slotId:'test'});
  g.tutorial.step='hire';
  g.pauses.push('hiring');
  g.nextId=100;
  g.sequence=40;
  g.villages[0].entry={x:22,z:5};
  g.villages.push({id:'village-2',x:-9,z:14});
  g.people.push({id:'person-1',profile:PROFILES[0].id,recoveryUntil:2});
  for (let index=1;index<=3;index++) {
    const center = {id:'structure-'+index,kind:'center',status:'intact',x:index*3,z:2,
      villageId:index===2?'village-2':'village-1',created:4-index};
    if(index===3 && variant%2)center.status='ruined';
    g.structures.push(center);
    for(let i=0;i<index;i++) {
      const crop = BALANCE.crops[(i+variant)%BALANCE.crops.length];
      const p = createPlant('plant-'+index+'-'+i,crop.id,index,1,center.id);
      if(i===1) p.growth = crop.growth_seconds;
      if(i===2) p.alive=false;
      if(i===0&&variant%3===0) p.blessing={version:1};
      g.plants.push(p);
    }
  }
  g.crates.push({id:'crate-1',x:4,z:0,delivered:false},{id:'crate-2',x:1,z:0,delivered:true});
  send(g,[99,0,0,0],{reject:true});
  send(g,[variant%4,1,1,variant%3]);
  g.time=100;
  send(g,[0,0,0,1],{extra:true,center:'missing',reject:true});
  send(g,[0,1,0,1],{extra:true});
  g.time=250;
  send(g,[1,0,0,0],{extra:true,reject:true});
  send(g,[0,1,0,0],{extra:true});
  g.day++;
  g.time=0;
  g.pauses.push('hiring');
  g.workers[0].status='home';
  const w = g.workers[1];
  w.status='acting';
  w.taskId='task-old';
  g.tasks.push({id:'task-old',kind:'water',targetId:'plant-1-0',centerId:'structure-1',workerId:w.id});
  send(g,[1,1,1,1]);
  assert.equal(new Set(g.workers.map(w=>w.personId)).size,g.workers.length);
}
// A daily shift can be paid while the last center lies in ruins. This
// is a village wait, not an additional contract at a missing building.
{
  const g = newGame({seed:321,slotId:'test'});
  g.day=2;
  g.initialPreparation=false;
  g.pauses.push('hiring');
  g.structures.push({id:'structure-1',kind:'center',status:'ruined',x:3,z:2,hp:0,maxHp:600});
  send(g,[1,1,1,1],{center:''});
  assert.equal(g.workers.length,4);
  assert.ok(g.workers.every(w=>w.status==='waiting' && w.centerId===null));
  send(g,[1,0,0,0],{extra:true,reject:true});
}
const shifts = expected.length;
const workers = require('./public/content/worker-actions.json');
const poses = createPoseResolver({
  workers, recoveries:WORKER_RECOVERY,
  exitSeconds:RECOVERY_EXIT_SECONDS, speeds:Object.fromEntries(PROFILES.map(p=>[p.id,p.speed]))
});
const clips = {Idle:'idle',Walk_Skip:'walk',Run:'run',Plant:'plant',Water:'water',Harvest:'harvest',
  Carry_Crate:'carry',Alert:'alert',Fall:'fall',Worker_GetUp:'getup',Dig:'Dig'};
for(const {id:profile,speed} of PROFILES) {
  const cases = [
    {status:'idle'}, {status:'idle',idleState:{mode:'watch',elapsed:2}},
    {status:'waiting',idleState:{mode:'walk',elapsed:1},walkPhase:1.75},
    ...['pending-farm-arrival-resources','native-farm-arrival-held','native-farm-arrival'].flatMap(nativeRouteAdmission=>
      [{status:'arriving',nativeRouteAdmission},{status:'arriving',nativeRouteAdmission,fallRemaining:.9}]),
    {status:'arriving'}, {status:'returning',running:true}, {status:'carrying',carryPhase:.5},
    {status:'fleeing',incapacitated:true}, {status:'fleeing',running:false},
    {status:'walking',gateWaiting:true}, {status:'carrying',gateWaiting:true},
    {status:'incapacitated',recovery:{elapsed:.8},downHeading:.1}, {status:'idle',recoveryExitRemaining:.1},
    {status:'incapacitated',fallRemaining:.9,downHeading:.5},
    ...['initial','water','harvest','repair','crate'].flatMap(kind=>[.5,2.1,4.2].map(actionRemaining=>
      ({status:'acting',taskId:'task-2',actionRemaining,kind})))
  ];
  // A fresh job can start at the same place and on the same actor as
  // a completed one. Neither producer should need the previous frame.
  const actions=workers[profile].actions;
  const edge=(kind,remaining,name,time) => {
    const row={status:'acting',taskId:'task-2',actionRemaining:remaining/speed};
    const value=poses.worker({...row,profile},{kind},0);
    assert.equal(value.name,name);
    assert.ok(Math.abs(value.time-time)<1e-10,profile+' '+kind+' clock '+value.time+' expected '+time);
    cases.push({...row,kind});
  };
  edge('initial',7.2,'Plant',0);
  edge('initial',7.2-3.79999998,'Plant',actions.Plant.duration);
  edge('initial',3.39999999,'Water',1e-8);
  edge('initial',0,'Water',3.4);
  for (const [kind,length,name] of [['harvest',3.6,'Harvest'],['crate',1,'Harvest'],['water',3.4,'Water']]) {
    edge(kind,length,name,0);
    edge(kind,1e-12,name,actions[name].duration);
    edge(kind,0,name,actions[name].duration);
  }
  for (const {kind,...pose} of cases) {
    const w={id:'worker-2',personId:'person-1',x:3,z:-2,heading:1,profile,...pose};
    const task={id:'task-2',kind},elapsed=17.25;
    // The oracle uses three legacy clocks. Submit only the current native
    // phase and its remaining integer time, sampling both at the same tick.
    const {fallRemaining,recovery,recoveryExitRemaining,...nativeWorker}=w;
    if (w.idleState?.mode==='watch') nativeWorker.idleState={mode:'watch',elapsedMicros:Math.round(w.idleState.elapsed*1e6)};
    if (recovery) {
      const duration=WORKER_RECOVERY[profile].duration;
      const remainingMicros=Math.round((duration-recovery.elapsed)*1e6);
      nativeWorker.injury={phase:'rise',remainingMicros};
      const at=duration-remainingMicros/1e6;
      assert.ok(Math.abs(at-recovery.elapsed)<=.5e-6);
      w.recovery={elapsed:at};
    } else if (fallRemaining || recoveryExitRemaining) {
      nativeWorker.injury={phase:fallRemaining?'fall':'exit',
        remainingMicros:Math.round((fallRemaining??recoveryExitRemaining)*1e6)};
    }
    const a=poses.worker(w,task,elapsed);
    requests.push(JSON.stringify({pose:true, game:{workers:[nativeWorker],tasks:[task],elapsed}}));
    expected.push(JSON.stringify([[w.id,profile,clips[a.name],w.x,w.z,w.downHeading??w.heading,
      a.time,a.recoveryExit,w.personId,temperament(w)]]));
  }
}
const poseCount = expected.length-shifts;
for (let variant=0;variant<256;++variant) {
  const g = newGame({seed:321,slotId:'test'});
  g.day = variant&1 ? 2 : 1;
  g.time = variant&2 ? 300 : 96;
  g.elapsed = 17.25;
  g.ledger.balance.n = String([0,29,30,40,325,800][variant%6]);
  if (variant&4) g.structures.push({id:'s1',kind:'center',status:'intact',x:-2,z:5,hp:3,maxHp:5});
  g.structures.push({id:'s2',kind:'wall',status:'intact',x:3,z:-2,hp:5,maxHp:5},
    {id:'s3',kind:'wall',status:'ruined',x:0,z:0,hp:0,maxHp:5});
  if (variant&8) g.tasks.push({kind:'repair',targetId:'s3'});
  g.awakenings = {progress:variant&16 ? 100 : 50, enabled:variant%5!==0};
  g.pauses = [[],['tutorial-action'],['menu'],['tutorial-action','hiring']][variant>>5&3];
  g.plants = [{id:'p1',x:4,z:0,species:'maiz',alive:true},{id:'p2',x:-1,z:0,species:'maiz',alive:true,blessing:{}},
              {id:'p3',x:-1,z:1,species:'maiz',alive:false}];
  if (variant&128) {
    const a={id:'a1',status:'entering',radius:.8,x:2,z:1};
    if (variant%3===0) a.magicImpact={impactAt:17,point:{x:1,z:4}};
    if (variant%5===0) g.guardianAttackStartedAt=16;
    g.raid={animals:[a,{...a,id:'a2',status:'retreating'},{...a,id:'a3',status:'gone'}]};
    if (variant%7===0) g.spells.push({kind:'shield',x:0,z:0,radius:1.95,remaining:BALANCE.spells[0].duration_seconds});
  }
  g.cooldowns.shield=variant%3===1 ? 10 : 0;
  requests.push(JSON.stringify({defense:true,game:g}));
  const defense=defenseView(g);
  // Only the native HUD publishes the one-source preview. Check its values
  // against the reference recipe as well as comparing all existing fields.
  if(defense.canBless && defense.blessings.length){
    const percent=value=>Math.round(value*100);
    const {growth,harvest,overlapCap,wallReduction,neighborReduction}=AWAKENINGS;
    defense.blessingTerms={
      growth:percent(Math.min(growth,overlapCap)),harvest:percent(Math.min(harvest,overlapCap)),
      wall:percent(wallReduction),neighbor:percent(neighborReduction)
    };
  }
  expected.push(JSON.stringify(defense));
}
const defenseCount=expected.length-shifts-poseCount;
// Compare both sides of each whole-coin repair boundary with the ledger
// used by the game. A fractional hit can survive a JSON round trip.
const center={kind:'center',status:'intact',maxHp:structureHealth('center'),cost:BALANCE.work_center.cost};
const repairIndex=expected.length, health=[], payments=[];
for(let coin=1;coin<=center.cost;coin++) {
  const edge=center.maxHp*coin/center.cost;
  for(const hp of [edge-Number.EPSILON*edge,edge,edge+Number.EPSILON*edge]) {
    if(hp>center.maxHp) continue;
    const ledger={entries:{},balance:rational(center.cost)};
    assert.ok(transact(ledger,'quote',negate(repairCost({...center,hp}))));
    health.push(hp);
    payments.push(Number(-BigInt(ledger.entries.quote.n)));
  }
}
requests.push(JSON.stringify({game:{},center,health}));
expected.push(JSON.stringify(payments));
// One extra source just outside the radius must never affect the target.
function surround(g,p,n) {
  g.pauses=[];
  g.structures.push({id:p.centerId,kind:'center',status:'intact',x:-8,z:-8});
  const offsets=[[2.05,0],[0,-1.7],[-1.3,1],[0,1.9]];
  for(const [i,[dx,dz]] of [...offsets.slice(0,n),[2.05000001,0]].entries()){
    const source=createPlant('plant-'+(100-i),p.species,p.x+dx,p.z+dz,p.centerId);
    g.plants.push(source);
    awakeningState(g).progress=100;
    assert.ok(bless(g,'bless-'+i,source.id));
  }
}
const beforeGrowth=expected.length;
for(const spec of BALANCE.crops) for(const policy of ['dry','late','prompt']) {
  const g=newGame({seed:321,slotId:'test'});
  const p=createPlant('plant-2',spec.id,1,1,'structure-1');
  g.plants.push(p);
  for (const [i,interval] of [1,.01,spec.growth_seconds/spec.total_waters,2,7.25,
      spec.derived_tolerance_seconds,spec.growth_seconds,...Array(spec.total_waters).fill(spec.growth_seconds)].entries()) {
    if (i===1 || (policy==='prompt' && i>1) || (policy==='late' && i>5)) waterPlant(p);
    if (i===1 && policy==='late') p.nextTolerancePenalty=.25;
    requests.push(JSON.stringify({game:g,interval}));
    advancePlant(p,interval);
    if(p.growth===spec.growth_seconds) p.harvestRequested=true;
    expected.push(JSON.stringify(g.plants));
  }
}
const beforePassive=expected.length;
for(const spec of BALANCE.crops) for(const n of [0,1,2,3,4]){
  const g=newGame({seed:321,slotId:'test'});
  const p=createPlant('plant-2',spec.id,-.65,-2.05,'structure-1');
  g.plants.push(p);
  surround(g,p,n);
  const effect=blessingInfluence(g,p);
  assert.equal(effect.sourceIds.length,n);
  waterPlant(p);
  p.nextTolerancePenalty=.25;
  for(const interval of [10,spec.growth_seconds/spec.total_waters,spec.derived_tolerance_seconds*2]){
    requests.push(JSON.stringify({game:g,interval}));
    advancePlant(p,interval,false,effect);
    if(p.growth===spec.growth_seconds) p.harvestRequested=true;
    expected.push(JSON.stringify(g.plants));
  }
}
const beforeDelivery=expected.length;
for(const spec of BALANCE.crops) for(const {id:profile} of PROFILES) for(const n of [-1,0,1,2,3,4]) {
  const g=newGame({seed:321,slotId:'test'});
  const p=createPlant('plant-2',spec.id,1,1,'structure-1');
  p.growth=spec.growth_seconds; p.harvestRequested=true;
  for (const slot of p.water) slot.status='manual';
  const w={id:'worker-3',status:'acting',profile,x:1,z:1,centerId:p.centerId,taskId:'task-4',crateId:null};
  const t={id:w.taskId,kind:'harvest',workerId:w.id,targetId:p.id,centerId:p.centerId};
  g.workers.push(w);g.plants.push(p);g.tasks.push(t);g.nextId=5;
  if(n>=0) surround(g,p,n);
  requests.push(JSON.stringify({game:g,delivery:true}));
  const {crate}=prepareHarvestConsequence(g,w,t,p);
  assert.ok(transact(g.ledger,'deliver:'+crate.id,crate.value));
  const {value,blessingBonus,blessingPercent,blessingSourceIds}=crate;
  expected.push(JSON.stringify({ledger:g.ledger,value,blessingBonus,blessingPercent,blessingSourceIds}));
}
const beforePowers=expected.length;
for(const size of [1,2,12,24,48,96]) {
  const g=newGame({seed:321,slotId:'test'});
  g.structures.push({id:'structure-1',kind:'center',status:'intact',x:0,z:0});
  g.nextId=1000;
  g.pauses=[];
  for(let i=0;i<size;i++) {
    const spec=BALANCE.crops[i%BALANCE.crops.length];
    const p=createPlant('plant-'+(i+2),spec.id,1,i+1,'structure-1');
    // Include unwetted seeds, on-time watering and a due checkpoint during the spell.
    if(i%3!==1) waterPlant(p);
    if(i%3===2)p.growth=p.water[1].at-5;
    g.plants.push(p);
  }
  const powers=Array.from({length:size},(_,i)=>(i*7+1)%size);
  requests.push(JSON.stringify({game:g,powers}));
  const growth=g.plants.map((p,i)=>{
    const value=BALANCE.crops[i%BALANCE.crops.length].base_harvest_value;
    const boost=commitAgriculturalPower(g,p,'growth',value);
    advancePlant(p,30,boost.intensity);
    commitAgriculturalPower(g,p,'multiply',value);
    return Math.round(p.growth*1e6);
  });
  const last=g.plants.at(-1), repeated=[];
  const entitlement=structuredClone(last.multiplyPower);
  assert.ok(cast(g,'repeat-multiply','multiply',last.x,last.z,{},last.id));
  assert.equal(g.spells.at(-1).power.benefited,false);
  assert.deepEqual(last.multiplyPower,entitlement);
  for(let attempt=0;attempt<12;attempt++){
    commitAgriculturalPower(g,last,'growth',BALANCE.crops[(size-1)%BALANCE.crops.length].base_harvest_value);
    const {n,d}=last.growthPowerCommitted;
    repeated.push(Number(BigInt(n)*1000000000n/BigInt(d)));
  }
  g.day=2;
  const paid=powers.map(i=>Number(settleMultiplyPower(g,{multiplyPower:g.plants[i].multiplyPower}).n));
  expected.push(JSON.stringify({growth,paid,repeated}));
}
const strokes=expected.length;
for(const material of BALANCE.walls) for(const status of ["intact","collapsing","ruined"]) {
  const structures=[false,true].map((gate,i)=>({kind:"wall",id:"structure-"+i,created:i,material:material.id,
    status,gate,x:i*4,z:i*2,yaw:i*.63,baseScaleX:1-i*.25,hp:status==="intact"?material.hp:0,maxHp:material.hp}));
  for(const stroke of [ [[0,0],[.149,0]], [[0,0],[.15,0]], [[3,-5],[3,-5+WALL_UNIT]],
      [[-1.09,0],[1.09,0]], [[1.09,0],[-1.09,0]], [[-8,.1],[6,.4]], [[1.4,.2],[5,1.3]],
      [[2.9,2.4],[2,9.5]], [[-.8,.1],[-1,8.5]], [[-3,-5],[2000,20]] ]) {
    requests.push(JSON.stringify({game:{structures},stroke}));
    expected.push(JSON.stringify(wallStroke(stroke,structures).map(p=>[p.x,p.z,p.angle,p.scaleX])));
  }
}
const result=spawnSync(program,[],{input:requests.join('\n')+'\n',encoding:'utf8',maxBuffer:32*1024*1024});
if(result.error)throw result.error;
assert.equal(result.status,0,result.stderr);
const native = result.stdout.trim().split(/\r?\n/);
assert.equal(native.length,expected.length);
for (let i=0;i<native.length;i++) {
  const a=JSON.parse(native[i]), b=JSON.parse(expected[i]);
  if(i>=strokes){
    assert.equal(a.length,b.length,requests[i]);
    for(let j=0;j<a.length;++j) for(let k=0;k<4;++k)
      assert.ok(Math.abs(a[j][k]-b[j][k])<1e-9,requests[i]+" slot "+j+" axis "+k);
    continue;
  }
  if(i===repairIndex){
    assert.equal(a.length,health.length);
    for(let j=0;j<a.length;++j) assert.equal(a[j],b[j], 'repair at HP '+health[j]);
    continue;
  }
  if(i>=shifts){assert.deepEqual(a,b,requests[i]);continue;}
  assert.equal(a.accepted,b.accepted,'case '+i);
  for(const key of new Set([...Object.keys(a.game),...Object.keys(b.game)]))
    assert.deepEqual(a.game[key],b.game[key],'case '+i+' field '+key);
}
console.log(health.length+' center repair prices matched');
console.log(shifts+' complete hiring transactions and '+poseCount+' poses, '+(defenseCount)+' defense states and '+(beforePassive-beforeGrowth)+' crop intervals and '+(beforeDelivery-beforePassive)+' blessing intervals and '+(beforePowers-beforeDelivery)+' deliveries and '+(strokes-beforePowers)+' agricultural power cohorts and '+(native.length-strokes)+' wall strokes matched');
