import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {deserialize,serialize} from '../../src/persistence/snapshots.js';
import {prepareSavedWorkerCheckpoint} from '../../src/simulation/repair-saved-village.js';
import {createSpatialGameSession} from '../../src/world/wild-engine/spatial-game-session.js';
import {createSpatialNavigationMovement} from '../../src/world/wild-engine/spatial-navigation-movement.js';
import {tick} from '../../src/simulation/game.js';
const wasm=new WebAssembly.Module(readFileSync(new URL('../../src/world/wild-engine/spatial-savanna.wasm',import.meta.url)));
const catalog=JSON.parse(readFileSync(new URL('../../public/content/villages.json',import.meta.url)));
const fixture=name=>JSON.parse(gunzipSync(readFileSync(new URL(`../../tests/fixtures/${name}.json.gz`,import.meta.url))));
const firstStrike=fixture('desierto709-gate-strike-two-hits');
const peer=fixture('desierto709-two-gates-last-strike').structures.find(row=>row.gate&&row.id!=='structure-5');
assert(peer);
for(const gateOpen of [0,1]){
  const saved=structuredClone(firstStrike);
  const targetIndex=saved.structures.findIndex(row=>row.id==='structure-5');
  const otherGate={...peer,id:'structure-'+saved.nextId++,gateOpen};
  saved.structures.splice(targetIndex,0,otherGate);
  const outcome=verifyGateCollapseSuccessorSelection(JSON.stringify(saved),otherGate);
  console.log(JSON.stringify({peer:otherGate.id,gateOpen,...outcome}));
}
function verifyGateCollapseSuccessorSelection(snapshot,peer){
  const saved=deserialize(snapshot),actor=saved.raid.animals[0],gateId=actor.targetId;
  assert.equal(actor.hitsRemaining,2);
  saved.structures.find(s=>s.id===gateId).hp=20;
  const {initial}=prepareSavedWorkerCheckpoint(serialize(saved),catalog,{module:wasm,normalizeForStart:true});
  const state=deserialize(initial.snapshot),from=state.events.length,loaded=new Map();
  const engine=createSpatialGameSession(wasm,state,{loaded:()=>loaded,onData:data=>loaded.set(`${data.cx},${data.cz}`,data)});
  try{
    for(const key of initial.chunkKeys){
      const [x,z]=key.split(',').map(Number);
      if(engine.core.selectChunk(x,z)<0)engine.core.addChunk(x,z);
      loaded.set(key,engine.core.chunkPayload());
    }
    const nav=createSpatialNavigationMovement(engine,state),{bounds,eye,target}=initial.navigationView;
    nav.setActiveBounds(bounds);nav.setRaidView(eye,target);
    let successor=null,peerClosedAt=null;
    assert.equal(state.structures.find(row=>row.id===peer.id).gateOpen,peer.gateOpen);
    for(let i=0;i<3200&&state.raid;i++){
      tick(state,.025,nav);
      if(peer.gateOpen===1&&peerClosedAt===null&&state.structures.find(row=>row.id===peer.id).gateOpen===0)
        peerClosedAt=state.elapsed;
      const animal=state.raid?.animals[0],gate=state.structures.find(s=>s.id===gateId);
      if(!successor&&animal?.targetId&&animal.targetId!==gateId){
        assert.equal(gate.status,'collapsing');
        assert.equal(animal.id,actor.id);
        assert.equal(animal.hitsRemaining,1);
        assert.equal(state.raid.reservations[animal.reservation],actor.id);
        assert(animal.path?.length);
        successor={at:state.elapsed,target:animal.targetId,quota:animal.hitsRemaining,position:[animal.x,animal.z]};
      }
    }
    assert.equal(state.raid,null);
    const retained=state.structures.find(row=>row.id===peer.id);
    assert.deepEqual({...retained,gateOpen:peer.gateOpen},peer);
    assert.equal(successor?.target,state.workers[0].centerId);
    const events=state.events.slice(from);
    const ruins=events.filter(event=>event.type==='StructureRuined');
    const hits=events.filter(event=>event.type==='AnimalLogicalHit');
    const damage=events.filter(event=>event.type==='StructureHit');
    assert.deepEqual(ruins.map(event=>event.targetId),[gateId]);
    assert.deepEqual(damage.map(e=>[e.targetId,e.structureHit.hp]),[[gateId,0],[successor.target,580]]);
    assert.deepEqual(hits.map(e=>e.targetId),[gateId,successor.target]);
    assert.equal(hits[0].attackId,actor.attackId);
    assert.notEqual(hits[0].attackId,hits[1].attackId);
    assert(hits[0].simulationTime<successor.at&&successor.at<ruins[0].simulationTime&&ruins[0].simulationTime<hits[1].simulationTime);
    return {successor,peerClosedAt,peerFinalOpening:retained.gateOpen,ruinedAt:ruins[0].simulationTime,hits:hits.map(event=>({at:event.simulationTime,target:event.targetId,attack:event.attackId}))};
  }finally{engine.dispose();}
}
