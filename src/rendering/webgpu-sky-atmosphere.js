import {mix,smoothstep,vec2,vec3} from 'three/tsl';
import {waterSkyPreview} from './water-sky-preview.js';

// Diffuse radiance from the same two authored panoramas remains available
// while the confirmed environment textures fade into presentation.
export function blendSkyReflection(sampled,night,blend){
 const preview=mix(vec3(...waterSkyPreview.day),vec3(...waterSkyPreview.night).add(vec3(.025,.045,.10)),night);
 return mix(preview,sampled,blend);
}

// Day panorama and reflected daylight use the same latitude as the approved
// WebGL sky. The night panorama and its star field retain their native UVs.
export function approvedDaySkyUv(uv){
 return vec2(uv.x,uv.y.sub(smoothstep(.10,.50,uv.y).mul(.025)));
}
