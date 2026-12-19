import {createVillageYard} from './webgpu-village-yard.js';
import {worldSurfaceMap} from './webgpu-world-texture.js';
import * as THREE from 'three';
import {MeshBasicNodeMaterial} from 'three/webgpu';
import {cameraPosition,clamp,cross,dFdx,dFdy,dot,float,length,max,mix,normalize,normalWorld,positionWorld,pow,reflect,sRGBTransferOETF,shadow,smoothstep,texture,uniform,vec2,vec3,vec4} from 'three/tsl';
import {farMangroveComposition} from './webgpu-mangrove-composition.js';
import {createMangroveCache} from './webgpu-mangrove-cache.js';
import {mangroveSubstrateOutput} from './webgpu-mangrove-substrate.js';
import {assetUrl} from './asset-url.js';
import {sampleGroundSky} from './webgpu-sky-atmosphere.js';
import {mappedGroundLighting} from './webgpu-mapped-ground-lighting.js';
import {skyNight} from './sky.js';
import {mangroveGroundRecipe} from './webgpu-material-graph-catalog.js';
import {prepareWebGpuTexture} from './webgpu-texture-upload.js';
import {hashCell} from '../world/terrain.js';

// BiomeGround uses the native terrain view's low 32-bit seed, not TerrainField's string hash.
export function mangroveGroundSeed(seed){const value=Number(seed)>>>0;return new THREE.Vector2(hashCell(value,0,1,417)/4294967296,hashCell(value,1,0,417)/4294967296);}

// Preserve the terrain fallback if a texture or provider cannot be prepared.
// Aborted world startup must still terminate instead of reporting a fallback.
export async function initializeMangroveGround({create,state,signal,onError=()=>{}}={}){
 if(typeof create!=='function'||typeof onError!=='function')throw TypeError('Invalid mangrove ground initialization');
 let ground=null;
 try{ground=await create();ground.update(state);return {ground,error:null};}
 catch(error){ground?.dispose();if(signal?.aborted)throw error;onError(error);return {ground:null,error:String(error?.message??error)};}
}

