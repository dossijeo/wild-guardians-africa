import test from 'node:test';import assert from 'node:assert/strict';import {createWebGpuProvisionalCrops} from '../src/rendering/webgpu-provisional-crops.js';
test('frame updates are required only while a confirmed position is being reconciled',()=>{let time=0;const p=createWebGpuProvisionalCrops({now:()=>time}),crop={id:'crop-1',species:'maiz',x:3,z:4,alive:true,growth:0};p.begin('x','maiz',1,2);assert.equal(p.needsFrameUpdate,false);p.confirm('x',crop.id);p.visible([]);assert.equal(p.needsFrameUpdate,false);p.visible([crop]);assert.equal(p.needsFrameUpdate,true);time=100;assert.deepEqual(p.visible([crop]).map(plant=>[plant.x,plant.z]),[[2,3]]);assert.equal(p.needsFrameUpdate,true);time=200;assert.deepEqual(p.visible([crop]),[crop]);assert.equal(p.needsFrameUpdate,false);});
test('provisional remains until confirmed state arrives and resolves only once',()=>{let time=0;const p=createWebGpuProvisionalCrops({now:()=>time});p.begin('x','maiz',1,2);assert.equal(p.visible([])[0].id,'provisional-x');assert.equal(p.confirm('x','crop-1'),true);time=60000;assert.equal(p.visible([])[0].id,'provisional-x');const crop={id:'crop-1',species:'maiz',x:3,z:4,alive:true,growth:0};assert.equal(p.visible([crop]).length,1);time+=250;assert.deepEqual(p.visible([crop]),[crop]);assert.equal(p.size,0);assert.equal(p.confirm('x','crop-1'),false);});
test('rejection and bounded provisional capacity',()=>{const p=createWebGpuProvisionalCrops({capacity:1});p.begin('a','maiz',1,2);assert.throws(()=>p.begin('b','maiz',1,2));p.reject('a');assert.equal(p.visible([]).length,0);});
test('confirmed publication arriving before preview or receipt never duplicates crop',()=>{const p=createWebGpuProvisionalCrops(),crop={id:'crop-1',species:'maiz',x:3,z:4,alive:true,growth:0};p.visible([crop],[{type:'CropPlaced',commandId:'command',targetId:crop.id}]);p.begin('command','maiz',1,2);assert.equal(p.visible([crop]).length,1);p.clear();p.begin('command','maiz',1,2);assert.equal(p.visible([crop],[{type:'CropPlaced',commandId:'command',targetId:crop.id}]).length,1);});
test('destroyed unmatched target cannot revive on late begin',()=>{const p=createWebGpuProvisionalCrops();p.visible([],[{type:'CropPlaced',commandId:'a',targetId:'gone'}]);p.visible([],[{type:'CropDestroyed',targetId:'gone'}]);p.begin('a','maiz',1,2);assert.equal(p.size,0);assert.equal(p.visible([]).length,0);});
test('more than 256 unmatched events saturates closed and late begin cannot become ghost',()=>{const p=createWebGpuProvisionalCrops();for(let i=0;i<257;i++)p.visible([],[{type:'CropPlaced',commandId:'c'+i,targetId:'p'+i}]);assert.equal(p.saturated,true);assert.throws(()=>p.begin('c256','maiz',1,2),/history saturated/);assert.equal(p.size,0);assert.equal(p.visible([]).length,0);});
test('matched events release capacity and do not saturate a long game',()=>{const p=createWebGpuProvisionalCrops({capacity:2});for(let i=0;i<300;i++){const id='c'+i,target='p'+i,plant={id:target,alive:true,species:'maiz',x:1,z:2,growth:0};p.visible([plant],[{type:'CropPlaced',commandId:id,targetId:target}]);p.begin(id,'maiz',1,2);assert.equal(p.visible([plant]).length,1);p.reject(id);}assert.equal(p.saturated,false);});
test('failed previews reconcile in either channel order without accumulating history',()=>{const p=createWebGpuProvisionalCrops({capacity:2});for(let i=0;i<300;i++){const id='c'+i,target='p'+i,event={type:'CropPlaced',commandId:id,targetId:target};if(i%3===0){p.abandon(id);p.confirm(id,target);p.visible([],[event]);}else if(i%3===1){p.visible([],[event]);p.abandon(id);p.confirm(id,target);}else{p.abandon(id);p.visible([],[event]);p.confirm(id,target);}}assert.equal(p.saturated,false);assert.equal(p.size,0);p.begin('next','maiz',1,2);assert.equal(p.size,1);});
test('recovery replay ignores unpaired placements because the old preview cannot arrive',()=>{const p=createWebGpuProvisionalCrops({capacity:2});for(let i=0;i<300;i++)p.visible([],[{type:'CropPlaced',commandId:'c'+i,targetId:'p'+i}],{ignoreUnmatched:true});assert.equal(p.saturated,false);p.begin('next','maiz',1,2);assert.equal(p.size,1);});
test('rejected failed previews release their bounded records',()=>{const p=createWebGpuProvisionalCrops({capacity:1});for(let i=0;i<300;i++){p.abandon('c'+i);p.reject('c'+i);}assert.equal(p.saturated,false);p.begin('next','maiz',1,2);assert.equal(p.size,1);});


test('a prepared crop stays at its confirmed position during and after terrain notification',()=>{
 const previews=createWebGpuProvisionalCrops(),crop={id:'plant-20',species:'maiz',x:2,z:1,alive:true,growth:0};
 const event={type:'CropPlaced',commandId:'buy-one',targetId:crop.id};
 previews.begin(event.commandId,crop.species,1,2);
 assert.equal(previews.visible([])[0].id,'provisional-buy-one');
 previews.confirm(event.commandId,crop.id);
 assert.deepEqual(previews.visible([crop],[],{exactPlacement:event}),[crop]);
 assert.equal(previews.size,1);
 assert.deepEqual(previews.visible([crop],[{...event}],{exactPlacement:event}),[crop]);
 assert.equal(previews.size,0);
 assert.equal(previews.needsFrameUpdate,false);
 assert.equal(previews.confirm(event.commandId,crop.id),false);
});

test('a late preview cannot duplicate an already drawn prepared crop',()=>{
 const previews=createWebGpuProvisionalCrops(),crop={id:'plant-20',species:'maiz',x:2,z:1,alive:true,growth:0};
 const event={type:'CropPlaced',commandId:'buy-one',targetId:crop.id};
 assert.deepEqual(previews.visible([crop],[event],{exactPlacement:event}),[crop]);
 assert.equal(previews.begin(event.commandId,crop.species,1,2),false);
 assert.deepEqual(previews.visible([crop]),[crop]);
});
