import {smoothstep,vec2} from 'three/tsl';

// Day panorama and reflected daylight use the same latitude as the approved
// WebGL sky. The night panorama and its star field retain their native UVs.
export function approvedDaySkyUv(uv){
 return vec2(uv.x,uv.y.sub(smoothstep(.10,.50,uv.y).mul(.025)));
}
