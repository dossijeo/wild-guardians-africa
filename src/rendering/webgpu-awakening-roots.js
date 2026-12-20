import * as THREE from 'three';
import {Fn,If,float,clamp,materialReference,mix,positionWorld,sin,smoothstep,vec2,vec3} from 'three/tsl';
import {ROOT_VISUAL_RADIUS,awakeningRasterBounds,awakeningRootNeighbors} from './awakening-roots-data.js';
import {createGrassGenerationQueue} from './grass-generation-queue.js';
import {chunkBounds} from './water-source.js';
import {prepareWebGpuTexture,releaseAfterWebGpuWork} from './webgpu-texture-upload.js';

const FADE=.65;

function maskTexture(bytes,size){
 const map=new THREE.DataTexture(bytes,size,size,THREE.RGFormat);
 map.minFilter=map.magFilter=THREE.LinearFilter;
 map.generateMipmaps=false;map.unpackAlignment=1;map.needsUpdate=true;
 return map;
}

export function createWebGpuAwakeningRoots({renderer,clock,state,registry,admission=null,onError,queueFactory=()=>createGrassGenerationQueue(new Worker(new URL('./awakening-mask-worker.js',import.meta.url),{type:'module'}))}){
 const empty=maskTexture(new Uint8Array(2),1),tiles=new Map(),lifetime=new AbortController();
 let sources=[],pulses=new Map(),signature=null,retry=false,queue=null,closed=false,disposed=false,nextId=0,pending=0,revision=0,nextExpiry=Infinity;
 const rect=materialReference('_wgRootsRect','vec4'),info=materialReference('_wgRootsChange','vec2'),map=materialReference('_wgRootsTexture','texture');

 function shade(base){
  return Fn(()=>{
   const color=base.toVar();
   If(info.x.greaterThan(0),()=>{
    const uv=positionWorld.xz.sub(rect.xy).div(rect.zw);
    If(uv.greaterThanEqual(vec2(0)).all().and(uv.lessThanEqual(vec2(1)).all()),()=>{
     const sample=map.context({getUV:()=>clamp(uv,0,1),getTextureLevel:()=>float(0)}).rg;
     const fade=smoothstep(0,FADE,clock.node.sub(info.y));
     const mask=info.x.equal(2).select(sample.r.mul(fade.oneMinus()),mix(sample.g,sample.r,fade));
     const pulse=sin(clock.node.mul(.72).add(uv.x.mul(12)).add(uv.y.mul(9))).mul(.08).add(.92);
     color.assign(mix(color,vec3(.01,.8,.5),smoothstep(.02,.6,mask).mul(.75)).add(vec3(.005,.12,.08).mul(mask).add(vec3(.01,1.2,.8).mul(mask.mul(mask))).mul(pulse)));
    });
   });
   return color;
  })();
 }

 function selectSources(){
  const plants=state.plants??[],targets=[...plants,...state.structures??[]];
  return targets.filter(p=>p.blessing&&(p.alive||p.kind==='wall'&&p.status==='intact')).map(p=>{
   const neighbors=p.kind==='wall'?[]:awakeningRootNeighbors(p,plants)
    .map(({id,x,z})=>({id,x,z,alive:true}));
   return {source:{id:p.id,kind:p.kind,x:p.x,z:p.z},neighbors};
  });
 }

 function install(tile){
  for(const material of tile.materials){
   material._wgRootsTexture=tile.lease?.map??empty;
   const box=tile.current?.bounds;
   if(box)material._wgRootsRect.set(box.minX,box.minZ,box.size,box.size);
   material._wgRootsChange.set(tile.lease?(Number.isFinite(tile.expiry)?2:1):0,tile.changeAt);
  }
 }

 // Packet capture ends synchronously. Retire a sampled texture after the
 // captured commands have been submitted and any compilation has finished.
 function retire(lease){
  if(lease)void Promise.resolve().then(()=>releaseAfterWebGpuWork({
   renderer,admission,uploadsPending:true,release:lease.release,onError
  })).catch(onError);
 }

 function clear(tile){
  if(!tile.current&&!tile.lease)return;
  const old=tile.lease;tile.current=null;tile.lease=null;tile.expiry=Infinity;
  install(tile);retire(old);revision++;
 }

 async function rebuild(tile,local,key,restored){
  const serial=++tile.serial;
  tile.key=key;
  if(!local.length){
   queue?.cancel(tile.id);
   if(tile.current){
    // The red channel already contains the last installed field in these bounds.
    // Fade that field to zero on the confirmed clock, retaining its lease until expiry.
    tile.current={sources:[],bounds:tile.current.bounds};
    tile.changeAt=clock.elapsed;tile.expiry=tile.changeAt+FADE;
    nextExpiry=Math.min(nextExpiry,tile.expiry);
    install(tile);revision++;
   }
   return;
  }
  const bounds=awakeningRasterBounds(tile.box,local.map(x=>x.source),tile.current?.bounds);
  const current={sources:local,bounds},at=clock.elapsed,changeAt=tile.pulse??(restored?at-FADE:at);
  let prepared=null;
  pending++;
  try{
   queue??=queueFactory();
   const bytes=await queue.submit(tile.id,{current,previous:tile.current,restored});
   if(!bytes||closed||tile.serial!==serial)return;
   if(bytes.length!==1024*1024*2)throw Error('Incomplete awakening root mask');
   const map=maskTexture(bytes,1024);
   let owner;
   try{owner=registry?.adopt({namespace:'awakening-roots',key:String(++nextId),bytes:bytes.byteLength,dispose:()=>map.dispose()});}
   catch(error){map.dispose();throw error;}
   const release=()=>owner?owner.release():map.dispose();
   await prepareWebGpuTexture({renderer,texture:map,signal:lifetime.signal,privateUpload:true,release});
   prepared={map,release};
   if(closed||tile.serial!==serial)return;
   owner?.commit();
   const old=tile.lease;
   tile.lease=prepared;prepared=null;tile.current=current;tile.changeAt=changeAt;
   tile.expiry=Infinity;
   install(tile);retire(old);revision++;
  }catch(error){if(!closed&&tile.serial===serial){tile.key=null;retry=true;onError(error);}}
  finally{pending--;prepared?.release();}
 }

 function update(tile,restored=false,reset=false){
  const b=tile.box,r=ROOT_VISUAL_RADIUS;
  const nearby=sources.filter(({source:p})=>p.x+r>=b.minX&&p.x-r<=b.maxX&&p.z+r>=b.minZ&&p.z-r<=b.maxZ);
  // A first field can be resident before the pulse. Its green channel is zero,
  // so both adjacent tiles can begin drawing from the same confirmed time.
  const due=nearby.length===1?pulses.get(nearby[0].source.id):null;
  const stillHidden=tile.pulse!==null&&clock.elapsed<tile.pulse;
  const pulse=!reset&&Number.isFinite(due)&&(!tile.current||stillHidden)?due:null;
  const local=pulse!==null?nearby:nearby.filter(({source})=>!pulses.has(source.id));
  const key=JSON.stringify(local);
  if(tile.key===key&&(tile.pulse===pulse||pulse===null&&tile.pulse!==null&&clock.elapsed>=tile.pulse)){
   tile.pulse=pulse;return;
  }
  if(reset||stillHidden)clear(tile);
  tile.pulse=pulse;
  void rebuild(tile,local,key,restored&&pulse===null);
 }

 function expire(){
  if(clock.elapsed<nextExpiry)return;
  nextExpiry=Infinity;
  for(const tile of tiles.values()){
   if(tile.expiry<=clock.elapsed)clear(tile);
   nextExpiry=Math.min(nextExpiry,tile.expiry);
  }
 }

 function sync(pendingIds,restore=false){
  if(closed)return;
  const next=selectSources();
  if(!next.length&&!sources.length&&!retry&&!restore)return;
  const nextPulses=new Map();
  for(const {source} of next)if(pendingIds?.has(source.id))nextPulses.set(source.id,pendingIds.get?.(source.id)??Infinity);
  const key=JSON.stringify([next,[...nextPulses]]);
  if(key===signature&&!retry&&!restore)return;
  sources=next;pulses=nextPulses;signature=key;retry=false;
  for(const tile of tiles.values())update(tile,restore,restore);
 }
 sync(null);
 // World stops new masks before closing the registry. Materials may still be
 // compiling, so keep their sampled textures alive until deferred disposal.
 function stop(){if(closed)return;closed=true;lifetime.abort();queue?.dispose();}
 return {stop,shade,bind(material,cx,cz){if(closed)throw Error('Awakening roots closed');
  const id=cx+','+cz;
  let tile=tiles.get(id);
  if(!tile){tile={id,box:chunkBounds(cx,cz),materials:new Set(),current:null,key:null,pulse:null,lease:null,serial:0,changeAt:0,expiry:Infinity};tiles.set(id,tile);update(tile,true);}
  material._wgRootsRect=new THREE.Vector4(0,0,1,1);material._wgRootsChange=new THREE.Vector2();
  tile.materials.add(material);install(tile);
  const dispose=()=>{
   material.removeEventListener('dispose',dispose);
   tile.materials.delete(material);
   if(!tile.materials.size&&tiles.get(id)===tile){tiles.delete(id);tile.serial++;queue?.cancel(id);clear(tile);}
  };
  material.addEventListener('dispose',dispose);
 },sync,expire,get revision(){return revision;},canReplayUntil(end){return pending===0&&end<nextExpiry;},dispose(){
  if(disposed)return;disposed=true;stop();
  for(const tile of tiles.values())clear(tile);
  tiles.clear();empty.dispose();
 }};
}
