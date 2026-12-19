import {abs,attribute,cameraPosition,dot,max,modelWorldMatrix,reference,varying,vec3,vec4} from 'three/tsl';

const clearance=2.5;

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
 // A stationary camera can stop anywhere in a distance fade. Hide the
 // whole instance so overlapping leaves never leave a stippled veil.
 return varying(dot(outside,outside)).greaterThanEqual(clearance*clearance);
}

// Match the draw cutoff using the compacted attributes after removals.
export function cameraHidesHit({object,instanceId:i},eye){
 if(!object.userData?.cameraClearance||!Number.isInteger(i))return false;
 const {artMinCrown:lo,artSizeLeaf:size}=object.userData;
 const {wgOffset:p,wgScale:s,wgRotation:r}=object.geometry.attributes,m=object.matrixWorld.elements;
 const x=eye.x-m[12]-p.getX(i),y=eye.y-m[13]-p.getY(i),z=eye.z-m[14]-p.getZ(i);
 const c=r.getX(i),n=r.getY(i);
 const gap=(v,min,width,k)=>Math.max(0,Math.abs(v-(min+width*.5)*k)-width*.5*Math.abs(k));
 return Math.hypot(gap(x*c-z*n,lo.x,size.x,s.getX(i)),gap(y,lo.y,size.y,s.getY(i)),
  gap(x*n+z*c,lo.z,size.z,s.getZ(i)))<clearance;
}
