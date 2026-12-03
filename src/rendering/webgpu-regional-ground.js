import {BufferAttribute,BufferGeometry,Color,DataTexture,DoubleSide,Group,LinearFilter,LinearMipmapLinearFilter,Mesh,RGBAFormat,SRGBColorSpace} from 'three';
import {float,mix,positionView,positionWorld,pow,sRGBTransferOETF,smoothstep,texture,uniform,uv,vec3,vec4} from 'three/tsl';
import {BIOME_IDS} from '../world/biome-ids.js';
import {assetUrl} from './asset-url.js';
import {approvedVisualSearch} from './approved-visual-profile.js';
import {farVegetationProfile,farGroundReviewOverrides} from './far-vegetation-profile.js';
import {configureNativeFarSeamGeometry} from './far-ground-seam-geometry.js';
import {skyNight} from './sky.js';
import {nativeFarInitialCenter,nativeFarRegionRequest} from '../../tools/experiments/far-region-tracker.js';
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

// One worker-built regional grid can serve several resident rectangles. Its
// geometry and mask stay leased until the final submitted root retires.
export function createWebGpuRegionalGround({state,profile,quality,ground,load=loadFarSceneData,
 readSpecies=async(biome,signal)=>{
  const response=await fetch(assetUrl('/content/far-vegetation.json'),{signal});
  if(!response.ok)throw Error('Regional tree bases unavailable');
  return (await response.json()).biomes[biome];
 }}){
 const biome=BIOME_IDS[state.biome];
 const options=farVegetationProfile({biome,quality},farGroundReviewOverrides(biome,approvedVisualSearch(state.biome)));
 const night=uniform(0),fogColor=uniform(new Color()),dayFog=new Color(options.fogDayColor),nightFog=new Color(options.fogNightColor);
 let species=null,cache=null,previousNight=-1,closed=false;
 function update(){
  const value=skyNight(state);
  if(value!==previousNight){previousNight=value;night.value=value;fogColor.value.copy(dayFog).lerp(nightFog,value).convertLinearToSRGB();}
 }
 function drop(entry){
  if(entry&&--entry.refs===0){entry.geometry.dispose();entry.mask.dispose();}
 }
 async function build({target,terrain,signal}){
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
   const entry={key,field,geometry:regionalGeometry(field,map),mask,refs:1};
   drop(cache);cache=entry;
  }
  const entry=cache,{field}=entry;
  entry.refs++;
  const root=new Group(),ownedMaterials=[];
  let seamGeometry=null;
  const release=()=>{seamGeometry?.dispose();for(const m of ownedMaterials)m.dispose();drop(entry);};
  try{
   const {positions,indices,bounds,nx,nz,contactCells}=field;
   const seam=await load({spatialTerrain:terrain,nearBounds:target.bounds,ground:{positions,indices,bounds,nx,nz,contactCells}},{signal,workerFactory:seamWorker});
   if(signal.aborted||closed)throw new DOMException('Regional seam cancelled','AbortError');
   const [x0,z0,x1,z1]=target.bounds;
   function material(isSeam){
    const m=ground.createFarMaterial?ground.createFarMaterial():ground.create({cx:0,cz:0});ownedMaterials.push(m);
    if(isSeam)m.side=DoubleSide;
    else m.maskNode=positionWorld.x.lessThan(x0).or(positionWorld.x.greaterThan(x1)).or(positionWorld.z.lessThan(z0)).or(positionWorld.z.greaterThan(z1));
    const water=biome==='grand_river'?[.30,.44,.48]:field.colorMap.waterColor;
    const wet=smoothstep(.45,.55,texture(entry.mask,uv()).a);
    const rgb=mix(m.outputNode.rgb,sRGBTransferOETF(pow(vec3(...water),2.2).mul(mix(vec3(1),vec3(.187675676,.302022472,.661818182),night))),wet);
    m.outputNode=vec4(mix(rgb,fogColor,smoothstep(float(options.fogStart),float(options.fogEnd),positionView.z.negate())),1);
    return m;
   }
   seamGeometry=regionalGeometry(seam.data,field.colorMap);
   root.name='native-regional-ground';
   root.add(new Mesh(entry.geometry,material(false)),new Mesh(seamGeometry,material(true)));
   root.updateMatrixWorld(true);
   return {root,release};
  }catch(error){release();throw error;}
 }
 return {build,update,dispose(){closed=true;drop(cache);cache=null;}};
}