import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {ANIMAL_ACTIONS} from '../src/simulation/animal-actions-data.js';
import {readPackagedPhysicsGlb} from '../src/simulation/worker-physics-glb.js';
import {loadWorkerPhysicsClips} from '../src/simulation/worker-physics-clips.js';
import {loadWorkerPhysicsRig} from '../src/simulation/worker-physics-rig.js';

test('beast physics uses the shipped model without opening textures or original GLBs',async t=>{
 const base=new URL('../public/',import.meta.url);
 const requests=[];
 t.mock.method(globalThis,'fetch',async url=>{
  const path=new URL(url).pathname;
  requests.push(path);
  return new Response(await readFile(new URL('.'+path,base)));
 });
 for(const species of Object.keys(ANIMAL_ACTIONS.animals)){
  const path='/content/character-preview/'+species+'/';
  const model=await readPackagedPhysicsGlb(species,'https://game.local'+path+'package.json');
  assert.deepEqual(requests.splice(0),[path+'package.json',path+'preview.glb']);
  const rig=await loadWorkerPhysicsRig(species,model);
  const clips=await loadWorkerPhysicsClips(species,model);
  assert.ok(rig.getObjectByProperty('isSkinnedMesh',true),species);
  assert.ok(clips.length>0&&clips.every(c=>c.duration>0&&c.tracks.length),species);
 }
});
