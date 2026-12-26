import {validateWaterBed} from '../world/terrain-resource-payload.js';
import {attachWaterBed,regionalBankColor,waterBedDepth} from './webgpu-water-bed.js';
import * as THREE from 'three';
import {MeshBasicNodeMaterial} from 'three/webgpu';
import {Fn,abs,acos,atan,cameraPosition,clamp,cos,dFdx,dFdy,dot,float,floor,fract,fwidth,length,materialReference,max,mix,mod,normalize,pow,positionWorld,reflect,shadow,sin,smoothstep,step,vec2,vec3} from 'three/tsl';
import {approvedDaySkyUv,blendSkyReflection} from './webgpu-sky-atmosphere.js';
import {waterPalette,waterSeed,WATER_DEFAULTS} from './world-atmosphere.js';
import {chunkClipOpacity} from './webgpu-chunk-clip.js';
import {waterHiSsrReflectionNode} from './webgpu-water-hissr.js';
import {waterColorRecipe} from './webgpu-material-graph-catalog.js';
import {applyGroundFog,groundFogColorNode} from './webgpu-ground-fog.js';
const graphs=new WeakMap();

// Painted bands and the default native water-lighting recipe. The environment
// bindings can change after their asynchronous upload without changing nodes.
export function createWebGpuWaterMaterial({color,seed,clockNode,environment,sun=null,shadowNode=null,clip=false,biome=null,globalSurface=false,reflectionBindings=null,bed=null,regionalBank=false}={}){
 if(typeof color!=='string'||!/^#[0-9a-f]{6}$/i.test(color)||!clockNode?.isNode||!environment?.day?.isNode||!environment?.dark?.isNode||!environment?.night?.isNode||!environment?.light?.isNode||!environment?.blend?.isNode||sun!==null&&!sun.isDirectionalLight||shadowNode!==null&&(!sun||!shadowNode.isShadowNode||shadowNode.light!==sun)||typeof clip!=='boolean'||typeof globalSurface!=='boolean'||globalSurface&&!environment?.slope?.isNode)throw TypeError('Invalid water material');
 if(regionalBank&&(!bed||biome!=='manglares'))throw TypeError('Regional sediment requires a water bed');
 const surfaceBlend=environment.waterBlend??environment.blend;
 const regionalSurface=globalSurface&&!clip&&['sabana','manglares','gran-rio','gran-canon'].includes(biome);
 if(bed!==null){if(!regionalSurface)throw TypeError('Water bed requires regional terrain water');validateWaterBed(bed);}
 if(reflectionBindings!==null&&(!reflectionBindings.depth?.isNode||!reflectionBindings.color?.isNode||!Array.isArray(reflectionBindings.levels)||!['resolution','maxDistance','thickness','strength'].every(key=>reflectionBindings[key]?.isNode)))throw TypeError('Invalid water reflection bindings');
 let caches=graphs.get(environment);if(!caches){caches={standard:new Map(),reflected:new WeakMap()};graphs.set(environment,caches);}let cache=caches.standard;if(reflectionBindings){cache=caches.reflected.get(reflectionBindings);if(!cache){cache=new Map();caches.reflected.set(reflectionBindings,cache);}}const offset=waterSeed(seed),palette=waterPalette(color,false,biome),recipe=waterColorRecipe({offset,palette,sun,shadowNode,globalSurface,biome,clip,reflection:!!reflectionBindings}),deepEstuary=bed!==null&&biome==='manglares',canyonBed=bed!==null&&biome==='gran-canon',key=canyonBed?recipe.graphKey+'|canyon-bed':regionalBank?recipe.graphKey+'|mangrove-estuary':deepEstuary?recipe.graphKey+'|mangrove-bed':recipe.graphKey;let item=cache.get(key);if(item&&item.clock!==clockNode)throw Error('Water environment clock changed');
 if(!item){const graph=Fn(()=>{
  const t=clockNode.mul(WATER_DEFAULTS.speed).toVar(),world=positionWorld,ink=Array.from({length:4},(_,i)=>materialReference(`_wgFluidInk${i}`,'vec3')),fluidOffset=materialReference('_wgFluidOffset','vec2');let paint=null;
  if(!globalSurface){const wp=world.zx.mul(vec2(.22,.45)).mul(WATER_DEFAULTS.scale).toVar(),px=max(length(dFdx(wp)),length(dFdy(wp))).toVar(),p=wp.add(fluidOffset).toVar(),x=p.x.sub(t.mul(.19)).toVar();
  const hash=point=>{const v=fract(vec3(point.x,point.y,point.x).mul(vec3(.1031,.1030,.0973))).toVar();v.addAssign(dot(v,v.yzx.add(19.19)));return fract(v.x.add(v.y).mul(v.z));};
  const fill=dist=>{const aa=clamp(fwidth(dist).mul(.75),max(px,.00015).mul(.5),max(px,.00015).mul(1.75));return float(1).sub(smoothstep(aa.negate(),aa,dist));};
  const stroke=(sx,dy,half,radius)=>fill(length(vec2(max(abs(sx).sub(half),0),dy)).sub(radius));
  const sway=sin(x.mul(2.35).add(sin(p.y.mul(.79)).mul(.28))).mul(.18).add(sin(x.mul(4.70).add(p.y.mul(.72)).add(t.mul(.23)).add(.9)).mul(.072)),brush=sin(x.mul(25).add(p.y.mul(1.9))).mul(.009).add(sin(x.mul(42).sub(p.y.mul(2.3))).mul(.005)).mul(WATER_DEFAULTS.handmade),band=p.y.add(sway.mul(WATER_DEFAULTS.amplitude)).add(brush).toVar(),row=floor(band).toVar(),f=fract(band).toVar(),h=hash(vec2(row,7)).toVar();
  const low=sin(x.mul(1.19).add(row.mul(1.7))).mul(.024).add(.115),high=sin(x.mul(1.65).add(row.mul(1.4))).mul(.033).add(.765),ribbon=fill(max(low.sub(f),f.sub(high)));
  paint=mix(ink[0],ink[1],ribbon);const patchX=mod(x.mul(.82).add(h.mul(5.8)).add(row.mul(.53)),5.3).sub(2.65).toVar(),taper=clamp(float(1).sub(abs(patchX).div(2.30)),0,1),patchCenter=sin(x.mul(3.1).add(row.mul(2.4))).mul(.028).add(.39),patchD=max(abs(f.sub(patchCenter)).sub(taper.mul(.145)),abs(patchX).sub(2.30));paint=mix(paint,ink[2],fill(patchD));
  const sx=mod(p.x.sub(t.mul(.115)).add(h.mul(3.9)).add(row.mul(.61)),3.9).sub(1.95),center=sin(x.mul(3.3).add(h.mul(2*Math.PI))).mul(.027).add(.705),radius=sin(x.mul(15).add(row)).mul(WATER_DEFAULTS.handmade*.19).add(1).mul(.0195*WATER_DEFAULTS.strokeWidth);paint=mix(paint,ink[3],stroke(sx,f.sub(center),h.mul(.18).add(.72),radius));
  const sx2=mod(p.x.sub(t.mul(.14)).add(h.mul(6.5)).add(1.5),6.5).sub(3.25),tiny=stroke(sx2,f.sub(.855),h.mul(.13).add(.28),float(.012*WATER_DEFAULTS.strokeWidth)).mul(step(.25,h));paint=mix(paint,ink[2],tiny).toVar();}
  const view=normalize(cameraPosition.sub(world)).toVar(),ripple=world.xz.add(fluidOffset),slope=globalSurface?environment.slope.sample(ripple.mul(1.05).add(vec2(t.mul(.12),t.mul(.07))).div(32)).rg.mul(3).sub(1.5).mul(.17).add(environment.slope.sample(ripple.mul(2.7).add(vec2(t.mul(-.16),t.mul(.10))).div(32)).rg.mul(3).sub(1.5).mul(.065)).mul(surfaceBlend):null,normal=(globalSurface?normalize(vec3(slope.x,1,slope.y)):normalize(vec3(sin(world.x.mul(.43).add(world.z.mul(.18)).add(t.mul(.40))).mul(.040),1,cos(world.z.mul(.37).sub(world.x.mul(.16)).sub(t.mul(.32))).mul(.040)))).toVar(),canyonFactor=mix(smoothstep(.12,.65,view.y).mul(.75).add(.25),1,environment.night),reflectionNormal=globalSurface&&biome==='gran-canon'?normalize(vec3(normal.x.mul(canyonFactor),normal.y,normal.z.mul(canyonFactor))):normal,fresnel=pow(float(1).sub(max(dot(reflectionNormal,view),0)),5).mul(.978).add(.022),direction=normalize(reflect(view.negate(),reflectionNormal)).toVar(),uv=vec2(atan(direction.z,direction.x).div(2*Math.PI).add(.5),acos(clamp(direction.y,-1,1)).div(Math.PI)),day=environment.day.sample(approvedDaySkyUv(uv)).level(globalSurface ? .7 : 1.54).rgb.mul(4),night=environment.dark.sample(uv).level(globalSurface ? .7 : 1.54).rgb.mul(4).add(vec3(.025,.045,.10)),sampledReflection=mix(day,night,environment.night),reflection=blendSkyReflection(sampledReflection,environment.night,surfaceBlend);
  const finalReflection=reflectionBindings?waterHiSsrReflectionNode(reflectionBindings,direction,reflection):reflection;
  const visibility=sun?float(1).sub(float(1).sub((shadowNode??shadow(sun)).r).mul(.93)):float(1),base=deepEstuary?mix(ink[0].mul(.72),vec3(.16,.29,.22),smoothstep(.10,.85,waterBedDepth)):globalSurface?ink[0].mul(.72):mix(ink[1],paint,.42).mul(.72),ambient=mix(vec3(.82,.90,.92),vec3(.12,.22,.43).mul(globalSurface ? 1.55 : 1.12),environment.night);const bank=regionalBank?regionalBankColor(base):base;let lit=pow(max(bank,vec3(0)),vec3(2.2)).mul(ambient).mul(visibility.mul(.30).add(.70));lit=mix(lit,finalReflection.mul(.75),clamp(fresnel.mul(.78),globalSurface ? .18 : .03,.75));
  const l=environment.light,hv=normalize(view.add(l)),nv=max(dot(normal,view),.015),nl=max(dot(normal,l),0),nh=max(dot(normal,hv),0),rough=.22,a=rough*rough,a2=a*a,den=nh.mul(nh).mul(a2-1).add(1),D=float(a2).div(max(den.mul(den).mul(Math.PI),.0001)),k=(rough+1)*(rough+1)*.125,G=nv.div(nv.mul(1-k).add(k)).mul(nl.div(nl.mul(1-k).add(k))),F=pow(float(1).sub(clamp(dot(hv,view),0,1)),5).mul(.96).add(.04),spec=float(D).mul(F).mul(G).div(max(nv.mul(nl).mul(4),.001)).mul(nl),diffuse=float(1).sub(F).mul(.004/Math.PI).mul(nl),sunColor=mix(vec3(3.35,2.90,2.28),vec3(.26,.40,.72).mul(globalSurface ? 1.55 : 1.12),environment.night);lit=lit.add(spec.add(diffuse).mul(sunColor).mul(visibility).mul(.55)).toVar();
  const filmic=pow(clamp(lit.mul(lit.mul(2.51).add(.03)).div(lit.mul(lit.mul(2.43).add(.59)).add(.14)),0,1),vec3(1/2.2)),graded=filmic.mul(vec3(.99,1.03,1.07)).toVar(),lum=dot(graded,vec3(.299,.587,.114)),display=mix(vec3(lum),graded,1.02);
  if(globalSurface&&biome==='gran-canon'){
   // Reflect the warm bank in shallow water. The same blue-green channel
   // and the same slope field continue into the unbounded horizon.
   const dayWeight=environment.night.oneMinus();
   const glint=smoothstep(.035,.081,slope.y.add(slope.x.mul(.4)));
   const channel=display.mul(vec3(.64,1.12,.99)).add(vec3(.024,.048,.014))
    .add(vec3(.27,.29,.24).mul(glint).mul(visibility));
   const water=canyonBed?mix(channel,vec3(.36,.69,.55),smoothstep(.12,1,waterBedDepth).oneMinus().mul(.70)):channel;
   return applyGroundFog(mix(display,water,dayWeight),groundFogColorNode(environment.night));
  }
  return display;
 });item={clock:clockNode,node:graph()};cache.set(key,item);}
 const material=new MeshBasicNodeMaterial(recipe.structural.state);material._wgFluidOffset=new THREE.Vector2(...offset);palette.forEach((rgb,i)=>material[`_wgFluidInk${i}`]=new THREE.Vector3(...rgb));material.colorNode=item.node;if(clip)material.opacityNode=chunkClipOpacity;
 if(bed){
  let interior=null;
  if(biome==='gran-canon'){
   interior=material.clone();
   interior._wgFluidOffset=material._wgFluidOffset;
   palette.forEach((_,i)=>{interior[`_wgFluidInk${i}`]=material[`_wgFluidInk${i}`];});
  }
  attachWaterBed(material,bed,interior);
 }else if(regionalSurface)material.userData.createRegionalWater=(source,regionalBank=false)=>createWebGpuWaterMaterial({color,seed,clockNode,environment,sun,shadowNode,biome,globalSurface,reflectionBindings,bed:source,regionalBank});
 return material;
}
