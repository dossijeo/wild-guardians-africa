import {BufferAttribute,BufferGeometry,DataTexture,DoubleSide,Group,LinearFilter,LinearMipmapLinearFilter,Mesh,RGBAFormat,SRGBColorSpace} from 'three';
import {positionWorld,texture,uv,vec4} from 'three/tsl';
import {BIOME_IDS} from '../world/biome-ids.js';
import {assetUrl} from './asset-url.js';
import {approvedVisualSearch} from './approved-visual-profile.js';
import {farVegetationProfile,farGroundReviewOverrides} from './far-vegetation-profile.js';
import {configureNativeFarSeamGeometry} from './far-ground-seam-geometry.js';
import {createGroundFog} from './webgpu-ground-fog.js';
import {skyNight} from './sky.js';
import {nativeFarInitialCenter,nativeFarRegionRequest} from '../../tools/experiments/far-region-tracker.js';
import {regionalWetlandSurfaceY} from '../../tools/experiments/regional-wetland-bed.js';
import {farGroundColorUvs} from '../../tools/experiments/far-ground-color-map.js';
import {loadFarSceneData} from '../../tools/experiments/far-scene-loader.js';

const seamWorker=()=>new Worker(new URL('../../tools/experiments/far-ground-seam-worker.js',import.meta.url),{type:'module'});

function regionalGeometry(data,map){
 const geometry=new BufferGeometry();
 geometry.setIndex(new BufferAttribute(data.indices,1));
 geometry.setAttribute('position',new BufferAttribute(data.positions,3));
 geometry.setAttribute('uv',new BufferAttribute(farGroundColorUvs(data.positions,map),2));
 if(data.colors){
  geometry.setAttribute('color',new BufferAttribute(data.colors,3));
  geometry.computeVertexNormals();
 }else{
  configureNativeFarSeamGeometry(geometry,map);
 }
 return geometry;
}

function estuaryGeometry(map,bounds){
 const b=map.bounds,vertices=[],indices=[],y=regionalWetlandSurfaceY;
 const [x0,z0,x1,z1]=bounds.map((v,i)=>i%2?Math.max(b.minZ,Math.min(v,b.maxZ)):Math.max(b.minX,Math.min(v,b.maxX)));
 function strip(left,top,right,bottom){
  if(left>=right||top>=bottom)return;
  const i=vertices.length/3;
  vertices.push(left,y,top,right,y,top,left,y,bottom,right,y,bottom);
  indices.push(i,i+2,i+1,i+1,i+2,i+3);
 }
 strip(b.minX,b.minZ,b.maxX,z0);
 strip(b.minX,z1,b.maxX,b.maxZ);
 strip(b.minX,z0,x0,z1);
 strip(x1,z0,b.maxX,z1);
 const geometry=new BufferGeometry(),positions=new Float32Array(vertices);
 geometry.setAttribute('position',new BufferAttribute(positions,3));
 geometry.setAttribute('uv',new BufferAttribute(farGroundColorUvs(positions,map),2));
 geometry.setIndex(indices);geometry.computeVertexNormals();
 return geometry;
}

