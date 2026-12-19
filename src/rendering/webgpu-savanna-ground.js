import {paintYard} from './savanna-yard.js';
import {yardMaterial,yardTufts} from './webgpu-savanna-yard.js';
import {worldSurfaceMap} from './webgpu-world-texture.js';
import * as THREE from 'three';
import {MeshBasicNodeMaterial} from 'three/webgpu';
import {Fn,If,Loop,Break,abs,attribute,cameraPosition,clamp,cross,dFdx,dFdy,dot,float,length,materialReference,max,mix,normalize,normalWorld,positionWorld,pow,reflect,sRGBTransferOETF,shadow,smoothstep,texture,uniform,vec2,vec3,vec4} from 'three/tsl';
import {DESERT_SAND_NORMAL_PATH} from './global-desert-sand.js';
import {canyonWallColor,canyonSandLayer} from './webgpu-canyon-ground.js';
import {CANYON_ROCK_PATH} from './global-canyon-rock.js';
import {assetUrl} from './asset-url.js';
import {sampleGroundSky} from './webgpu-sky-atmosphere.js';
import {DRY_GROUND_MIN_ROUGHNESS} from './global-visual-lighting.js';
import {createGroundFog} from './webgpu-ground-fog.js';
import {groundAtlasGradients} from './webgpu-ground-gradients.js';
import {mappedGroundLighting} from './webgpu-mapped-ground-lighting.js';
import {skyNight} from './sky.js';
import {savannaGroundRecipe} from './webgpu-material-graph-catalog.js';
import {prepareWebGpuTexture} from './webgpu-texture-upload.js';
import {mangroveGroundSeed} from './webgpu-mangrove-ground.js';

export function grassGroundParameters(biome){if(biome==='savanna')return {tint:[1.14,1.09,.97],coverageFloor:.58};if(biome==='grand_river')return {tint:[1.14,1.18,1.05],coverageFloor:.70};if(biome==='canyons')return {tint:[1.0325,.985,.95],coverageFloor:1};throw TypeError('Invalid grass ground biome');}
export function grassGroundBiome(worldBiome){return worldBiome==='sabana'?'savanna':worldBiome==='gran-rio'?'grand_river':worldBiome==='gran-canon'?'canyons':null;}

