import {vfxPassRecipe} from './webgpu-material-graph-catalog.js';
import * as THREE from 'three';
import {MeshBasicNodeMaterial} from 'three/webgpu';
import {attribute,cameraFar,cameraNear,cameraProjectionMatrix,cameraViewMatrix,clamp,cos,dot,exp,faceDirection,float,length,mix,modelWorldMatrix,normalize,orthographicDepthToViewZ,perspectiveDepthToViewZ,select,sin,smoothstep,texture3D,uniform,varying,vec2,vec3,vec4} from 'three/tsl';
import {createNativeDestructionEffects,destructionDebrisVertices} from './destruction-effects-native.js';
import {worldDebrisOutput} from './webgpu-world-art.js';
import {COLLAPSE_SECONDS,COLLAPSE_THRESHOLD} from './destruction-native.js';

// Settled chips keep their seeded X/Z. Only a new placement or a replaced
// visible terrain mesh changes their height. Moving particles keep their own pose.
function createSettledDebrisPlacement(terrain){
 const point=new THREE.Vector3(),placement=new THREE.Matrix4(),chunks=[];
 let offsets=new Float64Array(0);
 return (matrix,packed,destination)=>{
  const count=packed.settledCount;
  if(!count)return;
  if(offsets.length!==count||!placement.equals(matrix)||chunks.some(tile=>terrain.meshAt(tile.cx,tile.cz)!==tile.mesh)){
   offsets=new Float64Array(count);chunks.length=0;placement.copy(matrix);
   const scaleY=new THREE.Vector3().setFromMatrixColumn(matrix,1).length();
   for(let i=0;i<count;i++){
    const j=i*12;
    point.set(packed.data[j],0,packed.data[j+2]).applyMatrix4(matrix);
    const cx=Math.floor((point.x+24)/48),cz=Math.floor((point.z+24)/48);
    let tile=chunks.find(entry=>entry.cx===cx&&entry.cz===cz);
    if(!tile){tile={cx,cz,mesh:terrain.meshAt(cx,cz)};chunks.push(tile);}
    if(tile.mesh){
     const y=terrain.heightAt(point.x,point.z,tile.mesh);
     if(Number.isFinite(y))offsets[i]=(y-matrix.elements[13])/scaleY;
    }
   }
  }
  for(let i=0;i<count;i++)destination[i*12+1]+=offsets[i];
 };
}

