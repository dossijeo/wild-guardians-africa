import * as THREE from 'three';
import {mix,smoothstep,texture,vec2,vec3} from 'three/tsl';
import {paintYard} from './savanna-yard.js';
import {createYardOccupancy} from './yard-occupancy.js';
import {vergeShapes,yardMaterial,yardTufts} from './webgpu-savanna-yard.js';

// Only the active biome gets a mask and two opaque shapes. Palettes are
// vertex colours for grass, blossoms and stones, with sRGB soil pigments.
export const yardProfiles={
 savanna:{},
 grand_river:{
  density:.67,accents:15,width:1.55,blades:15,leafSize:1.54,stoneSize:1.89,
  cool:[.16,.41,.13],warm:[.78,.91,.36],petal:[2.2,.29,.26],pathMix:.32,
  path:[.59,.383,.244],light:[.98,.97,.74],deep:[.54,.78,.62]
 },
 desert:{
  flowers:false,density:.042,accents:60,blades:12,width:1.3,scaleFactor:1.17,leafSize:1.22,stoneSize:2.18,
  cool:[.67,.43,.27],warm:[1.35,.86,.54],rockTint:[1.14,.91,.69],petal:[1.6,.47,.16],
  leaf:[.04,.26,.23],tip:[.31,.58,.43],
  path:[.66,.58,.395],pathMix:.6,light:[1.025,1.03,1.045],deep:[.90,.90,.94]
 },
 canyons:{
  riverBanks:true,density:.185,accents:44,blades:16,width:1.32,leafSize:1.49,stoneSize:2.41,
  cool:[.23,.46,.32],warm:[1.26,.84,.54],rockTint:[1.04,.74,.52],petal:[1.9,.26,.09],
  path:[.72,.504,.327],light:[1.08,.88,.79],deep:[.84,.77,.71]
 },
 mangrove:{
  density:.38,accents:20,width:2.25,blades:12,leafSize:1.60,stoneSize:1.29,
  cool:[.10,.38,.27],warm:[.59,.99,.47],petal:[3.4,.31,.06],
  leaf:[.023,.21,.092],tip:[.46,.63,.079],
  path:[.52,.343,.22],light:[1.02,.93,.84],deep:[.61,.80,.71]
 },
 volcanoes:{
  density:.125,accents:36,blades:16,width:1.29,leafSize:1.39,stoneSize:2.18,
  cool:[.67,.32,.16],warm:[1.09,.61,.41],rockTint:[.31,.30,.38],petal:[2.6,.21,.05],
  path:[.466,.28,.19],light:[1.19,.97,.89],deep:[.86,.81,.92]
 }
};

export function createVillageYard(biome,village,seed,night,visibility){
 const style=yardProfiles[biome];
 const field=paintYard(village,seed,style);
 if(!field)return null;
 const mask=new THREE.DataTexture(field.pixels,field.size,field.size,THREE.RGBAFormat);
 mask.minFilter=mask.magFilter=THREE.LinearFilter;
 mask.needsUpdate=true;
 const occupancy=createYardOccupancy();
 const material=yardMaterial(night,visibility,style),shapes=vergeShapes(style);
 function sample(world){
  return texture(mask,world.xz.sub(vec2(field.x,field.z)).div(field.span).add(.5));
 }
 function paint(color,world,up,garden=sample(world)){
  const grain=garden.b.sub(.5);
  const patches=mix(vec3(...style.light),vec3(...style.deep),smoothstep(.20,.78,garden.b));
  const path=vec3(...style.path).mul(grain.mul(.55).add(.88).add(color.g.mul(.29)));
  const traffic=smoothstep(.12,.79,garden.r.add(grain.mul(.23)));
  const local=mix(color.mul(patches),path,traffic.mul(style.pathMix??.72)).mul(garden.g.mul(.42).oneMinus());
  return mix(color,local,garden.a.mul(up));
 }
 function attach(mesh,payload){
  for(const part of yardTufts(field,payload,material,shapes)){
   occupancy.add(part,payload.cx,payload.cz);
   mesh.add(part);
   mesh.geometry.addEventListener('dispose',()=>part.geometry.dispose());
  }
 }
 return {sample,paint,attach,sync:occupancy.sync,dispose(){mask.dispose();material.dispose();}};
}
