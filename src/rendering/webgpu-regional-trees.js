import {Group} from 'three';
import {createWebGpuFarImpostor} from './webgpu-far-impostor.js';

// Reuse the trees already sampled for ground contact. One draw per species
// covers the exterior without preparing 3D meshes for unoccupied chunks.
export function createRegionalTrees({scene,biome,atlas,admission,range,fogColor,onChange,onError}){
 let active=null,pending=null,requested=null,dirty=false,night=0,hidden=new Set(),closed=false;
 function refresh(item){
  for(const {batch,trees} of item.parts){
   const ready=batch.mesh.geometry.getAttribute('wgFarReady');
   let changed=false;
   for(let i=0;i<trees.length;i++){
    const id=trees[i].id,enabled=hidden.has(id)||biome.hasVisibleProp(id)?0:1;
    if(ready.array[i]!==enabled){ready.array[i]=enabled;changed=true;}
   }
   if(changed)ready.needsUpdate=true;
   batch.setNight(night);
  }
 }
 function release(item){
  if(!item)return;
  item.root.removeFromParent();
  admission.deferRelease(item.root,()=>{
   for(const {batch,assets} of item.parts){batch.dispose();assets.release();}
  });
 }
 async function publish(item){
  const {signal}=item.controller;
  try{
   const bySlot=new Map();
   for(const tree of item.source){
    if(!bySlot.has(tree.slot))bySlot.set(tree.slot,[]);
    bySlot.get(tree.slot).push(tree);
   }
   for(const [slot,trees] of bySlot){
    const assets=await atlas.acquire(slot,{signal});
    if(signal.aborted){assets.release();return;}
    let batch;
    try{batch=createWebGpuFarImpostor({...assets,trees,fogColor,exterior:true,start:0,end:range});}
    catch(error){assets.release();throw error;}
    item.parts.push({batch,trees,assets});item.root.add(batch.mesh);
   }
   const commit=()=>{
    if(signal.aborted||closed)return;
    refresh(item);
    const previous=active;active=item;pending=null;item.published=true;
    scene.add(item.root);release(previous);onChange();
   };
   if(item.parts.length)await admission.prepareAndPublish(item.root,{signal},commit);
   else commit();
  }catch(error){if(!signal.aborted)onError(error);}
  finally{
   if(pending===item)pending=null;
   if(!item.published)release(item);
  }
 }
 return {
  update(source){
   if(closed)return;
   if(active&&dirty){refresh(active);dirty=false;}
   if(!source||source===requested)return;
   requested=source;pending?.controller.abort();
   pending={source,controller:new AbortController(),root:new Group(),parts:[]};
   void publish(pending);
  },
  invalidate(){dirty=true;},
  suppress(ids){hidden=new Set(ids);dirty=true;},
  setNight(value){night=value;if(active)for(const {batch} of active.parts)batch.setNight(value);},
  dispose(){closed=true;pending?.controller.abort();release(active);active=null;requested=null;}
 };
}
