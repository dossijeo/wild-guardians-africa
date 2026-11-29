import * as THREE from 'three';
import {clamp,float,mix,positionWorld,step,texture,uniform,vec2} from 'three/tsl';
import {buildContactData} from './contact-source.js';
import {buildingContactKey,rasterBuildingContacts} from './building-contacts.js';
import {SLOTS} from '../world/terrain.js';

function contactAtlas(pixels,revision){
 const atlas=new THREE.DataTexture(pixels,256,256,THREE.RedFormat,THREE.UnsignedByteType);
 Object.assign(atlas,{name:`Ground contacts ${revision}`,minFilter:THREE.LinearFilter,magFilter:THREE.LinearFilter,
  wrapS:THREE.ClampToEdgeWrapping,wrapT:THREE.ClampToEdgeWrapping,generateMipmaps:false,unpackAlignment:1,needsUpdate:true});
 return atlas;
}

// Each confirmed rebuild gives the sampler an immutable atlas. Draw retains
// the old generation for already captured frames, including its old bounds.
export function createWebGpuGroundContacts({pack,buildings=false,onError=()=>{}}={}){
 if(!Array.isArray(pack?.assets)||pack.assets.length!==20||typeof buildings!=='boolean'||typeof onError!=='function')throw TypeError('Invalid ground contact catalogue');
 const prototypes=pack.assets.map((asset,slot)=>{const valid=Array.isArray(asset.min)&&Array.isArray(asset.max)&&asset.min.length===3&&asset.max.length===3&&[...asset.min,...asset.max].every(Number.isFinite);return {group:pack.profile?.assetGroups?.[slot]??SLOTS[slot].g,radius:valid?Math.max(asset.max[0]-asset.min[0],asset.max[2]-asset.min[2])*.5:0};});
 let atlas=contactAtlas(new Uint8Array(256*256).fill(255),0);
 const bounds=uniform(new THREE.Vector4(0,0,1,1)),enabled=uniform(0),uv=positionWorld.xz.sub(bounds.xy).div(bounds.zw),inside=step(float(0),uv.x).mul(step(uv.x,float(1))).mul(step(float(0),uv.y)).mul(step(uv.y,float(1)));
 const sample=texture(atlas,clamp(uv,vec2(0),vec2(1))),node=mix(float(1),sample.r,inside.mul(enabled));
 const chunks=new Map();let closed=false,queued=false,revision=0,buildingKey=null,buildingState=null;
 function rebuild(){
  queued=false;if(closed)return;
  try{
   if(!chunks.size){enabled.value=0;return;}
   const records=[...chunks.values()],xs=records.map(item=>item.cx),zs=records.map(item=>item.cz);
   const box=[Math.min(...xs)*48-24,Math.min(...zs)*48-24,Math.max(...xs)*48+24,Math.max(...zs)*48+24];
   const instances=Array.from({length:20},()=>[]);
   for(const record of records)for(let slot=0;slot<20;slot++)for(const item of record.instances[slot])instances[slot].push(item);
   const data=buildContactData(prototypes,instances,box,[true,true,true,true,true,true]);
   if(buildings&&buildingState)rasterBuildingContacts(data,buildingState);
   const old=atlas;
   atlas=contactAtlas(data.pixels,revision+1);
   sample.value=atlas;bounds.value.fromArray(data.bounds);enabled.value=1;revision++;
   old.dispose();
  }catch(error){onError(error);}
 }
 function schedule(){if(!queued&&!closed){queued=true;queueMicrotask(rebuild);}}
 return {node,get texture(){return atlas;},setBuildings(state){if(closed)throw Error('Ground contacts disposed');if(!buildings)return false;if(!state||!Array.isArray(state.structures)||!Array.isArray(state.villages??[]))throw TypeError('Invalid ground contact structures');const key=buildingContactKey(state);if(key===buildingKey)return false;buildingState={culture:state.culture,villages:(state.villages??[]).map(({id,culture})=>({id,culture})),structures:state.structures.map(({id,kind,x,z,status,culture,villageId,yaw,baseScaleX,material,hp,maxHp,gate})=>({id,kind,x,z,status,culture,villageId,yaw,baseScaleX,material,hp,maxHp,gate}))};buildingKey=key;schedule();return true;},replace(payload){if(closed)throw Error('Ground contacts disposed');if(!Number.isSafeInteger(payload?.cx)||!Number.isSafeInteger(payload?.cz)||!Array.isArray(payload.instances)||payload.instances.length!==20||payload.instances.some(items=>!Array.isArray(items)||items.some(item=>typeof item?.id!=='string'||![item.x,item.z,item.sx,item.sz].every(Number.isFinite))))throw TypeError('Invalid ground contact chunk');if(!Array.isArray(payload.radii)||payload.radii.length!==20||payload.radii.some(value=>value!==null&&(!Number.isFinite(value)||value<0)))throw TypeError('Invalid ground contact radii');const key=`${payload.cx},${payload.cz}`,signature=JSON.stringify([payload.radii,payload.instances.map(items=>items.map(({id,x,z,sx,sz})=>[id,x,z,sx,sz]))]);if(chunks.get(key)?.signature===signature)return;for(let slot=0;slot<20;slot++)if(payload.radii[slot]!==null)prototypes[slot].radius=payload.radii[slot];const instances=payload.instances.map(items=>items.map(({id,x,z,sx,sz})=>({id,x,z,sx,sz})));chunks.set(key,{cx:payload.cx,cz:payload.cz,instances,signature});schedule();},remove(cx,cz){if(closed)return;if(chunks.delete(`${cx},${cz}`))schedule();},status(){return {closed,chunks:chunks.size,revision,queued,bounds:bounds.value.toArray()};},dispose(){if(closed)return;closed=true;chunks.clear();atlas.dispose();}};
}