// Native grass ground: atlas and lighting shared, context mask per chunk.
// Contact AO is not yet represented by this renderer.
export async function createWebGpuSavannaGround({village=null,worldSeed=0,signal,fetchImpl=globalThis.fetch,imageLoader=null,renderer=null,light=null,shadows=false,shadowNode=null,environment=null,contact=null,roots=null,biome='savanna'}={}){
 if(!['savanna','grand_river','canyons'].includes(biome)||renderer!==null&&(!renderer?.backend?.isWebGPUBackend||typeof renderer.initTexture!=='function'||typeof renderer.backend.device?.queue?.onSubmittedWorkDone!=='function')||imageLoader!==null&&typeof imageLoader!=='function'||light!==null&&!light?.isDirectionalLight||shadowNode!==null&&(!shadows||!light||!shadowNode.isShadowNode||shadowNode.light!==light)||environment!==null&&(!environment.day?.isTextureNode||!environment.dark?.isTextureNode||!environment.blend?.isNode||!environment.night?.isNode))throw TypeError('Invalid grass ground options');
 if(contact!==null&&!contact?.node?.isNode)throw TypeError('Invalid ground contact node');
 const response=await fetchImpl(assetUrl('/content/ground-materials.json'),{signal});if(!response.ok)throw Error('Ground material catalogue unavailable');const tiles=await response.json(),tile=tiles[biome];
 if(!tile?.base||!tile.normal||!tile.arh||![tile.scale,tile.normalBoost,tile.relief].every(Number.isFinite))throw Error('Invalid savanna ground material');
 const bitmaps=[],atlases=[];let closed=false,lastSeed,grassLeases=0,atlasesDisposed=false;
 // Grass borrows the ground atlas. Its owner must defer lease release until
 // pending admissions and GPU draws finish; disposing the ground alone cannot
 // free textures still in use by that admitted presentation.
 function releaseAtlases(){if(!closed||grassLeases||atlasesDisposed)return;atlasesDisposed=true;for(const atlas of atlases)atlas.dispose();for(const bitmap of bitmaps)bitmap.close?.();}
 const canyonMaterial = biome === 'canyons';
 const riverMaterial = biome === 'grand_river';
 const texturePaths=[tile.base,tile.normal,tile.arh];
 if(riverMaterial){
  const soil=tiles.canyons;
  if(!soil?.base||!soil.normal||!soil.arh)throw Error('Invalid Gran Río soil material');
  texturePaths.push(soil.base,soil.normal,soil.arh);
 }
 if(canyonMaterial)texturePaths.push(CANYON_ROCK_PATH,DESERT_SAND_NORMAL_PATH,'/assets/visual-lab/aerial_beach_01-color.png');
 try{for(const url of texturePaths){const atlas=await worldSurfaceMap(renderer,url,signal,{imageLoader,fetchImpl}),bitmap=atlas.image;atlas.wrapS=atlas.wrapT=THREE.RepeatWrapping;atlas.minFilter=THREE.LinearMipmapLinearFilter;atlas.magFilter=THREE.LinearFilter;atlas.anisotropy=8;atlas.flipY=false;atlas.needsUpdate=true;if(renderer)await prepareWebGpuTexture({renderer,texture:atlas,signal,release(){atlas.dispose();bitmap.close?.();}});bitmaps.push(bitmap);atlases.push(atlas);}}
 catch(error){for(const atlas of atlases)atlas.dispose();for(const bitmap of bitmaps)bitmap.close?.();throw error;}
 const field=biome==='savanna'?paintYard(village,worldSeed):null;
 let yard=null;
 if(field){
  yard=new THREE.DataTexture(field.pixels,field.size,field.size,THREE.RGBAFormat);
  yard.minFilter=yard.magFilter=THREE.LinearFilter;
  yard.needsUpdate=true;
 }
 const parameters=grassGroundParameters(biome),night=uniform(0),seed=uniform(new THREE.Vector2()),grassTint=uniform(new THREE.Vector3(...parameters.tint)),coverageFloor=uniform(parameters.coverageFloor),canyon=uniform(biome==='canyons'?1:0),tileScale=uniform(canyonMaterial ? .08 : tile.scale),normalBoost=uniform(tile.normalBoost),relief=uniform(tile.relief),sunDirection=uniform(new THREE.Vector3(-.82,.52,.31).normalize()),visibility=shadows&&light?(shadowNode??shadow(light)).r:float(1),mask=materialReference('_wgGroundMask','texture'),min=materialReference('_wgGroundMin','vec2');
 const tufts=field?yardMaterial(night,visibility):null;
 const fog=canyonMaterial?createGroundFog():null;
 const lighting=mappedGroundLighting(biome,night,visibility);
 const contactAO=contact?.node??float(1),grassNightLight=uniform(1.12),grassExposure=uniform(1);
 const groundColor=Fn(()=>{
  const world=positionWorld,geometric=normalize(normalWorld),view=normalize(cameraPosition.sub(world)),context=mask.context({getUV:()=>world.xz.sub(min).div(1.5).add(1.5).div(35)}),rotatedXZ=vec2(world.x.mul(.8).add(world.z.mul(.6)),world.x.mul(-.6).add(world.z.mul(.8))),baseUv=rotatedXZ.mul(tileScale).add(seed),footprint=max(length(dFdx(world)),length(dFdy(world))),up=smoothstep(.3,.82,geometric.y),canyonFlat=smoothstep(.74,.96,geometric.y),wear=context.a.mul(up),soilWeight=smoothstep(.12,.70,wear),reliefMask=riverMaterial?up.mul(soilWeight.oneMinus()):mix(up,canyonFlat,canyon),reliefFade=smoothstep(.065,.20,footprint).oneMinus(),tangent=normalize(vec3(.8,0,.6).sub(geometric.mul(dot(vec3(.8,0,.6),geometric)))),bitangent=normalize(cross(geometric,tangent));
  const {dx,dy}=groundAtlasGradients(baseUv);
  const nvRelief=max(abs(dot(view,geometric)),.36),ray=vec2(dot(view,tangent),dot(view,bitangent).negate()).div(nvRelief).mul(relief).mul(tileScale).mul(reliefFade).mul(reliefMask),p=baseUv.add(ray.mul(.45)).toVar(),depth=float(0).toVar();
  If(reliefFade.greaterThan(.01).and(reliefMask.greaterThan(.01)),()=>{Loop(8,()=>{const h=texture(atlases[2],p).grad(dx,dy).b;If(depth.greaterThanEqual(float(1).sub(h)),()=>Break());p.subAssign(ray.div(8));depth.addAssign(.125);});});
  const tex=texture(atlases[0],p).grad(dx,dy).rgb.mul(grassTint).mul(mix(context.g.mul(.12).add(.94),1,canyon)),mapN=texture(atlases[1],p).grad(dx,dy).rgb.mul(2).sub(1),arh=texture(atlases[2],p).grad(dx,dy).rgb,cover=mix(coverageFloor,1,smoothstep(.15,.64,context.r)).mul(wear.mul(.91).oneMinus()),amount=mix(cover,canyonFlat,canyon).clamp(0,1);
  const vertexColor=attribute('color','vec3');
  const original=canyonMaterial ? canyonWallColor(world,geometric,canyonFlat,vertexColor,atlases[3]) : vertexColor;
  const baseColor=clamp(mix(original,tex,amount),0,1),fade=smoothstep(.12,.60,footprint).oneMinus(),baseNormal=normalize(tangent.mul(mapN.x.mul(normalBoost).mul(amount).mul(fade)).add(bitangent.mul(mapN.y.mul(normalBoost).mul(amount).mul(fade))).add(geometric.mul(max(mapN.z,.08)))),baseRough=max(DRY_GROUND_MIN_ROUGHNESS,mix(.92,clamp(arh.g,.26,.99),amount)),baseAO=mix(1,mix(.45,1,arh.r),amount);
  const surface=canyonMaterial
   ? canyonSandLayer({world,rotatedXZ,seed,flat:canyonFlat,footprint,geometric,tangent,bitangent,fade,
                      color:baseColor,normal:baseNormal,rough:baseRough,ao:baseAO,sandNormal:atlases[4],sandBase:atlases[5]})
   : {color:baseColor,normal:baseNormal,rough:baseRough,ao:baseAO};
  if(field){
   const garden=texture(yard,world.xz.sub(vec2(field.x,field.z)).div(field.span).add(.5));
   const variation=garden.b;
   const blend=garden.a.mul(up);
   const detail=tex.g.sub(.5);
   const footpath=smoothstep(.15,.83,garden.r.add(detail.mul(.62)));
   const straw=tex.mul(mix(vec3(.94,.88,.79),vec3(.52,.67,.47),smoothstep(.13,.74,variation)));
   const ochre=vec3(.64,.462,.302).mul(arh.r.mul(.26).add(.82)).mul(detail.mul(.77).add(1));
   const soil=mix(straw,ochre,footpath);
   const distanceTint=mix(vec3(.95,.90,.83),vec3(.68,.75,.59),smoothstep(.26,.76,context.g));
   surface.color=mix(surface.color.mul(distanceTint),soil,blend);
   surface.color=surface.color.mul(garden.g.mul(blend).mul(.53).oneMinus());
   surface.ao=surface.ao.mul(variation.mul(.28).mul(blend).oneMinus());
  }
  if(riverMaterial){
   const soilUv=rotatedXZ.mul(.2).add(seed),dx=dFdx(soilUv),dy=dFdy(soilUv);
   const color=surface.color.toVar(),normal=surface.normal.toVar(),rough=surface.rough.toVar(),ao=surface.ao.toVar();
   If(soilWeight.greaterThan(.001),()=>{
    const dirt=texture(atlases[3],soilUv).grad(dx,dy).rgb;
    const map=texture(atlases[4],soilUv).grad(dx,dy).rgb.mul(2).sub(1);
    const soilArh=texture(atlases[5],soilUv).grad(dx,dy).rgb;
    const soilNormal=normalize(tangent.mul(map.x.mul(.65).mul(fade)).add(bitangent.mul(map.y.mul(.65).mul(fade))).add(geometric.mul(max(map.z,.08))));
    color.assign(mix(color,dirt.mul(vec3(.68,.60,.48)),soilWeight));
    normal.assign(normalize(mix(normal,soilNormal,soilWeight)));
    rough.assign(mix(rough,max(.86,soilArh.g),soilWeight));
    ao.assign(mix(ao,mix(.65,1,soilArh.r),soilWeight));
   });
   Object.assign(surface,{color,normal,rough,ao});
  }
  const {normal,rough,ao}=surface,albedo=pow(surface.color,2.2),half=normalize(view.add(sunDirection)),nv=max(dot(normal,view),.015),nl=max(dot(normal,sunDirection),0),nh=max(dot(normal,half),0),a=max(.045,rough.mul(rough)),a2=a.mul(a),den=nh.mul(nh).mul(a2.sub(1)).add(1),distribution=a2.div(max(den.mul(den).mul(Math.PI),.0001)),k=rough.add(1).mul(rough.add(1)).mul(.125),geometry=nv.div(nv.mul(k.oneMinus()).add(k)).mul(nl.div(nl.mul(k.oneMinus()).add(k))),fresnel=vec3(.04).add(vec3(.96).mul(pow(clamp(dot(half,view),0,1).oneMinus(),5))),brdf=fresnel.oneMinus().mul(albedo).div(Math.PI).add(fresnel.mul(distribution).mul(geometry).div(max(nv.mul(max(nl,.001)).mul(4),.001))).mul(nl),sun=lighting.sun,ambient=lighting.ambient(normal);
  let lit=brdf.mul(sun).mul(visibility.mul(.93).add(.07)).mul(mix(.48,1,ao)).add(albedo.mul(ambient).mul(ao).mul(contactAO).mul(clamp(normal.y,0,1).mul(.24).add(.76)));
  if(environment){const direction=normalize(reflect(view.negate(),normal)),reflection=sampleGroundSky(environment,direction,rough,night),groundFresnel=pow(float(1).sub(clamp(dot(normal,view),0,1)),5).mul(.96).add(.04);const spec=reflection.mul(groundFresnel).mul(float(1).sub(rough.mul(.72))).mul(.48);lit=lit.add((surface.reflectionScale?spec.mul(surface.reflectionScale):spec).mul(ao).mul(contactAO));}
  const filmic=pow(clamp(lit.mul(lit.mul(2.51).add(.03)).div(lit.mul(lit.mul(2.43).add(.59)).add(.14)),0,1),1/2.2);return pow(filmic,2.2);
 })();
 function output(linear){
  const display=sRGBTransferOETF(linear);
  return vec4(fog?fog.apply(display):display,1);
 }
 const ordinary=output(groundColor),mapped=roots?output(roots.shade(groundColor)):ordinary;
 const recipe=savannaGroundRecipe({textures:atlases.slice(0,3),canyonLayers:canyonMaterial ? atlases.slice(3) : null,riverLayers:riverMaterial ? atlases.slice(3) : null,scale:tileScale.value,normalBoost:tile.normalBoost,relief:tile.relief,light,shadowNode,shadows,environment});
 return {acquireGrassResources(){if(closed)throw Error('Ground provider disposed');grassLeases++;let released=false;return Object.freeze({atlas:atlases[0],seed,scale:tileScale,night,nightLight:grassNightLight,exposure:grassExposure,sunDirection,shadowVisibility:visibility,release(){if(released)return;released=true;grassLeases--;releaseAtlases();}});},create(payload,{local=true}={}){if(closed)throw Error('Ground provider disposed');if(!Number.isSafeInteger(payload?.cx)||!Number.isSafeInteger(payload?.cz)||payload.groundMask!==undefined&&(!(payload.groundMask instanceof Uint8Array)||payload.groundMask.length!==35*35*4))throw TypeError('Invalid savanna ground mask');const data=payload.groundMask??new Uint8Array([128,128,166,0]),size=payload.groundMask?35:1,groundMask=new THREE.DataTexture(data,size,size,THREE.RGBAFormat);groundMask.minFilter=groundMask.magFilter=THREE.LinearFilter;groundMask.generateMipmaps=false;groundMask.needsUpdate=true;const material=new MeshBasicNodeMaterial(recipe.structural.state);if(field)material.userData.attachVerge=mesh=>{
   const strip=yardTufts(field,payload,tufts);
   for(const part of strip){mesh.add(part);material.addEventListener('dispose',()=>part.geometry.dispose());}
  };
  material._wgGroundMask=groundMask;material._wgGroundMin=new THREE.Vector2(payload.cx*48-24,payload.cz*48-24);material.outputNode=local?mapped:ordinary;if(local)roots?.bind(material,payload.cx,payload.cz);material.addEventListener('dispose',()=>groundMask.dispose());return material;},update(state){if(closed)throw Error('Ground provider disposed');night.value=skyNight(state);fog?.update(night.value);const value=String(state.seed);if(value!==lastSeed){seed.value.copy(mangroveGroundSeed(value));lastSeed=value;}if(light)sunDirection.value.copy(light.position).sub(light.target.position).normalize();},dispose(){if(closed)return;closed=true;yard?.dispose();tufts?.dispose();releaseAtlases();}};
}
