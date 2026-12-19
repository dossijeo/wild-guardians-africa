import * as THREE from 'three';

// Only the translucent draws need camera ordering. Keep the opaque geometry,
// its public instance order and the shadow/picking data under their original owner.
export function createFarTransitionDraw(source,material,capacity){
 const mesh=source.clone(false),geometry=source.geometry.isInstancedBufferGeometry ? new THREE.InstancedBufferGeometry() : new THREE.BufferGeometry();
 const streams=[],interleaved=new Map();
 function stream(original,stride,make){
  const array=new original.array.constructor(capacity*stride);
  const target=make(array).setUsage(THREE.DynamicDrawUsage);
  streams.push({original,target,stride,divisor:original.meshPerAttribute??1});
  return target;
 }
 function attribute(original){
  const data=original.data;
  if(data?.isInstancedInterleavedBuffer){
   if(!interleaved.has(data))interleaved.set(data,stream(data,data.stride,array=>new THREE.InstancedInterleavedBuffer(array,data.stride)));
   return new THREE.InterleavedBufferAttribute(interleaved.get(data),original.itemSize,original.offset,original.normalized);
  }
  if(!original.isInstancedBufferAttribute)return original;
  const copy=stream(original,original.itemSize,array=>new THREE.InstancedBufferAttribute(array,original.itemSize,original.normalized));
  copy.gpuType=original.gpuType;
  return copy;
 }
 geometry.setIndex(source.geometry.index);
 for(const [name,value] of Object.entries(source.geometry.attributes))geometry.setAttribute(name,attribute(value));
 for(const group of source.geometry.groups)geometry.addGroup(group.start,group.count,group.materialIndex);
 geometry.setDrawRange(source.geometry.drawRange.start,source.geometry.drawRange.count);
 geometry.boundingSphere=new THREE.Sphere(new THREE.Vector3(),0);
 if(source.isInstancedMesh){
  mesh.instanceMatrix=attribute(source.instanceMatrix);
  if(source.instanceColor)mesh.instanceColor=attribute(source.instanceColor);
 }
 mesh.geometry=geometry;mesh.material=material;mesh.castShadow=false;mesh.frustumCulled=false;
 // Keep the source's render order so Three sorts these fades by depth with other world transparency.
 mesh.visible=false;mesh.raycast=()=>{};delete mesh.userData.wgFarShadow;
 function write(indices,center){
  for(const {original,target,stride,divisor} of streams){
   for(let i=0;i<indices.length;i++){
    const start=Math.floor(indices[i]/divisor)*stride;
    for(let k=0;k<stride;k++)target.array[i*stride+k]=original.array[start+k];
   }
   if(indices.length){target.clearUpdateRanges();target.addUpdateRange(0,indices.length*stride);target.needsUpdate=true;}
  }
  if(mesh.isInstancedMesh)mesh.count=indices.length;
  else geometry.instanceCount=indices.length;
  geometry.boundingSphere.center.copy(center).sub(mesh.position);
  if(mesh.isInstancedMesh)mesh.boundingSphere=geometry.boundingSphere;
 }
 return {mesh,write,dispose(){mesh.removeFromParent();if(mesh.isInstancedMesh)mesh.dispose();geometry.dispose();material.dispose();}};
}
