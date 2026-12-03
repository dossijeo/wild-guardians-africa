import {acos,atan,clamp,mix,smoothstep,vec2,vec3} from 'three/tsl';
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

// A stationary surface reflects the confirmed panorama even while the clock is paused.
export function sampleGroundSky(environment,direction,roughness,night){
 const uv=vec2(atan(direction.z,direction.x).div(2*Math.PI).add(.5),acos(clamp(direction.y,-1,1)).div(Math.PI));
 const level=roughness.mul(7);
 const day=environment.day.sample(approvedDaySkyUv(uv)).level(level).rgb.mul(4);
 const dark=environment.dark.sample(uv).level(level).rgb.mul(4).add(vec3(.025,.045,.10));
 return blendSkyReflection(mix(day,dark,night),night,environment.reflectionReady??environment.blend);
}
