import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {deserialize,serialize} from '../../src/persistence/snapshots.js';
import {hire,openInitialHiring,placeStructure,plant,tick} from '../../src/simulation/game.js';
import {prepareFreshWorkerBootstrapFromOptions} from '../../src/simulation/fresh-worker-bootstrap.js';
import {createSpatialGameSession} from '../../src/world/wild-engine/spatial-game-session.js';
import {createSpatialNavigationMovement} from '../../src/world/wild-engine/spatial-navigation-movement.js';

// Reference mechanics with the canonical terrain and the legacy movement
// adapter. All placements, attacks, damage and openings come from Game.
const module=new WebAssembly.Module(readFileSync(new URL('../../src/world/wild-engine/spatial-savanna.wasm',import.meta.url)));
const catalog=JSON.parse(readFileSync(new URL('../../public/content/villages.json',import.meta.url)));
const options={seed:259,biome:'desierto',culture:'mapungubwe',slotId:'desert-gate-ruin-flight'};
const dawnOutput=process.argv[2];
const {initial}=await prepareFreshWorkerBootstrapFromOptions(module,options,catalog.find(row=>row.id===options.culture));
const state=deserialize(initial.snapshot),loaded=new Map();
const spatial=createSpatialGameSession(module,state,{
  loaded:()=>loaded,
  onData:data=>loaded.set(`${data.cx},${data.cz}`,data)
});

try{
  for(let cx=-3;cx<=6;cx++)for(let cz=-4;cz<=4;cz++){
    if(spatial.core.selectChunk(cx,cz)<0)assert(spatial.core.addChunk(cx,cz)>=0);
    spatial.stream.onData(spatial.core.chunkPayload());
  }
  const nav=createSpatialNavigationMovement(spatial,state);
  const view={bounds:[-120,-168,312,216],eye:{x:57,z:8},target:{x:60,z:0}};
  nav.setActiveBounds(view.bounds);
  nav.setRaidView(view.eye,view.target);
  assert(placeStructure(state,'reference-center',{kind:'center',x:83,z:0,yaw:0},nav));
  assert(plant(state,'reference-plant','platano',173,4,nav));
  const wall={kind:'wall',material:'zarzas',gate:true};
  assert(placeStructure(state,'reference-target-gate',{...wall,x:63,z:11,yaw:Math.PI/2},nav));
  assert(placeStructure(state,'reference-peer-gate',{...wall,x:60,z:1.3,yaw:.15},nav));
  const [targetGate,peerGate]=state.structures.filter(item=>item.gate);
  const readWorker=()=>state.workers.map(({id,status,x,z})=>({id,status,x,z}));
  openInitialHiring(state);
  const hits=[],spawns=[];
  let eventIndex=state.events.length,dawn,ruin,home,ended;
  for(let turn=0;turn<24000&&!ended;turn++){
    if(state.pauses.includes('hiring'))hire(state,`reference-hire-${state.day}`,{olderFemale:1});
    assert.deepEqual(state.pauses,[]);
    const openingBefore=peerGate.gateOpen;
    tick(state,.05,nav);
    for(const event of state.events.slice(eventIndex)){
      if(event.type==='RaidSpawned')spawns.push({
        at:event.simulationTime,day:state.day,actor:event.raidFacts.actors[0],workers:readWorker()
      });
      if(event.type==='Dawn'&&state.day===2&&dawnOutput)dawn=serialize(state);
      if(event.type==='StructureHit')hits.push({
        at:event.simulationTime,day:state.day,target:event.targetId,hp:event.structureHit.hp,workers:readWorker()
      });
      if(event.type==='StructureRuined'&&event.targetId===targetGate.id){
        ruin={at:event.simulationTime,workers:readWorker(),peerBefore:openingBefore,peerAfter:peerGate.gateOpen,peerHP:peerGate.hp};
      }
      if(event.type==='RaidEnded'&&state.day===2)ended=event.simulationTime;
    }
    if(ruin&&!home&&state.workers.every(row=>row.status==='home'))home={at:state.elapsed,workers:readWorker(),peerOpening:peerGate.gateOpen};
    eventIndex=state.events.length;
  }
  assert.deepEqual(spawns.map(row=>[row.day,row.actor.species]),[[1,'warthog'],[2,'hyena']]);
  assert.deepEqual(hits.map(row=>[row.day,row.target,row.hp]),
    [[1,targetGate.id,40],[1,targetGate.id,20],[2,targetGate.id,0],[2,'structure-2',575],[2,'structure-2',550]]);
  assert.equal(hits[2].workers[0].status,'fleeing');
  assert.equal(ruin?.workers[0].status,'fleeing');
  assert(0<ruin.peerBefore&&ruin.peerBefore<ruin.peerAfter&&ruin.peerAfter<1);
  assert.equal(ruin.peerHP,peerGate.maxHp);
  assert.equal(targetGate.status,'ruined');
  assert(home?.at>ruin.at&&ended>home.at);
  if(dawnOutput){
    assert(dawn,'The reference must pass the second dawn');
    writeFileSync(dawnOutput,dawn,{flag:'wx'});
  }
  console.log(JSON.stringify({reference:'Game with legacy movement',options,view,hits,spawns,ruin,home,ended},null,2));
}finally{
  spatial.dispose();
}