// One worker-built regional grid can serve several resident rectangles. Its
// geometry and mask stay leased until the final submitted root retires.
export function createWebGpuRegionalGround({state,profile,quality,ground,waterMaterial=null,load=loadFarSceneData,
 readSpecies=async(biome,signal)=>{
  const response=await fetch(assetUrl('/content/far-vegetation.json'),{signal});
  if(!response.ok)throw Error('Regional tree bases unavailable');
  return (await response.json()).biomes[biome];
 }}){
 const biome=BIOME_IDS[state.biome];
 const options=farVegetationProfile({biome,quality},farGroundReviewOverrides(biome,approvedVisualSearch(state.biome)));
 const fog=createGroundFog(options);
 let species=null,cache=null,previousNight=-1,closed=false;
 function update(){
  const value=skyNight(state);
  if(value!==previousNight){previousNight=value;fog.update(value);}
 }
 function drop(entry){
  if(entry&&--entry.refs===0){entry.geometry.dispose();entry.mask.dispose();entry.estuary?.dispose();}
 }
 async function build({target,terrain,signal,backdropSite}){
  const center=nativeFarInitialCenter({x:target.cx*48,z:target.cz*48},true);
  const key=JSON.stringify([center,terrain]);
  if(cache?.key!==key){
   species??=await readSpecies(biome,signal);
   const groundTreeBases=Object.fromEntries(species.map(s=>[s.slot,s.localBase]));
   const request=nativeFarRegionRequest({biome},profile,center,{...options,metadata:species[0],groundTreeBases,bakedOnly:true});
   const {data}=await load({...request,spatialTerrain:terrain},{signal});
   if(signal.aborted||closed)throw new DOMException('Regional ground cancelled','AbortError');
   const field=data.ground,map=field.colorMap;
   const mask=new DataTexture(map.data,map.width,map.height,RGBAFormat);
   mask.colorSpace=SRGBColorSpace;mask.magFilter=LinearFilter;mask.minFilter=LinearMipmapLinearFilter;mask.generateMipmaps=true;mask.needsUpdate=true;
   const entry={key,field,trees:data.trees,geometry:regionalGeometry(field,map),mask,refs:1};
   if(options.regionalWaterBed){
    try{
     if(!field.waterBed||!waterMaterial?.userData.createRegionalWater)throw Error('Missing regional estuary resources');
     entry.estuary=waterMaterial.userData.createRegionalWater(field.waterBed,true);
     entry.estuary.maskNode=texture(mask,uv()).a.greaterThanEqual(.5);
    }catch(error){drop(entry);throw error;}
   }
   drop(cache);cache=entry;
  }
  const entry=cache,{field}=entry;
  entry.refs++;
  const root=new Group(),ownedMaterials=[];
  let seamGeometry=null,waterGeometry=null;
  const release=()=>{seamGeometry?.dispose();waterGeometry?.dispose();for(const m of ownedMaterials)m.dispose();drop(entry);};
  try{
   const {positions,indices,bounds,nx,nz,contactCells}=field;
   const seam=await load({spatialTerrain:terrain,backdropSite,nearBounds:target.bounds,ground:{positions,indices,bounds,nx,nz,contactCells}},{signal,workerFactory:seamWorker});
   if(signal.aborted||closed)throw new DOMException('Regional seam cancelled','AbortError');
   const [x0,z0,x1,z1]=target.bounds;
   const exterior=positionWorld.x.lessThan(x0).or(positionWorld.x.greaterThan(x1)).or(positionWorld.z.lessThan(z0)).or(positionWorld.z.greaterThan(z1));
   const coverage=texture(entry.mask,uv()).a;
   function land(isSeam){
    const m=ground.createFarMaterial?ground.createFarMaterial():ground.create({cx:0,cz:0},{local:false});ownedMaterials.push(m);
    if(isSeam)m.side=DoubleSide;
    if(entry.estuary)m.maskNode=isSeam?null:exterior;
    else m.maskNode=isSeam?coverage.lessThan(.5):exterior.and(coverage.lessThan(.5));
    m.outputNode=vec4(fog.apply(m.outputNode.rgb),1);
    return m;
   }
   // The regional grid already follows the water level. Share its vertices
   // and split coverage before shading so dry pixels never run the fluid graph.
   function fluid(geometry,isSeam){
    const m=waterMaterial.userData.createRegionalWater();
    ownedMaterials.push(m);
    m.maskNode=isSeam?coverage.greaterThanEqual(.5):exterior.and(coverage.greaterThanEqual(.5));
    m.colorNode=fog.apply(m.colorNode);
    const mesh=new Mesh(geometry,m);
    mesh.receiveShadow=true;mesh.userData.nativeFluid='horizon';
    return mesh;
   }
   seamGeometry=regionalGeometry(seam.data,field.colorMap);
   root.name='native-regional-ground';
   root.add(new Mesh(entry.geometry,land(false)),new Mesh(seamGeometry,land(true)));
   if(entry.estuary){
    waterGeometry=estuaryGeometry(field.colorMap,target.bounds);
    const water=new Mesh(waterGeometry,entry.estuary);
    water.receiveShadow=true;water.userData.nativeFluid='horizon';
    root.add(water);
   }else root.add(fluid(entry.geometry,false),fluid(seamGeometry,true));
   root.updateMatrixWorld(true);
   return {root,release,trees:entry.trees,backdropAltitude:seam.data.backdropAltitude};
  }catch(error){release();throw error;}
 }
 return {build,update,dispose(){closed=true;drop(cache);cache=null;}};
}