// Native debris and smoke simulation, isolated to presentation; the authoritative
// state supplies damage and time. Uses the original geometry and noise texture.
export function createWebGpuDestructionEffects({root,kernel,building,noise,softDepth=null,environment=null,debrisTerrain=null,editor=null}={}){
 if(!root?.isObject3D||!kernel||!building||!noise?.isTexture||softDepth!==null&&!softDepth?.depthNode?.isTextureNode)throw TypeError('Invalid destruction effects');
 const native=createNativeDestructionEffects(kernel,building),right=uniform(new THREE.Vector3(1,0,0)),up=uniform(new THREE.Vector3(0,1,0)),eye=new THREE.Vector3(),inverse=new THREE.Matrix4(),depthEnabled=uniform(0);let last=null,closed=false;
 if(editor)editor.effects=native;
 const debrisGeo=new THREE.InstancedBufferGeometry(),shape=new THREE.InterleavedBuffer(destructionDebrisVertices,6),debrisBuffer=new THREE.InstancedInterleavedBuffer(new Float32Array(650*12),12).setUsage(THREE.DynamicDrawUsage);debrisGeo.setAttribute('position',new THREE.InterleavedBufferAttribute(shape,3,0));debrisGeo.setAttribute('normal',new THREE.InterleavedBufferAttribute(shape,3,3));for(const [name,offset] of [['aOffset',0],['aRotation',3],['aScale',6],['aColor',9]])debrisGeo.setAttribute(name,new THREE.InterleavedBufferAttribute(debrisBuffer,3,offset));debrisGeo.instanceCount=0;
 const placeSettled=debrisTerrain?createSettledDebrisPlacement(debrisTerrain):null;
 const rot=attribute('aRotation','vec3'),offset=attribute('aOffset','vec3'),scale=attribute('aScale','vec3'),col=attribute('aColor','vec3');function rotate(p){const cx=cos(rot.x),sx=sin(rot.x),cy=cos(rot.y),sy=sin(rot.y),cz=cos(rot.z),sz=sin(rot.z),a=vec3(p.x,p.y.mul(cx).sub(p.z.mul(sx)),p.y.mul(sx).add(p.z.mul(cx))),b=vec3(a.x.mul(cy).sub(a.z.mul(sy)),a.y,a.x.mul(sy).add(a.z.mul(cy)));return vec3(b.x.mul(cz).sub(b.y.mul(sz)),b.x.mul(sz).add(b.y.mul(cz)),b.z);}
 const debrisMat=new MeshBasicNodeMaterial(vfxPassRecipe('debris').structural.state),dp=rotate(attribute('position','vec3').mul(scale)).add(offset),dn=normalize(rotate(attribute('normal','vec3')));
 const debrisWorld=modelWorldMatrix.mul(vec4(dp,1));
 debrisMat.vertexNode=cameraProjectionMatrix.mul(cameraViewMatrix).mul(debrisWorld);
 if(environment){
  const faceNormal=normalize(varying(modelWorldMatrix.mul(vec4(dn,0)).xyz)).mul(faceDirection);
  debrisMat.outputNode=worldDebrisOutput(environment,varying(debrisWorld.xyz),faceNormal,col);
 }else{
  const sun=normalize(vec3(-6,12,9)),light=mix(vec3(.27,.26,.22),vec3(.44,.49,.52),dn.y.mul(.5).add(.5)).add(vec3(1.9,1.59,1.11).mul(dot(dn,sun).max(0))),x=col.mul(light).max(0),mapped=clamp(x.mul(x.mul(2.51).add(.03)).div(x.mul(x.mul(2.43).add(.59)).add(.14)),0,1).pow(1/2.2);
  debrisMat.outputNode=vec4(mapped,1);
 }
 const debris=new THREE.Mesh(debrisGeo,debrisMat);debris.frustumCulled=false;debris.raycast=()=>{};root.add(debris);
 const smokeGeo=new THREE.InstancedBufferGeometry(),corners=new Float32Array([-1,-1,1,-1,1,1,-1,-1,1,1,-1,1]);smokeGeo.setAttribute('position',new THREE.Float32BufferAttribute(Array.from({length:6},(_,i)=>[corners[2*i],corners[2*i+1],0]).flat(),3));smokeGeo.setAttribute('aCorner',new THREE.BufferAttribute(corners,2));const smokeBuffer=new THREE.InstancedInterleavedBuffer(new Float32Array(512*11),11).setUsage(THREE.DynamicDrawUsage);for(const [name,size,offset] of [['aPosSize',4,0],['aInfo',4,4],['aColor',3,8]])smokeGeo.setAttribute(name,new THREE.InterleavedBufferAttribute(smokeBuffer,size,offset));smokeGeo.instanceCount=0;
 const corner=attribute('aCorner','vec2'),pos=attribute('aPosSize','vec4'),info=attribute('aInfo','vec4'),color=attribute('aColor','vec3'),c=cos(info.y),s=sin(info.y),q=vec2(c.mul(corner.x).sub(s.mul(corner.y)),s.mul(corner.x).add(c.mul(corner.y))),world=pos.xyz.add(right.mul(q.x).add(up.mul(q.y)).mul(pos.w)),local=varying(corner),vInfo=varying(info),vColor=varying(color),n=texture3D(noise,vec3(local.mul(.135).add(.24),vInfo.w.mul(.025))).r,detail=texture3D(noise,vec3(local.mul(.34).add(.13),vInfo.w.mul(.031).add(.5))).r,edge=smoothstep(.30,.98,length(local).add(n.sub(.5).mul(.38)).add(detail.sub(.5).mul(.10))).oneMinus(),alpha=select(vInfo.z.greaterThan(1.5),exp(dot(local,local).mul(-5)).mul(vInfo.x),edge.mul(mix(.5,1,n)).mul(vInfo.x)),smokeMat=new MeshBasicNodeMaterial(vfxPassRecipe('smoke').structural.state);const viewPosition=cameraViewMatrix.mul(modelWorldMatrix).mul(vec4(world,1));smokeMat.vertexNode=cameraProjectionMatrix.mul(viewPosition);let smokeAlpha=alpha;if(softDepth){const depth=softDepth.depthNode.r,perspective=cameraProjectionMatrix.element(2).element(3).abs().greaterThan(.5),groundZ=select(perspective,perspectiveDepthToViewZ(depth,cameraNear,cameraFar),orthographicDepthToViewZ(depth,cameraNear,cameraFar)),fade=clamp(varying(viewPosition.z).sub(groundZ).div(.48),0,1);smokeAlpha=alpha.mul(mix(float(1),fade,depthEnabled));}smokeMat.outputNode=vec4(vColor.mul(float(1).add(local.y.mul(.1)).add(n.sub(.5).mul(.18))),clamp(smokeAlpha,0,1));const smoke=new THREE.Mesh(smokeGeo,smokeMat);smoke.frustumCulled=false;smoke.raycast=()=>{};root.add(smoke);
 let ruinStep=null;
 function captureRuin(publishedAt,elapsed,record){
  const dt=elapsed-last;
  if(closed||last===null||last!==publishedAt||ruinStep!==null||!(Number.isFinite(dt)&&dt>0)||typeof record!=='function')throw Error('Center ruin capture unavailable');
  const saved=[[debrisBuffer,debrisGeo],[smokeBuffer,smokeGeo]].map(([buffer,geometry])=>({
   buffer,geometry,array:buffer.array,count:geometry.instanceCount
  }));
  const oldRight=right.value.clone(),oldUp=up.value.clone();
  ruinStep=dt;
  try{
   for(const {buffer,array} of saved)buffer.array=array.slice();
   return record();
  }finally{
   ruinStep=null;right.value.copy(oldRight);up.value.copy(oldUp);
   for(const {buffer,geometry,array,count} of saved){
    buffer.array=array;geometry.instanceCount=count;buffer.clearUpdateRanges();
    if(count){buffer.addUpdateRange(0,count*buffer.stride);buffer.needsUpdate=true;}
   }
  }
 }
 function update(value,elapsed,initial=null,collapseRemaining=null,ruinAt=null){
  if(closed)return;
  if(last===null){
   if(Number.isFinite(collapseRemaining)){
    // A new instance can enter during collapse. Rebuild its seeded bursts at
    // the saved age using the same integration limit as the live effect.
    const age=Math.max(0,Math.min(COLLAPSE_SECONDS,COLLAPSE_SECONDS-collapseRemaining));
    native.setDamage(COLLAPSE_THRESHOLD);
    let at=0;
    for(let step=1;at<age;step++){
     const next=Math.min(age,step/30);
     const damage=next===age?value:COLLAPSE_THRESHOLD+(1-COLLAPSE_THRESHOLD)*(1-(COLLAPSE_SECONDS-next)/COLLAPSE_SECONDS);
     native.frame(damage,next-at);
     at=next;
    }
   }else native.initialize(Number.isFinite(initial)?initial:value);
   last=elapsed;
  }
  // The live prepared packet applies the ruin inside the publication. Replay
  // must keep that integration cut even when it receives only the final row.
  if(ruinAt!==null&&last<ruinAt&&ruinAt<elapsed){native.frame(value,ruinAt-last);last=ruinAt;}
  if(elapsed<last)native.restore(value);else native.frame(value,elapsed-last);
  last=elapsed;
 }
 function exportRecoveryState(elapsed){
  if(closed||last!==elapsed||ruinStep!==null)throw Object.assign(Error('Center effects checkpoint boundary unavailable'),{code:'work-checkpoint-terrain-pending'});
  return native.exportRecoveryState();
 }
 function restoreRecoveryState(state,elapsed,value){
  if(closed||last!==elapsed||ruinStep!==null)throw Error('Center effects checkpoint boundary changed');
  native.restoreRecoveryState(state,value>=.9998?1:value);
 }
 return {captureRuin,update,exportRecoveryState,restoreRecoveryState,get ashAge(){return Math.max(0,native.time-native.destructionAt);},get needsSoftDepth(){return !closed&&!!softDepth&&smokeGeo.instanceCount>0;},setSoftDepthEnabled(value){if(typeof value!=='boolean')throw TypeError('Invalid destruction soft depth state');depthEnabled.value=value?1:0;},prepare(camera){if(closed)return;root.updateWorldMatrix(true,false);camera.updateWorldMatrix(true,false);inverse.copy(root.matrixWorld).invert();eye.setFromMatrixPosition(camera.matrixWorld).applyMatrix4(inverse);right.value.setFromMatrixColumn(camera.matrixWorld,0).transformDirection(inverse);up.value.setFromMatrixColumn(camera.matrixWorld,1).transformDirection(inverse);const terminal=ruinStep===null?null:native.terminalInstances(ruinStep,eye.toArray());for(const [packed,buffer,geometry,stride] of [[terminal?.debris??native.debrisInstances(),debrisBuffer,debrisGeo,12],[terminal?.smoke??native.smokeInstances(eye.toArray()),smokeBuffer,smokeGeo,11]]){buffer.array.set(packed.data.subarray(0,packed.count*stride));if(buffer===debrisBuffer)placeSettled?.(root.matrixWorld,packed,buffer.array);buffer.clearUpdateRanges();if(packed.count){buffer.addUpdateRange(0,packed.count*stride);buffer.needsUpdate=true;}geometry.instanceCount=packed.count;}},status(){return {smoke:smokeGeo.instanceCount,debris:debrisGeo.instanceCount,emitted:native.stats.debrisEmitted};},dispose(){if(closed)return;closed=true;native.clear();root.remove(smoke,debris);smokeGeo.dispose();smokeMat.dispose();debrisGeo.dispose();debrisMat.dispose();}};
}
