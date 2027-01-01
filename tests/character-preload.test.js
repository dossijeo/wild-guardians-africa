import test from 'node:test';
import assert from 'node:assert/strict';
import {AnimationMixer,Bone,BoxGeometry,Group,Mesh,MeshBasicMaterial,Skeleton,SkinnedMesh} from 'three';
import {prepareCharacterPreload,supplementCharacterAnimalRigs} from '../src/rendering/character-preload.js';

function model(){const root=new Group();root.add(new Mesh(new BoxGeometry(),new MeshBasicMaterial()));return root;}
test('character primer removes temporary rigs while keeping warmed LOD materials independently owned',async()=>{
 const staging=new Group(),animal=model();animal.userData.beastSpecies='hyena';staging.add(animal);
 const assets={model:async()=>({scene:model()})};
 const primer=await prepareCharacterPreload({assets,staging,animalRigs:[{model:animal}],workerLibraries:{youngMale:{url:'/worker.glb'}},nextFrame:async()=>{}});
 assert.equal(primer.actors,2);assert.equal(primer.lods,2);assert.equal(staging.children.length,4);
 primer.release(true);assert.equal(staging.children.length,1);assert.equal(staging.children[0],animal);assert.equal(primer.materials.length,2);
 let disposed=0;for(const material of primer.materials){material.addEventListener('dispose',()=>disposed++);material.dispose();}assert.equal(disposed,2);primer.release(true);assert.equal(staging.children.length,1);
});
test('character primer releases partial work on cancellation',async()=>{
 const staging=new Group();let stopped=false;
 await assert.rejects(prepareCharacterPreload({assets:{model:async()=>({scene:model()})},staging,animalRigs:[],workerLibraries:{youngMale:{url:'/worker.glb'},olderMale:{url:'/other.glb'}},nextFrame:async()=>{if(staging.children.length)stopped=true;},cancelled:()=>stopped}),/cancelled/);
 assert.equal(staging.children.length,0);
});
test('one temporary animal LOD per species is enough even with multiple reserved rigs',async()=>{
 const staging=new Group(),rigs=Array.from({length:4},()=>{const value=model();value.userData.beastSpecies='hyena';staging.add(value);return {model:value};});
 const requests=[],assets={model:async url=>{requests.push(url);return {scene:model()};}};
 const primer=await prepareCharacterPreload({assets,staging,animalRigs:rigs,workerLibraries:{},nextFrame:async()=>{}});
 assert.equal(primer.actors,1);assert.equal(primer.lods,1);assert.deepEqual(requests,['/content/character-lod/hyena.glb']);primer.release(false);assert.equal(staging.children.length,4);
});
test('missing species use temporary clones or pool rigs without taking active animals or existing spares',async()=>{
 const spare=model();spare.userData.beastSpecies='hyena';const active=model();active.userData.beastSpecies='lion';const parent=new Group();parent.add(active);let warmCount=0,createCount=0,stopped=0;
 const pool={warm:async id=>{warmCount++;return {id};},create:(id)=>{createCount++;const value=model();value.userData.beastSpecies=id;const mixer=new AnimationMixer(value),stop=mixer.stopAllAction.bind(mixer);mixer.stopAllAction=()=>{stopped++;return stop();};return {model:value,mixer};}};
 const result=await supplementCharacterAnimalRigs({animalRigs:[{model:spare}],activeRigs:[{model:active}],species:['hyena','lion','rhino'],pool,nextFrame:async()=>{}});
 assert.deepEqual(result.rigs.map(rig=>rig.model.userData.beastSpecies),['lion','rhino']);assert.notEqual(result.rigs[0].model,active);assert.equal(active.parent,parent);assert.equal(warmCount,1);assert.equal(createCount,1);result.release();result.release();assert.equal(stopped,1);assert.equal(active.parent,parent);
});
test('missing species stop on cancellation before creating a new rig',async()=>{
 let stopped=false,created=0;const pool={warm:async()=>{stopped=true;return {};},create:()=>{created++;throw Error('unexpected');}};
 await assert.rejects(supplementCharacterAnimalRigs({animalRigs:[],activeRigs:[],species:['rhino'],pool,nextFrame:async()=>{},cancelled:()=>stopped}),/cancelled/);assert.equal(created,0);
});
test('supplement releases cloned skeletons without disposing the active actor or its shared resources',async()=>{
 const active=new Group(),bone=new Bone(),geometry=new BoxGeometry(),material=new MeshBasicMaterial(),mesh=new SkinnedMesh(geometry,material);active.userData.beastSpecies='lion';active.add(bone,mesh);mesh.bind(new Skeleton([bone]));mesh.skeleton.computeBoneTexture();
 const result=await supplementCharacterAnimalRigs({animalRigs:[],activeRigs:[{model:active}],species:['lion'],pool:{},nextFrame:async()=>{}});let copy;result.rigs[0].model.traverse(object=>{if(object.isSkinnedMesh)copy=object;});assert.notEqual(copy.skeleton,mesh.skeleton);assert.equal(copy.geometry,geometry);assert.equal(copy.material,material);copy.skeleton.computeBoneTexture();let released=0,sourceReleased=0;copy.skeleton.boneTexture.addEventListener('dispose',()=>released++);mesh.skeleton.boneTexture.addEventListener('dispose',()=>sourceReleased++);result.release();assert.equal(released,1);assert.equal(sourceReleased,0);assert.ok(mesh.skeleton.boneTexture);
});
