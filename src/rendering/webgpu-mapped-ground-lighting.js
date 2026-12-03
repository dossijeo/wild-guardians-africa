import {Vector3} from 'three';
import {mix,smoothstep,uniform,vec3} from 'three/tsl';
import {ART_PROFILES} from './biome-material-source.js';
import {DAYLIGHT_BIOMES} from './final-daylight.js';
import {canyonWarmFloorColor} from './global-canyon-warm-floor.js';
import {globalNightLight} from './global-visual-lighting.js';
import {BIOME_IDS} from '../world/biome-ids.js';

// Per-provider uniforms preserve the shared grass-ground shader across biomes.
export function mappedGroundLighting(profile,night,visibility){
 const biome=Object.keys(BIOME_IDS).find(key=>BIOME_IDS[key]===profile);
 const daylight=DAYLIGHT_BIOMES.has(profile),volcanic=profile==='volcanoes';
 const color=values=>uniform(new Vector3(...values));
 const nightLight=globalNightLight(true,biome);
 const sun=mix(color(daylight?[5,3.9,2.3]:[3.65,3.30,2.78]),vec3(.22,.36,.66).mul(nightLight),night);
 const dayAmbient=color(daylight?[.33,.42,.49]:[.55,.63,.67]);
 const nightAmbient=volcanic?vec3(.15,.22,.32).mul(1.65):vec3(.095,.17,.32);
 const ambient=mix(dayAmbient,nightAmbient.mul(nightLight),night);
 if(volcanic)return {sun,ambient:()=>ambient};
 const shade=color(ART_PROFILES[profile].shade);
 const weight=smoothstep(0,1,visibility.oneMinus()).mul(night.oneMinus());
 const shaded=mix(ambient,shade,weight);
 const canyon=uniform(profile==='canyons'?1:0);
 return {sun,ambient:normal=>mix(shaded,vec3(...canyonWarmFloorColor),weight.mul(canyon).mul(smoothstep(.74,.96,normal.y)))};
}
