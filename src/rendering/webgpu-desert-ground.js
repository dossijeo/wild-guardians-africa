import {createVillageYard} from './webgpu-village-yard.js';
import {worldSurfaceMap} from './webgpu-world-texture.js';
import * as THREE from 'three';
import {MeshBasicNodeMaterial} from 'three/webgpu';
import {Fn,abs,attribute,cameraPosition,clamp,cross,dFdx,dFdy,dot,float,length,materialReference,max,min,mix,normalize,normalWorld,positionWorld,pow,reflect,sRGBTransferOETF,shadow,sign,smoothstep,texture,uniform,vec2,vec3,vec4} from 'three/tsl';
import {assetUrl} from './asset-url.js';
import {sampleGroundSky} from './webgpu-sky-atmosphere.js';
import {createGroundFog} from './webgpu-ground-fog.js';
import {skyNight} from './sky.js';
import {desertGroundRecipe} from './webgpu-material-graph-catalog.js';
import {prepareWebGpuTexture} from './webgpu-texture-upload.js';
import {mangroveGroundSeed} from './webgpu-mangrove-ground.js';
import {DESERT_SAND_NORMAL_PATH} from './global-desert-sand.js';
import {desertToonColor,desertMaterialNoise} from './webgpu-desert-toon.js';

// Desert's authored legacy material modulates the existing vertex-coloured
// dunes with a subtle sand atlas. Terrain and collision stay authoritative.
export async function createWebGpuDesertGround({village=null,worldSeed=0,signal,fetchImpl=globalThis.fetch,imageLoader=null,renderer=null,light=null,environment=null,contact=null,roots=null,shadows=false,shadowNode=null}={}){
 if(renderer!==null&&(!renderer?.backend?.isWebGPUBackend||typeof renderer.initTexture!=='function'||typeof renderer.backend.device?.queue?.onSubmittedWorkDone!=='function')||imageLoader!==null&&typeof imageLoader!=='function'||typeof shadows!=='boolean'||light!==null&&!light?.isDirectionalLight||environment!==null&&(!environment.day?.isNode||!environment.dark?.isNode||!environment.night?.isNode||!environment.blend?.isNode)||shadowNode!==null&&(!shadows||!light||!shadowNode.isShadowNode||shadowNode.light!==light))throw TypeError('Invalid desert ground options');
 if(contact!==null&&!contact?.node?.isNode)throw TypeError('Invalid ground contact node');
 const response=await fetchImpl(assetUrl('/content/ground-materials.json'),{signal});if(!response.ok)throw Error('Ground material catalogue unavailable');const source=(await response.json()).desert;
 if(!Number.isFinite(source?.blend))throw Error('Invalid desert ground material');
 const tile={scale:1/30,blend:source.blend,normalBoost:1,jitter:0};
 const bitmaps=[],atlases=[];let closed=false,lastSeed;
 try{for(const url of [DESERT_SAND_NORMAL_PATH]){const atlas=await worldSurfaceMap(renderer,url,signal,{imageLoader,fetchImpl}),bitmap=atlas.image;atlas.wrapS=atlas.wrapT=THREE.RepeatWrapping;atlas.minFilter=THREE.LinearMipmapLinearFilter;atlas.magFilter=THREE.LinearFilter;atlas.anisotropy=8;atlas.flipY=false;atlas.needsUpdate=true;if(renderer)await prepareWebGpuTexture({renderer,texture:atlas,signal,release(){atlas.dispose();bitmap.close?.();}});bitmaps.push(bitmap);atlases.push(atlas);}}
 catch(error){for(const atlas of atlases)atlas.dispose();for(const bitmap of bitmaps)bitmap.close?.();throw error;}
 const normalDetail=uniform(1),night=uniform(0),seed=uniform(new THREE.Vector2()),sunDirection=uniform(new THREE.Vector3(-.82,.52,.31).normalize()),visibility=shadows&&light?(shadowNode??shadow(light)).r:float(1),mask=materialReference('_wgGroundMask','texture'),minPoint=materialReference('_wgGroundMin','vec2');
 // Match the original neutral detail and normal once grain is subpixel.
 const yard=createVillageYard('desert',village,worldSeed,night,visibility);
 const groundColor=Fn(()=>{
  const world=positionWorld,geometric=normalize(normalWorld),view=normalize(cameraPosition.sub(world));
  const maskUV=world.xz.sub(minPoint).div(1.5).add(1.5).div(35),context=mask.context({getUV:()=>maskUV});
  const uv=vec2(world.x.mul(.8).add(world.z.mul(.6)),world.x.mul(-.6).add(world.z.mul(.8))).mul(tile.scale).add(seed);
  const dp1=dFdx(world),dp2=dFdy(world),span=max(length(dp1),length(dp2));
  const grainFade=smoothstep(.018,.075,span).oneMinus(),detail=smoothstep(.15,.65,span).oneMinus();
  const up=smoothstep(.45,.90,geometric.y),wear=context.a.mul(up),original=attribute('color','vec3');
  // The approved sand leaves the detail colour neutral and samples its relief atlas.
  const paint=original.mul(1+.30*(.94-1)).mul(context.g.sub(.5).mul(.035).add(1).sub(grainFade.mul(.08*.028))).mul(mix(vec3(1),vec3(.99,.975,.955),wear.mul(.25)));
  const dune=mix(original,paint,tile.blend);
  const garden=yard?.sample(world);
  // Keep the dunes golden in morning light and soften the yellow with a little blue.
  const sand=yard?yard.paint(dune.mul(vec3(.97,1,1.18)),world,up,garden):dune;
  const albedo=pow(clamp(sand,0,1),2.2);
  const mapN=texture(atlases[0],uv).grad(dFdx(uv),dFdy(uv)).rgb.mul(2).sub(1);
  const axis=vec3(.8,0,.6),tangent=normalize(axis.sub(geometric.mul(dot(geometric,axis)))),bitangent=normalize(cross(geometric,tangent));
  const track=garden?mix(wear,garden.r,garden.a):wear;
  const strength=up.mul(.65).mul(track.mul(.8).oneMinus()).mul(normalDetail).mul(detail);
  const mapped=normalize(tangent.mul(mapN.x).add(bitangent.mul(mapN.y)).mul(strength).add(geometric.mul(max(mapN.z,.08))));
  const height=desertMaterialNoise(world.mul(.18)).mul(.85).add(desertMaterialNoise(world.mul(.43)).mul(.22));
  const r1=cross(dp2,geometric),r2=cross(geometric,dp1),det=dot(dp1,r1);
  const gradient=r1.mul(dFdx(height)).add(r2.mul(dFdy(height))).mul(sign(det));
  const fade=smoothstep(.25,1.2,span).oneMinus().mul(up).mul(track.mul(.70).oneMinus());
  const normal=abs(det).greaterThan(1e-8).select(normalize(mapped.mul(abs(det)).sub(gradient.mul(fade))),mapped);
  const rough=float(.98);let reflected=vec3(0);if(environment){const direction=normalize(reflect(view.negate(),normal));reflected=sampleGroundSky(environment,direction,rough,environment.night);}
  const color=desertToonColor({albedo,normal,view,sun:sunDirection,roughness:rough,visibility,night,world,sandGeometryNormal:geometric,reflection:reflected});return pow(color,2.2);
 })();
 const fog=createGroundFog();
 const display=linear=>vec4(fog.apply(sRGBTransferOETF(linear)),1);
 const ordinary=display(groundColor);
 const mapped=roots?display(roots.shade(groundColor)):ordinary;
 const recipe=desertGroundRecipe({textures:atlases,scale:tile.scale,blend:tile.blend,normalBoost:tile.normalBoost,jitter:tile.jitter,light,shadowNode,shadows,environment:environment!==null});
 return {yard,get detailStrength(){return normalDetail.value;},setQuality(quality){if(closed)throw Error('Ground provider disposed');if(!['muy_baja','baja','media','alta'].includes(quality))throw TypeError('Invalid ground quality');normalDetail.value=quality==='muy_baja'?.6:1;},create(payload,{local=true}={}){if(closed)throw Error('Ground provider disposed');if(!Number.isSafeInteger(payload?.cx)||!Number.isSafeInteger(payload?.cz)||payload.groundMask!==undefined&&(!(payload.groundMask instanceof Uint8Array)||payload.groundMask.length!==35*35*4))throw TypeError('Invalid desert ground mask');const data=payload.groundMask??new Uint8Array([0,128,0,0]),size=payload.groundMask?35:1,groundMask=new THREE.DataTexture(data,size,size,THREE.RGBAFormat);groundMask.minFilter=groundMask.magFilter=THREE.LinearFilter;groundMask.generateMipmaps=false;groundMask.needsUpdate=true;const material=new MeshBasicNodeMaterial(recipe.structural.state);material._wgGroundMask=groundMask;material._wgGroundMin=new THREE.Vector2(payload.cx*48-24,payload.cz*48-24);material.outputNode=local?mapped:ordinary;if(local)roots?.bind(material,payload.cx,payload.cz);material.addEventListener('dispose',()=>groundMask.dispose());return material;},update(state){if(closed)throw Error('Ground provider disposed');night.value=skyNight(state);fog.update(night.value);const value=String(state.seed);if(value!==lastSeed){seed.value.copy(mangroveGroundSeed(value));lastSeed=value;}if(light)sunDirection.value.copy(light.position).sub(light.target.position).normalize();},dispose(){if(closed)return;closed=true;yard?.dispose();for(const atlas of atlases)atlas.dispose();for(const bitmap of bitmaps)bitmap.close?.();}};
}
