import {Group,Mesh} from 'three';
import {nativeTerrainBuffer} from './terrain-geometry.js';
import {HorizonGenerator} from './horizon-generator.js';

// Use the rectangle that actually reached the scene, including on Continue
// or recovery when the camera can be one chunk ahead of the checkpoint.
export function visibleHorizonRegion(residency){
 let x0=Infinity,z0=Infinity,x1=-Infinity,z1=-Infinity,count=0;
 residency.forEachVisibleGround((_,key)=>{
  const [x,z]=key.split(',').map(Number);
  x0=Math.min(x0,x);z0=Math.min(z0,z);x1=Math.max(x1,x);z1=Math.max(z1,z);count++;
 });
 if(!count||count!==(x1-x0+1)*(z1-z0+1))return null;
 const cx=Math.floor((x0+x1)/2),cz=Math.floor((z0+z1)/2);
 return {cx,cz,bounds:[x0*48-24,z0*48-24,x1*48+24,z1*48+24]};
}

const sameRegion=(a,b)=>a===b||!!a&&!!b&&a.bounds.every((v,i)=>v===b.bounds[i]);

export function createWebGpuHorizon({scene,residency,stream,ground,waterMaterial,waterColor,biome,
 admission,wake,onError,regionalGround=null,mountainBackdrop=null,workerFactory=()=>new Worker(new URL('../world/wild-engine/spatial-horizon-worker.js',import.meta.url),{type:'module'})}){
 let generationError=null;
 const abort=new AbortController(),generator=regionalGround?null:new HorizonGenerator({workerFactory,onFallback:error=>{generationError=error;}});
 const color=[1,3,5].map(i=>parseInt(waterColor.slice(i,i+2),16)/255);
 let closed=false,dirty=true,region=null,active=null,prepared=null,pending=false,nextTry=0,failed=null,material=null,backdrop=null;
 function release(item){
  if(!item)return;
  item.root.removeFromParent();
  admission.deferRelease(item.root,()=>{
   if(item.release)item.release();
   else for(const mesh of item.root.children)mesh.geometry.dispose();
  });
 }
 function refreshRegion(){
  if(dirty){region=visibleHorizonRegion(residency);dirty=false;}
  return region;
 }
 const matches=(target,rev)=>!closed&&sameRegion(refreshRegion(),target)&&stream.farVisualRevision()===rev;
 async function prepare(target,revision){
  const recipe=await stream.queryFarVisualChunk({kind:regionalGround?'regionalGroundTerrain':'horizonTerrain',cx:target.cx,cz:target.cz,
   expectedSequence:stream.status().sequence,expectedRevision:revision},{signal:abort.signal});
  if(!recipe||!matches(target,revision))return;
  if(recipe.terrain.biome!==biome)throw Error('Confirmed horizon biome differs from the ground');
  const key=JSON.stringify([target.bounds,recipe.terrain]);
  if(active?.key===key){active.revision=revision;if(regionalGround&&!active.root.visible)wake();return;}
  const candidate={key,revision,target,root:null};
  let retained=false;
  try{
   const backdropSite=mountainBackdrop&&!backdrop?mountainBackdrop.site:undefined;
   if(regionalGround){
    Object.assign(candidate,await regionalGround.build({target,terrain:recipe.terrain,signal:abort.signal,backdropSite}));
   }else{
    if(!generator.plan({key,region:target,state:recipe.terrain,waterColor:color,river:biome==='canyons',backdropSite,
     exteriorWater:true,smoothNormals:biome==='canyons'}))throw generationError??Error('Native horizon generator unavailable');
    await generator.whenReady();
    const data=generator.take(key);
    if(!matches(target,revision))return;
    if(!data)throw generationError??Error('Native horizon geometry unavailable');
    if(backdropSite&&Number.isFinite(data.backdropAltitude))candidate.backdropAltitude=data.backdropAltitude;
    // The far ground has a one-texel neutral mask; world position determines
    // its detail. Retain the same material for every native geometry replacement.
    material??=ground.create({cx:0,cz:0},{local:false});
    const root=new Group();candidate.root=root;
    const terrain=new Mesh(nativeTerrainBuffer(data.terrain),material);
    terrain.receiveShadow=true;terrain.castShadow=biome==='canyons';
    root.name='native-horizon';root.position.set(target.cx*48,0,target.cz*48);root.add(terrain);
    if(data.water.length){
      const water=new Mesh(nativeTerrainBuffer(data.water),waterMaterial);
      water.receiveShadow=true;water.userData.nativeFluid='horizon';root.add(water);
    }
    root.updateMatrixWorld(true);
   }
   if(!matches(target,revision))return;
   candidate.ticket=await admission.prepareTicket(candidate.root,{signal:abort.signal});
   if(matches(target,revision)){prepared=candidate;retained=true;wake();}
  }finally{if(!retained&&candidate.root)release(candidate);}
 }
 return {
  regional:!!regionalGround,
  get trees(){return active?.trees;},
  invalidateRegion(){dirty=true;},
  update(){
   if(closed)return;
   regionalGround?.update();
   const target=refreshRegion(),revision=stream.farVisualRevision();
   if(prepared){
    const item=prepared;prepared=null;
    if(matches(item.target,item.revision)&&item.ticket.valid()){
     const previous=active;active=item;scene.add(item.root);release(previous);failed=null;
     if(mountainBackdrop&&!backdrop&&Number.isFinite(item.backdropAltitude))backdrop=mountainBackdrop.create(item.backdropAltitude);
    }else release(item);
   }
   // A previous river or dune apron must not overlap a newly admitted near
   // chunk while the replacement hole is being prepared.
   if(active)active.root.visible=sameRegion(active.target,target)&&(!regionalGround||active.revision===revision);
   if(!target||!Number.isSafeInteger(revision)||pending||performance.now()<nextTry)return;
   // A single published tile can form a valid rectangle while the opening
   // terrain is still being admitted. Don't build a whole grid around it.
   if(!active&&regionalGround&&residency.visualReady?.()===false)return;
   if(active?.revision===revision&&sameRegion(active.target,target))return;
   const requestKey=target.bounds.join()+'/'+revision;
   if(failed===requestKey)return;
   pending=true;
   void prepare(target,revision).catch(error=>{if(matches(target,revision)){failed=requestKey;onError(error);}}).finally(()=>{
    pending=false;nextTry=performance.now()+100;
   });
  },
  status:()=>({region:active?.root.visible?active.target:null,revision:active?.root.visible?active.revision:null,pending,failed,...(mountainBackdrop?{backdrop:backdrop?.visible??false}:{})}),
  dispose(){
   if(closed)return;
   closed=true;abort.abort();generator?.dispose();regionalGround?.dispose();backdrop?.dispose();
   release(prepared);prepared=null;release(active);active=null;
   if(material)admission.deferCompilations(()=>material.dispose());
  }
 };
}
