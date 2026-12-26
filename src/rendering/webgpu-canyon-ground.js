import {abs,clamp,dFdx,dFdy,dot,max,mix,normalize,smoothstep,texture,vec2,vec3} from 'three/tsl';
import {desertMaterialNoise} from './webgpu-desert-toon.js';

// Same planar projection and strata as patchCanyonRock in the approved WebGL material.
export function canyonWallColor(world, normal, flat, vertexColor, cliffTexture) {
 const height = world.y.sub(3.28).add(world.z.mul(.024).sin().mul(.55));
 const phase = height.mod(5.6);
 const pale = smoothstep(3.85,4.05,phase).mul(smoothstep(4.7,4.92,phase).oneMinus());
 const thin = smoothstep(1.7,1.82,phase).mul(smoothstep(1.97,2.06,phase).oneMinus());
 const strata = mix(vec3(.64,.235,.12),vec3(.79,.40,.245),height.mul(1.1).sin().mul(.07).add(.40));
 const stone = mix(strata,vec3(.91,.66,.40),pale.mul(.24).add(thin.mul(.10)));
 const aboveFloor = smoothstep(-1.8,2.1,height);
 const original = mix(vertexColor,stone,aboveFloor.mul(.90));
 const xFace = abs(normal.x).greaterThan(abs(normal.z));
 const uv = xFace.select(vec2(world.z.mul(normal.x.sign()),world.y.negate()),
                         vec2(world.x.mul(normal.z.sign()),world.y)).mul(.125);
 const detail = texture(cliffTexture,uv).grad(dFdx(uv),dFdy(uv)).rgb;
 const luma = dot(detail,vec3(.2126,.7152,.0722));
 return original.mul(mix(1,clamp(luma.mul(2.8).add(.25),.32,1.35),flat.oneMinus().mul(aboveFloor).mul(.85)));
}

// WebGPU ground vertices use absolute world coordinates; the WebGL floating
// origin has already been included in the world position used here.
export function canyonSandLayer({world,rotatedXZ,seed,flat,footprint,geometric,tangent,bitangent,fade,
                                 color,normal,rough,ao,sandNormal,sandBase}) {
 const field = vec3(world.x,0,world.z);
 const noise = desertMaterialNoise(field.mul(.10)).mul(.75).add(desertMaterialNoise(field.mul(.27)).mul(.25));
 const detail = mix(.35,1,smoothstep(.16,.65,footprint).oneMinus());
 const deposit = mix(.55,smoothstep(.32,.62,noise),detail).mul(flat);
 const weight = deposit.mul(.9);
 const uv = rotatedXZ.div(30).add(seed), dx=dFdx(uv), dy=dFdy(uv);
 const sand = texture(sandBase,uv).grad(dx,dy).rgb.mul(vec3(1,.83,.59));
 const mapped = texture(sandNormal,uv).grad(dx,dy).rgb.mul(2).sub(1);
 const strength = fade.mul(.65);
 const sandDirection = normalize(tangent.mul(mapped.x.mul(strength)).add(bitangent.mul(mapped.y.mul(strength))).add(geometric.mul(max(mapped.z,.08))));
 return {
  color:mix(color,sand,weight), normal:normalize(mix(normal,sandDirection,weight)),
  rough:mix(rough,.98,deposit), ao:mix(ao,1,weight),
  reflectionScale:mix(1,(.02*.02)/(1-.98*.72),weight)
 };
}
