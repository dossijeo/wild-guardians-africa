import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {deserialize,serialize} from '../src/persistence/snapshots.js';
import {prepareSavedWorkerCheckpoint} from '../src/simulation/repair-saved-village.js';
import {createSpatialGameSession} from '../src/world/wild-engine/spatial-game-session.js';
import {createSpatialNavigationMovement} from '../src/world/wild-engine/spatial-navigation-movement.js';
import {chooseRaidEntry} from '../src/simulation/raids.js';
import {raidWallEnvelope,exteriorRaidWitness} from '../src/simulation/raid-exterior-entry.js';
import {animalSpec} from '../src/simulation/rules.js';
import {ANIMAL_ACTIONS} from '../src/simulation/animal-actions-data.js';

test('A distant view cannot strand a mixed wave on the far side of the farm',()=>{
  const saved=gunzipSync(readFileSync(new URL('fixtures/savanna-guardian-wait.json.gz',import.meta.url))).toString();
  const module=new WebAssembly.Module(readFileSync(new URL('../src/world/wild-engine/spatial-savanna.wasm',import.meta.url)));
  const catalog=JSON.parse(readFileSync(new URL('../public/content/villages.json',import.meta.url)));
  const {initial}=prepareSavedWorkerCheckpoint(saved,catalog,{module,normalizeForStart:true});
  const state=deserialize(initial.snapshot),loaded=new Map();
  const session=createSpatialGameSession(module,state,{loaded:()=>loaded,nativeBootstrap:initial.nativeBootstrap});
  try{
    for(const key of initial.chunkKeys){
      const [x,z]=key.split(',').map(Number);
      if(session.core.selectChunk(x,z)<0)assert(session.core.addChunk(x,z)>=0);
      loaded.set(key,session.core.chunkPayload());
    }
    const nav=createSpatialNavigationMovement(session,state);
    const bounds=[-360,-24,-120,216];
    nav.setActiveBounds(bounds);
    nav.setRaidView({x:-248,z:88},{x:-257,z:72});
    const box=raidWallEnvelope(state,nav);
    assert(box[0]>bounds[2]);
    const specs=Array.from({length:16},(_,i)=>{
      const species=['lion','warthog','hyena','buffalo'][i%4];
      return {spec:animalSpec(species),radius:ANIMAL_ACTIONS.animals[species].presentation.footprint.radius};
    });
    const before=serialize(state),entry=chooseRaidEntry(state,specs,bounds,0,nav);
    assert(entry);
    assert.equal(entry.entries.length,specs.length);
    assert.equal(serialize(state),before);
    assert.deepEqual(nav.activeBounds,bounds);
    for(const [i,{radius}] of specs.entries()){
      const point=entry.entries[i],exit=entry.exits[i];
      assert(nav.segmentClear(point,exit,radius,null,false));
      assert(exteriorRaidWitness(point,radius,box,nav)||exteriorRaidWitness(exit,radius,box,nav));
    }
    nav.spatialExteriorWitness=()=>false;
    assert.equal(chooseRaidEntry(state,specs,bounds,0,nav),null);
  }finally{session.dispose()}
});
