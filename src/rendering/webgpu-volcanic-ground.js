import * as THREE from 'three';
import {MeshBasicNodeMaterial} from 'three/webgpu';
import {Fn,If,Loop,Break,abs,cameraPosition,clamp,cross,dFdx,dFdy,dot,float,length,materialReference,max,mix,normalize,normalWorld,positionWorld,pow,property,reflect,sRGBTransferOETF,shadow,smoothstep,texture,uniform,vec2,vec3,vec4} from 'three/tsl';
import {desertMaterialNoise as materialNoise} from './webgpu-desert-toon.js';
import {assetUrl} from './asset-url.js';
import {sampleGroundSky} from './webgpu-sky-atmosphere.js';
import {groundAtlasGradients} from './webgpu-ground-gradients.js';
import {mappedGroundLighting} from './webgpu-mapped-ground-lighting.js';
import {skyNight} from './sky.js';
import {volcanicGroundRecipe} from './webgpu-material-graph-catalog.js';
import {prepareWebGpuTexture} from './webgpu-texture-upload.js';
import {mangroveGroundSeed} from './webgpu-mangrove-ground.js';
import {ashMask} from './global-volcanic-ash.js';
import {volcanicRockTile} from './global-volcanic-rock.js';

// Native volcano ground: atlas and lighting shared, context mask per chunk.
export async function createWebGpuVolcanicGround({signal,fetchImpl=globalThis.fetch,imageLoader=null,renderer=null,light=null,shadows=false,shadowNode=null,environment=null,contact=null,roots=null}={}){
 if(renderer!==null&&(!renderer?.backend?.isWebGPUBackend||typeof renderer.initTexture!=='function'||typeof renderer.backend.device?.queue?.onSubmittedWorkDone!=='function')||imageLoader!==null&&typeof imageLoader!=='function'||light!==null&&!light?.isDirectionalLight||shadowNode!==null&&(!shadows||!light||!shadowNode.isShadowNode||shadowNode.light!==light)||environment!==null&&(!environment.day?.isTextureNode||!environment.dark?.isTextureNode||!environment.blend?.isNode||!environment.night?.isNode))throw TypeError('Invalid volcanic ground options');
 if(contact!==null&&!contact?.node?.isNode)throw TypeError('Invalid ground contact node');
 const response=await fetchImpl(assetUrl('/content/ground-materials.json'),{signal});if(!response.ok)throw Error('Ground material catalogue unavailable');const tile=(await response.json()).volcanoes;
 if(!tile?.base||!tile.normal||!tile.arh||![tile.scale,tile.normalBoost,tile.relief].every(Number.isFinite))throw Error('Invalid volcanic ground material');
 const {scale,relief}=volcanicRockTile;
 const bitmaps=[],atlases=[];let closed=false,lastSeed;
 try{for(const url of [tile.base,tile.normal,tile.arh]){let bitmap;if(imageLoader)bitmap=await imageLoader(assetUrl(url),{signal});else{const image=await fetchImpl(assetUrl(url),{signal});if(!image.ok)throw Error('Volcanic ground texture unavailable');bitmap=await createImageBitmap(await image.blob());}if(signal?.aborted){bitmap.close();throw new DOMException('Ground load cancelled','AbortError');}const atlas=new THREE.Texture(bitmap);atlas.wrapS=atlas.wrapT=THREE.RepeatWrapping;atlas.minFilter=THREE.LinearMipmapLinearFilter;atlas.magFilter=THREE.LinearFilter;atlas.anisotropy=8;atlas.generateMipmaps=true;atlas.flipY=false;atlas.needsUpdate=true;if(renderer)await prepareWebGpuTexture({renderer,texture:atlas,signal,release(){atlas.dispose();bitmap.close();}});bitmaps.push(bitmap);atlases.push(atlas);}}
 catch(error){for(const atlas of atlases)atlas.dispose();for(const bitmap of bitmaps)bitmap.close();throw error;}
 const night=uniform(0),seed=uniform(new THREE.Vector2()),sunDirection=uniform(new THREE.Vector3(-.82,.52,.31).normalize()),visibility=shadows&&light?(shadowNode??shadow(light)).r:float(1),mask=materialReference('_wgGroundMask','texture'),min=materialReference('_wgGroundMin','vec2');
 const lighting=mappedGroundLighting('volcanoes',night,visibility);
 const groundColor=regional=>Fn(()=>{
  const contactAO=regional?float(1):contact?.node??float(1);
  const world=positionWorld,geometric=normalize(normalWorld),view=normalize(cameraPosition.sub(world)),context=mask.context({getUV:()=>world.xz.sub(min).div(1.5).add(1.5).div(35)}),baseUv=vec2(world.x.mul(.8).add(world.z.mul(.6)),world.x.mul(-.6).add(world.z.mul(.8))).mul(scale).add(seed),footprint=max(length(dFdx(world)),length(dFdy(world))),up=smoothstep(.3,.82,geometric.y),reliefFade=smoothstep(.065,.20,footprint).oneMinus(),tangent=normalize(vec3(.8,0,.6).sub(geometric.mul(dot(vec3(.8,0,.6),geometric)))),bitangent=normalize(cross(geometric,tangent));
  const {dx,dy}=groundAtlasGradients(baseUv);
  let field=context.r;
  if(regional){
   const broad=materialNoise(vec3(world.x.mul(.075),7.1,world.z.mul(.075)));
   const edge=materialNoise(vec3(world.x.mul(.24),13.7,world.z.mul(.24)));
   field=broad.mul(.78).add(edge.mul(.22));
  }
  const basePacked=texture(atlases[2],baseUv).grad(dx,dy).rgb;
  const ashCoverage=smoothstep(.39,.66,field).mul(smoothstep(.78,.97,geometric.y))
   .mul(mix(1,.25,smoothstep(.48,.85,basePacked.b)));
  const ash=regional?ashCoverage:property('float','volcanicAsh');
  let p=baseUv;
  if(!regional){
   ash.assign(ashCoverage);
   const reliefMask=up.mul(ash.mul(.85).oneMinus());
   const nvRelief=max(abs(dot(view,geometric)),.36);
   const ray=vec2(dot(view,tangent),dot(view,bitangent).negate()).div(nvRelief).mul(relief*scale).mul(reliefFade).mul(reliefMask);
   p=baseUv.toVar();
   If(reliefFade.greaterThan(.01).and(reliefMask.greaterThan(.01)),()=>{
    p.addAssign(ray.mul(.45));
    const previous=vec2(p).toVar(),previousError=float(0).toVar(),depth=float(0).toVar();
    Loop(8,()=>{
     const height=texture(atlases[2],p).grad(dx,dy).b;
     const error=height.oneMinus().sub(depth).toVar();
     If(error.lessThanEqual(0),()=>{
      If(depth.greaterThan(0),()=>{p.assign(mix(previous,p,clamp(previousError.div(max(previousError.sub(error),.00001)),0,1)));});
      Break();
     });
     previous.assign(p);previousError.assign(error);p.subAssign(ray.div(8));depth.addAssign(.125);
    });
   });
  }
  const tex=texture(atlases[0],p).grad(dx,dy).rgb;
  const arh=regional?basePacked:texture(atlases[2],p).grad(dx,dy).rgb;
  const weights=vec3(.2126,.7152,.0722);
  const charcoal=mix(vec3(1.10,.99,.88).mul(dot(tex,weights)),tex,.18);
  let paint=pow(max(charcoal,vec3(.001)),.91),normal=geometric;
  if(!regional){
   paint=paint.mul(context.g.mul(.12).add(.94));
   const mapN=texture(atlases[1],p).grad(dx,dy).rgb.mul(2).sub(1);
   const strength=smoothstep(.12,.60,footprint).oneMinus().mul(tile.normalBoost).mul(ash.mul(.82).oneMinus());
   normal=normalize(tangent.mul(mapN.x.mul(strength)).add(bitangent.mul(mapN.y.mul(strength))).add(geometric.mul(max(mapN.z,.08))));
  }
  paint=mix(paint,vec3(.30,.285,.265).mul(dot(paint,weights).mul(.38).add(.86)),ash.mul(.78));
  const rough=mix(clamp(arh.g,.26,.99),.96,ash.mul(.8)),ao=mix(mix(.45,1,arh.r),1,ash.mul(.65));
  const albedo=pow(clamp(paint,0,1),2.2),half=normalize(view.add(sunDirection)),nv=max(dot(normal,view),.015),nl=max(dot(normal,sunDirection),0),nh=max(dot(normal,half),0),a=max(.045,rough.mul(rough)),a2=a.mul(a),den=nh.mul(nh).mul(a2.sub(1)).add(1),distribution=a2.div(max(den.mul(den).mul(Math.PI),.0001)),k=rough.add(1).mul(rough.add(1)).mul(.125),geometry=nv.div(nv.mul(k.oneMinus()).add(k)).mul(nl.div(nl.mul(k.oneMinus()).add(k))),fresnel=vec3(.04).add(vec3(.96).mul(pow(clamp(dot(half,view),0,1).oneMinus(),5))),brdf=fresnel.oneMinus().mul(albedo).div(Math.PI).add(fresnel.mul(distribution).mul(geometry).div(max(nv.mul(max(nl,.001)).mul(4),.001))).mul(nl),sun=lighting.sun,ambient=lighting.ambient(normal);
  let lit=brdf.mul(sun).mul(visibility.mul(.93).add(.07)).mul(mix(.48,1,ao)).add(albedo.mul(ambient).mul(ao).mul(contactAO).mul(clamp(normal.y,0,1).mul(.24).add(.76)));
  if(environment){const direction=normalize(reflect(view.negate(),normal)),reflection=sampleGroundSky(environment,direction,rough,night),groundFresnel=pow(float(1).sub(clamp(dot(normal,view),0,1)),5).mul(.96).add(.04);lit=lit.add(reflection.mul(groundFresnel).mul(float(1).sub(rough.mul(.72))).mul(.48).mul(ao).mul(contactAO));}
  const filmic=pow(clamp(lit.mul(lit.mul(2.51).add(.03)).div(lit.mul(lit.mul(2.43).add(.59)).add(.14)),0,1),1/2.2);return pow(filmic,2.2);
 })();
 const linear=groundColor(false),ordinary=vec4(sRGBTransferOETF(linear),1);
 const result=roots?vec4(sRGBTransferOETF(roots.shade(linear)),1):ordinary;
 const farResult=vec4(sRGBTransferOETF(groundColor(true)),1);
 const recipe=volcanicGroundRecipe({textures:atlases,scale,normalBoost:tile.normalBoost,relief,light,shadowNode,shadows,environment});
 return {createFarMaterial(){
  if(closed)throw Error('Ground provider disposed');
  const material=new MeshBasicNodeMaterial(recipe.structural.state);
  material.outputNode=farResult;
  return material;
 },create(payload,{local=true}={}){
  if(closed)throw Error('Ground provider disposed');
  if(!Number.isSafeInteger(payload?.cx)||!Number.isSafeInteger(payload?.cz)||payload.groundMask!==undefined&&(!(payload.groundMask instanceof Uint8Array)||payload.groundMask.length!==35*35*4))throw TypeError('Invalid volcanic ground mask');
  const minX=payload.cx*48-24,minZ=payload.cz*48-24;
  const data=payload.groundMask??new Uint8Array(35*35*4).fill(128);
  const groundMask=new THREE.DataTexture(ashMask(data,{minX,minZ}),35,35,THREE.RGBAFormat);
  groundMask.minFilter=groundMask.magFilter=THREE.LinearFilter;groundMask.generateMipmaps=false;groundMask.needsUpdate=true;
  const material=new MeshBasicNodeMaterial(recipe.structural.state);
  material._wgGroundMask=groundMask;
  material._wgGroundMin=new THREE.Vector2(minX,minZ);
  material.outputNode=local?result:ordinary;
  if(local)roots?.bind(material,payload.cx,payload.cz);
  material.addEventListener('dispose',()=>groundMask.dispose());
  return material;
 },update(state){if(closed)throw Error('Ground provider disposed');night.value=skyNight(state);const value=String(state.seed);if(value!==lastSeed){seed.value.copy(mangroveGroundSeed(value));lastSeed=value;}if(light)sunDirection.value.copy(light.position).sub(light.target.position).normalize();},dispose(){if(closed)return;closed=true;for(const atlas of atlases)atlas.dispose();for(const bitmap of bitmaps)bitmap.close();}};
}
