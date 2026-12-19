import {abs,attribute,cameraPosition,dot,fract,length,max,modelWorldMatrix,reference,screenCoordinate,smoothstep,varying,vec2,vec3,vec4} from 'three/tsl';

const hidden=1,visible=2.5;

// Evaluate the eye against each rotated model box, never the chunk box.
// The chunk transform is a translation. Reuse the art bounds and placement
// attributes so camera motion needs no new buffers or instance uploads.
export function cameraClearanceMask(){
 const lo=reference('userData.artMinCrown','vec4').xyz,size=reference('userData.artSizeLeaf','vec4').xyz;
 const scale=attribute('wgScale','vec3'),yaw=attribute('wgRotation','vec2');
 const origin=modelWorldMatrix.mul(vec4(attribute('wgOffset','vec3'),1)).xyz;
 const d=cameraPosition.sub(origin);
 const eye=vec3(d.x.mul(yaw.x).sub(d.z.mul(yaw.y)),d.y,d.x.mul(yaw.y).add(d.z.mul(yaw.x)));
 const half=size.mul(.5),center=lo.add(half).mul(scale);
 const outside=max(abs(eye.sub(center)).sub(half.mul(abs(scale))),vec3(0));
 const coverage=varying(smoothstep(hidden,visible,length(outside)));
 // Stable screen-door coverage, without sorting transparent batches.
 const threshold=fract(fract(dot(screenCoordinate.xy,vec2(.06711056,.00583715))).mul(52.9829189));
 return coverage.greaterThan(threshold);
}

// Ignore a mostly hidden occluder for the whole click, independent of the
// individual dither pixel. Read the compacted attributes after removals.
export function cameraHidesHit({object,instanceId:i},eye){
 if(!object.userData?.cameraClearance||!Number.isInteger(i))return false;
 const {artMinCrown:lo,artSizeLeaf:size}=object.userData;
 const {wgOffset:p,wgScale:s,wgRotation:r}=object.geometry.attributes,m=object.matrixWorld.elements;
 const x=eye.x-m[12]-p.getX(i),y=eye.y-m[13]-p.getY(i),z=eye.z-m[14]-p.getZ(i);
 const c=r.getX(i),n=r.getY(i);
 const gap=(v,min,width,k)=>Math.max(0,Math.abs(v-(min+width*.5)*k)-width*.5*Math.abs(k));
 return Math.hypot(gap(x*c-z*n,lo.x,size.x,s.getX(i)),gap(y,lo.y,size.y,s.getY(i)),
  gap(x*n+z*c,lo.z,size.z,s.getZ(i)))<(hidden+visible)*.5;
}