// Regional substrate and the shared moss material use the same biome lighting.
export async function createWebGpuMangroveGround({village=null,worldSeed=0,signal,fetchImpl=globalThis.fetch,imageLoader=null,renderer=null,light=null,shadows=false,shadowNode=null,environment=null,contact=null,roots=null}={}){
 if(renderer!==null&&(!renderer?.backend?.isWebGPUBackend||typeof renderer.initTexture!=='function'||typeof renderer.backend.device?.queue?.onSubmittedWorkDone!=='function')||imageLoader!==null&&typeof imageLoader!=='function'||shadowNode!==null&&(!shadows||!light||!shadowNode.isShadowNode||shadowNode.light!==light)||environment!==null&&(!environment.day?.isTextureNode||!environment.dark?.isTextureNode||!environment.blend?.isNode||!environment.night?.isNode))throw TypeError('Invalid ground image loader, renderer, shadow node or environment');
 if(contact!==null&&!contact?.node?.isNode)throw TypeError('Invalid ground contact node');
 const response=await fetchImpl(assetUrl('/content/ground-materials.json'),{signal});if(!response.ok)throw Error('Ground material catalogue unavailable');const tile=(await response.json()).mangrove;
 if(!tile?.base||!tile.normal||!tile.arh||!Number.isFinite(tile.scale))throw Error('Invalid mangrove ground material');
 const bitmaps=[],atlases=[];let closed=false,lastSeed,grassLeases=0,atlasesDisposed=false;
 function releaseAtlases(){if(!closed||grassLeases||atlasesDisposed)return;atlasesDisposed=true;for(const atlas of atlases)atlas.dispose();for(const bitmap of bitmaps)bitmap.close?.();}
 try{for(const url of [tile.base,tile.normal,tile.arh]){const atlas=await worldSurfaceMap(renderer,url,signal,{imageLoader,fetchImpl}),bitmap=atlas.image;atlas.wrapS=atlas.wrapT=THREE.RepeatWrapping;atlas.minFilter=THREE.LinearMipmapLinearFilter;atlas.magFilter=THREE.LinearFilter;atlas.anisotropy=8;atlas.flipY=false;atlas.needsUpdate=true;if(renderer)await prepareWebGpuTexture({renderer,texture:atlas,signal,release(){atlas.dispose();bitmap.close?.();}});bitmaps.push(bitmap);atlases.push(atlas);}}
 catch(error){for(const atlas of atlases)atlas.dispose();for(const bitmap of bitmaps)bitmap.close?.();throw error;}
 const night=uniform(0),seed=uniform(new THREE.Vector2()),sunDirection=uniform(new THREE.Vector3(-.82,.52,.31).normalize()),visibility=shadows&&light?(shadowNode??shadow(light)).r:float(1);
 const yard=createVillageYard('mangrove',village,worldSeed,night,visibility);
 const lighting=mappedGroundLighting('mangrove',night,visibility);
 const contactAO=contact?.node??float(1),grassScale=uniform(tile.scale),grassNightLight=uniform(1.12),grassExposure=uniform(1);
 const world=positionWorld,uv=vec2(world.x.mul(.8).add(world.z.mul(.6)),world.x.mul(-.6).add(world.z.mul(.8))).mul(tile.scale).add(seed),tex=texture(atlases[0],uv).rgb.mul(vec3(1,1.03,.96)),mapN=texture(atlases[1],uv).rgb.mul(2).sub(1),arh=texture(atlases[2],uv).rgb;
 // The approved Holly ground recipe softens the moss normal in both UV orientations.
 const mossNormalStrength=tile.normalBoost*.8;
 const geometric=normalize(normalWorld),tangent=normalize(vec3(.8,0,.6).sub(geometric.mul(dot(vec3(.8,0,.6),geometric)))),bitangent=normalize(cross(geometric,tangent)),fade=smoothstep(.12,.60,max(length(dFdx(world)),length(dFdy(world)))).oneMinus(),normal=normalize(tangent.mul(mapN.x.mul(mossNormalStrength).mul(fade)).add(bitangent.mul(mapN.y.mul(mossNormalStrength).mul(fade))).add(geometric.mul(max(mapN.z,.08))));
 function groundLight(tex,normal,rough,ao){
 // patchFernGround grades the linear albedo before lighting and shadows.
 const tinted=yard?yard.paint(tex,world,smoothstep(.72,.93,geometric.y)):tex;
 const linear=pow(clamp(tinted,0,1),2.2);
 const albedo=mix(linear,vec3(1.06,1.02,.91).mul(dot(linear,vec3(.2126,.7152,.0722))),.25);
 const view=normalize(cameraPosition.sub(world)),half=normalize(view.add(sunDirection)),nv=max(dot(normal,view),.015),nl=max(dot(normal,sunDirection),0),nh=max(dot(normal,half),0),a=max(.045,rough.mul(rough)),a2=a.mul(a),den=nh.mul(nh).mul(a2.sub(1)).add(1),distribution=a2.div(max(den.mul(den).mul(Math.PI),.0001)),k=rough.add(1).mul(rough.add(1)).mul(.125),geometry=nv.div(nv.mul(k.oneMinus()).add(k)).mul(nl.div(nl.mul(k.oneMinus()).add(k))),fresnel=vec3(.04).add(vec3(.96).mul(pow(clamp(dot(half,view),0,1).oneMinus(),5))),brdf=fresnel.oneMinus().mul(albedo).div(Math.PI).add(fresnel.mul(distribution).mul(geometry).div(max(nv.mul(max(nl,.001)).mul(4),.001))).mul(nl);
 const sun=lighting.sun,ambient=lighting.ambient(normal);let lit=brdf.mul(sun).mul(visibility.mul(.93).add(.07)).mul(mix(.48,1,ao)).add(albedo.mul(ambient).mul(ao).mul(contactAO).mul(clamp(normal.y,0,1).mul(.24).add(.76)));
 if(environment){const direction=normalize(reflect(view.negate(),normal)),reflection=sampleGroundSky(environment,direction,rough,night),groundFresnel=pow(float(1).sub(clamp(dot(normal,view),0,1)),5).mul(.96).add(.04);lit=lit.add(reflection.mul(groundFresnel).mul(float(1).sub(rough.mul(.72))).mul(.48).mul(ao).mul(contactAO));}
 lit=lit.mul(float(1).sub(visibility.oneMinus().mul(yard ? .21:.93*.45).mul(night.oneMinus())));
 return pow(clamp(lit.mul(lit.mul(2.51).add(.03)).div(lit.mul(lit.mul(2.43).add(.59)).add(.14)),0,1),1/2.2);
 }
 const filmic=groundLight(tex,normal,clamp(arh.g,.5,.99),mix(.45,1,arh.r));
 const groundColor=pow(filmic,2.2),output=vec4(sRGBTransferOETF(groundColor),1);
 const localOutput=roots?vec4(sRGBTransferOETF(roots.shade(groundColor)),1):output;
 const recipe=mangroveGroundRecipe({textures:atlases,scale:tile.scale,normalBoost:tile.normalBoost,light,shadowNode,shadows,environment}),sharedMaterial=new MeshBasicNodeMaterial(recipe.structural.state);sharedMaterial.outputNode=output;sharedMaterial.userData.groundSeed=seed;
 let cache=null,substrateOutput=null,patchOutput=null,farOutput=null;
 return {yard,sharedMaterial,connectSubstrate(mud){
  if(closed||cache||!mud?.map?.isTexture||!mud.normalMap?.isTexture||!mud.roughnessMap?.isTexture)throw Error('Invalid mangrove substrate owner');
  cache=createMangroveCache({moss:atlases[2],soil:mud.roughnessMap,seed,scale:tile.scale});
  const inputs={atlases,mud,uv,sun:sunDirection,visibility,night,environment,groundLight};
  substrateOutput=mangroveSubstrateOutput({...inputs,roots,boost:mossNormalStrength});
  patchOutput=mangroveSubstrateOutput({...inputs,roots,boost:mossNormalStrength,patch:true});
  farOutput=mangroveSubstrateOutput({...inputs,boost:0,
   composition:farMangroveComposition(texture(atlases[2]),texture(mud.roughnessMap),seed,grassScale)});
 },createFarMaterial(){
  if(closed)throw Error('Ground provider disposed');
  const material=new MeshBasicNodeMaterial(recipe.structural.state);
  material.outputNode=farOutput??output;
  return material;
 },get substrateCache(){return cache;},createRegionalMaterial(payload,bank){
  if(!cache||!bank){
   if(!roots)return sharedMaterial;
   const material=new MeshBasicNodeMaterial(recipe.structural.state);
   material.outputNode=localOutput;roots.bind(material,payload.cx,payload.cz);
   return material;
  }
  const material=new MeshBasicNodeMaterial(recipe.structural.state);
  material.outputNode=substrateOutput;
  try{
   cache.attach(material,payload,bank);
   roots?.bind(material,payload.cx,payload.cz);
   material.userData.createMudPatchMaterial=()=>{
    const patch=new MeshBasicNodeMaterial(recipe.structural.state);
    patch.outputNode=patchOutput;
    patch.substrate=material.substrate;
    roots?.bind(patch,payload.cx,payload.cz);
    material.addEventListener('dispose',()=>patch.dispose());
    return patch;
   };
   return material;
  }catch(error){material.dispose();throw error;}
 },acquireGrassResources(){if(closed)throw Error('Ground provider disposed');grassLeases++;let released=false;return Object.freeze({atlas:atlases[0],seed,scale:grassScale,night,nightLight:grassNightLight,exposure:grassExposure,sunDirection,shadowVisibility:visibility,release(){if(released)return;released=true;grassLeases--;releaseAtlases();}});},create(payload,{local=true}={}){if(closed)throw Error('Ground provider disposed');if(!(payload.groundMask instanceof Uint8Array)||payload.groundMask.length!==35*35*4)throw TypeError('Missing confirmed ground mask');const mask=new THREE.DataTexture(payload.groundMask,35,35,THREE.RGBAFormat);mask.minFilter=mask.magFilter=THREE.LinearFilter;mask.generateMipmaps=false;mask.needsUpdate=true;const material=new MeshBasicNodeMaterial(recipe.structural.state);material.outputNode=local?localOutput:output;if(local)roots?.bind(material,payload.cx,payload.cz);material.userData.confirmedGroundMask=mask;material.addEventListener('dispose',()=>mask.dispose());return material;},update(state){if(closed)throw Error('Ground provider disposed');night.value=skyNight(state);const value=String(state.seed);if(value!==lastSeed){seed.value.copy(mangroveGroundSeed(value));lastSeed=value;}if(light)sunDirection.value.copy(light.position).sub(light.target.position).normalize();},dispose(){if(closed)return;closed=true;yard?.dispose();sharedMaterial.dispose();releaseAtlases();}};
}
