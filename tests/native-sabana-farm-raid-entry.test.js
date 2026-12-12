import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {gunzipSync} from 'node:zlib';
import {deserialize,serialize} from '../src/persistence/snapshots.js';
import {tick} from '../src/simulation/game.js';
import {spawnRaid} from '../src/simulation/raids.js';
import {raidEntryChunks} from '../src/world/raid-entry-residency.js';
import {createSpatialGameSession} from '../src/world/wild-engine/spatial-game-session.js';
import {createSpatialNavigationMovement} from '../src/world/wild-engine/spatial-navigation-movement.js';

test('a remote camera does not veto a complete native Sabana wave near the farm',()=>{
 const saved=gunzipSync(readFileSync(new URL('./fixtures/sabana712-d18-farm-rhino-wave.json.gz',import.meta.url)));
 const state=deserialize(saved.toString());
 const module=new WebAssembly.Module(readFileSync(new URL('../src/world/wild-engine/spatial-savanna.wasm',import.meta.url)));
 const loaded=new Map();
 const session=createSpatialGameSession(module,state,{loaded:()=>loaded,onData:data=>loaded.set(`${data.cx},${data.cz}`,data)});
 try{
  for(let z=-2;z<=2;z++)for(let x=0;x<=4;x++){
   if(session.core.selectChunk(x,z)<0)session.core.addChunk(x,z);
   loaded.set(`${x},${z}`,session.core.chunkPayload());
  }
  const nav=createSpatialNavigationMovement(session,state);
  const bounds=[-120,-120,120,120],eye={x:0.5714285714285747,z:11.42857142857143},target={x:-12,z:0};
  nav.setActiveBounds(bounds);
  nav.setRaidView(eye,target);
  const plan=state.nightPlan;
  assert.equal(plan.group.length,16);
  assert.equal(plan.done,false);
  const rng=state.rng,nextId=state.nextId;
  nav.raidEntryResident=()=>false;
  assert.equal(spawnRaid(state,plan,nav),false);
  assert.equal(state.raid,null);
  assert.deepEqual([state.rng,state.nextId],[rng,nextId]);
  const {entry,radii}=nav.raidEntryDemand??{};
  assert.equal(entry?.entries.length,plan.group.length,'the entire original wave must fit in the resident farm');
  nav.raidEntryResident=(candidate,sizes)=>[...raidEntryChunks(candidate,sizes)].every(key=>loaded.has(key));
  tick(state,.02,nav);
  const restored=deserialize(serialize(state));
  assert.equal(restored.nightPlan.done,true);
  assert.deepEqual(restored.raid.animals.map(a=>a.species),plan.group);
  assert.deepEqual(restored.raid.animals.map(a=>a.spawn),entry.entries);
  assert.deepEqual(restored.raid.animals.map(a=>a.exit),entry.exits);
  for(const [i,point] of entry.entries.entries()){
   assert(nav.segmentClear(point,entry.exits[i],radii[i],null,false));
   assert(entry.entries.slice(0,i).every((other,j)=>Math.hypot(point.x-other.x,point.z-other.z)>radii[i]+radii[j]+1));
  }
  assert.equal(restored.events.filter(e=>e.type==='RaidSpawned'&&e.simulationTime>=state.elapsed-.02).length,1);
  assert.deepEqual(nav.raidView,{eye,target});
  assert.deepEqual(nav.activeBounds,bounds);
 }finally{session.dispose();}
});
