import {RECOVERY_EXIT_SECONDS} from '../simulation/worker-recovery.js';
import {WORKER_TOOL_NAMES,captureWorkerToolMeshVisibility} from './worker-tool-visibility.js';
import {BufferAttribute,BufferGeometry,DataTexture,FloatType,Matrix4,Mesh,NearestFilter,RGBAFormat,Vector3,Vector4} from 'three';
import {Fn,If,attribute,float,ivec2,mat4,reference,normalLocal,positionLocal,textureLoad,uniform,vec3,vec4} from 'three/tsl';
import {ANIMAL_ACTIONS} from '../simulation/animal-actions-data.js';
import {hasBakedWorkerWalk} from './baked-worker-walk-profiles.js';
import {cloneWebGpuNodeMaterial} from './webgpu-clone-node-material.js';
import {bakedWalkRecipe} from './webgpu-material-graph-catalog.js';

// Experimental building block for a non-skinned presentation mesh. The source
// SkinnedMesh must remain available for physical poses and unsupported clips.
// It is deliberately not installed on SkinnedMesh: Three's WebGPU renderer
// would otherwise run its own skinning before this position node.
export function createBakedWalkTexture(meta,buffer){
 const attacks=['Charged_Upward_Slash','Right_Hand_Sword_Slash','Weapon_Combo','Weapon_Combo_2'];
 if(!Object.hasOwn(ANIMAL_ACTIONS.animals,meta?.species)||!['Walking','Running',...attacks].includes(meta.clip)||attacks.includes(meta.clip)&&meta.playback!=='once')throw TypeError('Invalid baked walking data');
 return createPackedBakedWalkTexture(meta,buffer);
}
export function createBakedWorkerWalkTexture(meta,buffer){
 if(meta?.schema!=='wg-worker-gpu-walk/1'||!hasBakedWorkerWalk(meta.species)||meta.clip!=='Walk_Skip'||meta.validation?.visibleAttachments!==0)throw TypeError('Invalid baked worker walking data');
 return createPackedBakedWalkTexture(meta,buffer);
}
export function createBakedWorkerRunTexture(meta,buffer){
 if(meta?.schema!=='wg-worker-gpu-walk/1'||!hasBakedWorkerWalk(meta.species)||meta.clip!=='Run'||meta.validation?.visibleAttachments!==0)throw TypeError('Invalid baked worker running data');
 return createPackedBakedWalkTexture(meta,buffer);
}
export function createBakedWorkerHarvestTexture(meta,buffer){
 if(meta?.schema!=='wg-worker-gpu-walk/1'||!hasBakedWorkerWalk(meta.species)||meta.clip!=='Harvest'||meta.validation?.visibleAttachments!==0)throw TypeError('Invalid baked worker harvest data');
 return createPackedBakedWalkTexture(meta,buffer);
}
export function createBakedWorkerIdleTexture(meta,buffer){
 if(meta?.schema!=='wg-worker-gpu-walk/1'||!hasBakedWorkerWalk(meta.species)||meta.clip!=='Idle'||meta.validation?.visibleAttachments!==0)throw TypeError('Invalid baked worker idle data');
 return createPackedBakedWalkTexture(meta,buffer);
}
export function createBakedWorkerPlantTexture(meta,buffer){
 if(meta?.schema!=='wg-worker-gpu-walk/1'||!hasBakedWorkerWalk(meta.species)||meta.clip!=='Plant'||meta.validation?.visibleAttachments!==0||meta.attachments?.length)throw TypeError('Invalid baked worker plant data');
 return createPackedBakedWalkTexture(meta,buffer);
}
export function createBakedWorkerAlertTexture(meta,buffer){
 if(meta?.schema!=='wg-worker-gpu-walk/1'||!hasBakedWorkerWalk(meta.species)||meta.clip!=='Alert'||meta.validation?.visibleAttachments!==0)throw TypeError('Invalid baked worker alert data');
 return createPackedBakedWalkTexture(meta,buffer);
}
export function createBakedWorkerWaterTexture(meta,buffer){
 if(meta?.schema!=='wg-worker-gpu-walk/1'||!hasBakedWorkerWalk(meta.species)||meta.clip!=='Water'||meta.validation?.visibleAttachments!==0||!Array.isArray(meta.attachments)||meta.attachments.length!==6)throw TypeError('Invalid baked worker water data');
 return createPackedBakedWalkTexture(meta,buffer);
}
export function createBakedWorkerGetUpTexture(meta,buffer){
 if(meta?.schema!=='wg-worker-gpu-walk/1'||!hasBakedWorkerWalk(meta.species)||meta.clip!=='Worker_GetUp'||meta.playback!=='once'||meta.validation?.visibleAttachments!==0||meta.attachments?.length)throw TypeError('Invalid baked worker recovery data');
 return createPackedBakedWalkTexture(meta,buffer);
}
export function createBakedWorkerFallTexture(meta,buffer){
 if(meta?.schema!=='wg-worker-gpu-walk/1'||!hasBakedWorkerWalk(meta.species)||meta.clip!=='Fall'||meta.validation?.visibleAttachments!==0||meta.attachments?.length)throw TypeError('Invalid baked worker fall data');
 return createPackedBakedWalkTexture(meta,buffer);
}
export function createBakedWorkerCarryTexture(meta,buffer){
 if(meta?.schema!=='wg-worker-gpu-walk/1'||!hasBakedWorkerWalk(meta.species)||meta.clip!=='Carry_Crate'||meta.validation?.visibleAttachments!==0||!Array.isArray(meta.attachments)||meta.attachments.length!==9)throw TypeError('Invalid baked worker carry data');
 return createPackedBakedWalkTexture(meta,buffer);
}
function createPackedBakedWalkTexture(meta,buffer){
 const exitLayers=meta.exitLayers??1;if(!Number.isInteger(exitLayers)||![1,5].includes(exitLayers)||exitLayers>1&&!['Walk_Skip','Run'].includes(meta.clip))throw TypeError('Invalid recovery exit layers');
 if(meta.sharedMatrixChannels!==1||!Number.isInteger(meta.frames)||meta.frames<2||!Number.isInteger(meta.strideFloats)||!Number.isFinite(meta.duration)||meta.duration<=0||!Number.isFinite(meta.sampleRate)||meta.sampleRate<=0||!Array.isArray(meta.channels)||!meta.channels.length||!Array.isArray(meta.sampleTimes)||meta.sampleTimes.length!==meta.frames||!(buffer instanceof ArrayBuffer)||meta.byteLength!==buffer.byteLength||buffer.byteLength!==meta.frames*meta.strideFloats*exitLayers*4)throw TypeError('Invalid baked walking data');
 const channel=meta.channels[0],bones=channel?.bones?.length,offset=channel?.matrixOffset;
 if(!Array.isArray(channel?.bones)||!Number.isInteger(bones)||bones<1||channel.bones.some(name=>typeof name!=='string'||!name)||!Number.isInteger(offset)||offset<0||offset+bones*16>meta.strideFloats||meta.boneInverses!==undefined&&(!Array.isArray(meta.boneInverses)||meta.boneInverses.length!==bones*16||!meta.boneInverses.every(Number.isFinite))||meta.channels.some(c=>typeof c?.name!=='string'||!c.name||!Array.isArray(c.bones)||!Array.isArray(c.bindMatrix)||c.bindMatrix.length!==16||!c.bindMatrix.every(Number.isFinite)||c.matrixOffset!==offset||c.bones.join('\0')!==channel.bones.join('\0'))||new Set(meta.channels.map(c=>c.name)).size!==meta.channels.length||meta.frames!==Math.ceil(meta.duration*meta.sampleRate)+1||meta.sampleTimes.some((t,i)=>!Number.isFinite(t)||t<0||t>=meta.duration||i>0&&t<=meta.sampleTimes[i-1]||i<meta.frames-1&&Math.abs(t-i/meta.sampleRate)>1e-9))throw TypeError('Unsupported baked walking channels');
 const attachments=meta.attachments??[];if(!Array.isArray(attachments)||attachments.some((item,i)=>typeof item?.name!=='string'||!item.name||typeof item.parent!=='string'||!item.parent||item.matrixOffset!==offset+(bones+i)*16)||new Set(attachments.map(item=>item.name)).size!==attachments.length||offset+(bones+attachments.length)*16>meta.strideFloats)throw TypeError('Unsupported baked attachment channels');
 const source=new Float32Array(buffer),width=(bones+attachments.length)*4,data=new Float32Array(width*meta.frames*exitLayers*4);
 for(let frame=0;frame<meta.frames*exitLayers;frame++)data.set(source.subarray(frame*meta.strideFloats+offset,frame*meta.strideFloats+offset+(bones+attachments.length)*16),frame*(bones+attachments.length)*16);
 if(!data.every(Number.isFinite))throw TypeError('Non-finite baked walking matrix');
 const safeMeta=structuredClone(meta);Object.freeze(safeMeta.sampleTimes);if(safeMeta.boneInverses)Object.freeze(safeMeta.boneInverses);for(const item of safeMeta.channels){Object.freeze(item.bones);Object.freeze(item.bindMatrix);if(Array.isArray(item.bindMatrixInverse))Object.freeze(item.bindMatrixInverse);Object.freeze(item);}Object.freeze(safeMeta.channels);if(safeMeta.attachments){for(const item of safeMeta.attachments)Object.freeze(item);Object.freeze(safeMeta.attachments);}Object.freeze(safeMeta);
 const texture=new DataTexture(data,width,meta.frames*exitLayers,RGBAFormat,FloatType);texture.minFilter=texture.magFilter=NearestFilter;texture.generateMipmaps=false;texture.needsUpdate=true;
 return {texture,meta:safeMeta,bones:Object.freeze(channel.bones.slice()),dispose(){texture.dispose();}};
}

// Matrices are the canonical Skeleton.update output (bone world * inverse
// bind). canonicalMeshInverse maps that canonical world into this mesh's local
// frame, as in the already-validated WebGL research prototype. The caller owns
// the phase and must keep it within confirmed simulation time.
export function createBakedWalkNodes(bake,{bindMatrix,canonicalMeshInverse,phase=uniform(0)}={}){
 if(!bake?.texture?.isDataTexture||!bindMatrix?.isMatrix4||!canonicalMeshInverse?.isMatrix4||!phase?.isNode)throw TypeError('Invalid baked walking binding');
 return bakedWalkNodes(bake,{bind:uniform(bindMatrix),inverse:uniform(canonicalMeshInverse),phase});
}
function bakedWalkNodes(bake,{bind,inverse,phase,timing=null,exitBlend=null}){
 const {texture,meta}=bake,index=attribute('skinIndex','uvec4'),weight=attribute('skinWeight','vec4');
 const duration=timing?.duration??float(meta.duration),sampleRate=timing?.sampleRate??float(meta.sampleRate),frames=timing?.frames??float(meta.frames),lastSample=timing?.lastSample??float(meta.sampleTimes.at(-1));
 const t=meta.playback==='once'?phase.clamp(0,lastSample):phase.mod(duration),a=t.mul(sampleRate).floor().min(frames.sub(2)),b=a.add(1),start=a.div(sampleRate),end=b.equal(frames.sub(1)).select(lastSample,b.div(sampleRate)),fraction=t.sub(start).div(end.sub(start).max(.0000001)).clamp(0,1);
 function frame(bone,row){const x=bone.mul(4);return mat4(textureLoad(texture,ivec2(x,row)),textureLoad(texture,ivec2(x.add(1),row)),textureLoad(texture,ivec2(x.add(2),row)),textureLoad(texture,ivec2(x.add(3),row)));}
 function bone(i){if(!exitBlend)return frame(i,a).mul(float(1).sub(fraction)).add(frame(i,b).mul(fraction));return Fn(()=>{const one=float(1).sub(fraction),result=frame(i,a).mul(one).add(frame(i,b).mul(fraction)).toVar();If(exitBlend.greaterThan(0),()=>{const layer=exitBlend.clamp(0,1).mul((meta.exitLayers??1)-1),lo=layer.floor(),hi=lo.add(1).min((meta.exitLayers??1)-1),blend=layer.sub(lo),row=lo.mul(frames),next=hi.mul(frames),low=frame(i,a.add(row)).mul(one).add(frame(i,b.add(row)).mul(fraction)),high=frame(i,a.add(next)).mul(one).add(frame(i,b.add(next)).mul(fraction));result.assign(low.mul(float(1).sub(blend)).add(high.mul(blend)));});return result;})();}
 const matrix=bone(index.x).mul(weight.x).add(bone(index.y).mul(weight.y)).add(bone(index.z).mul(weight.z)).add(bone(index.w).mul(weight.w));
 const local=inverse.mul(matrix).mul(bind);
 return {phase,position:local.mul(vec4(positionLocal,1)).xyz,normal:local.transformDirection(normalLocal).xyz};
}

function resolveBakedExit(bake,phaseSource,phase,duration,{objectBlend=false}={}){
 const clip=bake.meta.clip;
 if(clip==='Idle'&&phaseSource?.resolveExit){
  const exit=phaseSource.resolveExit(float(0),RECOVERY_EXIT_SECONDS);
  const weight=exit.mul(exit).mul(float(3).sub(exit.mul(2)));
  return {phase:phase.mod(duration).mul(float(1).sub(weight)),exitBlend:null};
 }
 const fallback=objectBlend?reference('_wgExitBlend','float'):float(0);
 const exitBlend=(bake.meta.exitLayers??1)>1&&(objectBlend||phaseSource?.resolveExit)?
  phaseSource?.resolveExit?.(fallback,RECOVERY_EXIT_SECONDS)??fallback:null;
 return {phase,exitBlend};
}

// Texture and clip layout are shared per baked library; pose-specific values
// live on each mesh so identical animals can also reuse one material.
const bakedWalkGraphs=new WeakMap(),noClock={};
export function sharedBakedWalkGraph(bake,clock=null,phaseSource=null){
 if(!bake?.texture?.isDataTexture||clock!==null&&(!clock.node?.isNode||!Number.isFinite(clock.elapsed)))throw TypeError('Invalid shared baked walking graph');
 const recipe=bakedWalkRecipe({texture:bake.texture,clock:clock!==null,phaseSource:phaseSource!==null});let clocks=bakedWalkGraphs.get(bake);if(!clocks){clocks=new WeakMap();bakedWalkGraphs.set(bake,clocks);}const key=phaseSource?.sharedKey??phaseSource??clock??noClock;let variants=clocks.get(key);if(!variants){variants=new Map();clocks.set(key,variants);}let graph=variants.get(recipe.key);if(graph)return graph;
 const references={phaseOffset:reference('_wgWalkPhaseOffset','float'),clockWeight:reference('_wgWalkClockWeight','float'),bind:reference('_wgWalkBindMatrix','mat4'),inverse:reference('_wgWalkInverse','mat4'),duration:reference('_wgWalkDuration','float'),sampleRate:reference('_wgWalkSampleRate','float'),frames:reference('_wgWalkFrames','float'),lastSample:reference('_wgWalkLastSample','float')};
 const fallback=clock?(clock.motionNode??clock.node).mul(references.clockWeight).add(references.phaseOffset).max(0):references.phaseOffset;
 const rawPhase=phaseSource?phaseSource.resolve(fallback,bake.meta.clip,bake.meta.duration):fallback;
 const {phase,exitBlend}=resolveBakedExit(bake,phaseSource,rawPhase,references.duration,{objectBlend:true});
 const nodes=bakedWalkNodes(bake,{bind:references.bind,inverse:references.inverse,phase,timing:references,exitBlend});
 const recovery=bake.meta.clip==='Worker_GetUp'?reference('_wgRecoveryOffset','vec3'):null;
 const progress=phase.div(references.duration).clamp(0,1),recoveryBlend=progress.mul(progress).mul(float(3).sub(progress.mul(2)));
 graph=Object.freeze({position:Fn(()=>{normalLocal.assign(nodes.normal);return recovery?nodes.position.add(references.inverse.mul(vec4(recovery.mul(recoveryBlend),0)).xyz):nodes.position;})(),references:Object.freeze(references),recipe});variants.set(recipe.key,graph);return graph;
}

const bakedRigidGraphs=new WeakMap();
function sharedBakedRigidGraph(bake,clock=null,phaseSource=null){
 let clocks=bakedRigidGraphs.get(bake);if(!clocks){clocks=new WeakMap();bakedRigidGraphs.set(bake,clocks);}const key=phaseSource?.sharedKey??phaseSource??clock??noClock;let graph=clocks.get(key);if(graph)return graph;
 const offset=reference('_wgWalkPhaseOffset','float'),weight=reference('_wgWalkClockWeight','float'),index=reference('_wgWalkAttachmentIndex','float'),fallback=clock?(clock.motionNode??clock.node).mul(weight).add(offset).max(0):offset,phase=phaseSource?phaseSource.resolve(fallback,bake.meta.clip,bake.meta.duration):fallback,meta=bake.meta,t=phase.mod(meta.duration),a=t.mul(meta.sampleRate).floor().min(meta.frames-2),b=a.add(1),start=a.div(meta.sampleRate),end=b.equal(meta.frames-1).select(meta.sampleTimes.at(-1),b.div(meta.sampleRate)),fraction=t.sub(start).div(end.sub(start).max(.0000001)).clamp(0,1),x=index.add(bake.bones.length).mul(4);
 const frame=row=>mat4(textureLoad(bake.texture,ivec2(x,row)),textureLoad(bake.texture,ivec2(x.add(1),row)),textureLoad(bake.texture,ivec2(x.add(2),row)),textureLoad(bake.texture,ivec2(x.add(3),row))),matrix=frame(a).mul(float(1).sub(fraction)).add(frame(b).mul(fraction));
 graph=Object.freeze({position:Fn(()=>{normalLocal.assign(matrix.transformDirection(normalLocal).xyz);const position=matrix.mul(vec4(positionLocal,1)).xyz;if(!phaseSource?.clipNames)return position;const selected=phaseSource.clipNames.indexOf(bake.meta.clip);return phaseSource.clipNode.equal(selected).select(position,vec3(0));})()});clocks.set(key,graph);return graph;
}

// Native clip choice is evaluated on the GPU, like selecting the frame range
// of a baked texture. Reuse the admitted library textures and the same mesh;
// each clip keeps its own frame count/duration, bind basis and phase channel.
function bakedLocomotionGraph(bakes,phaseSource){
 const walk=bakes.get('Walk_Skip'),run=bakes.get('Run'),idle=bakes.get('Idle');
 if(!walk||run&&!phaseSource.runningNode?.isNode||idle&&!phaseSource.idleNode?.isNode)throw Error('Native locomotion selector unavailable');
 const bind=reference('_wgWalkBindMatrix','mat4'),inverse=reference('_wgWalkInverse','mat4');
 return Object.freeze({position:Fn(()=>{
  const position=vec3().toVar(),normal=vec3().toVar();
  function sample(bake){
   const rawPhase=phaseSource.resolve(float(0),bake.meta.clip,bake.meta.duration);
   const nodes=bakedWalkNodes(bake,{bind,inverse,...resolveBakedExit(bake,phaseSource,rawPhase,float(bake.meta.duration))});
   position.assign(nodes.position);normal.assign(nodes.normal);
  }
  const locomotion=()=>{if(run)If(phaseSource.runningNode.greaterThan(0),()=>{sample(run);}).Else(()=>{sample(walk);});else sample(walk);};
  if(idle)If(phaseSource.idleNode,()=>{sample(idle);}).Else(locomotion);else locomotion();
  normalLocal.assign(normal);return position;
 })()});
}
function compatibleLocomotionBakes(base,clips){
 const result=new Map([[base.meta.clip,base]]);
 for(const clip of clips){
  if(!clip?.texture?.isDataTexture||!['Walk_Skip','Run','Idle'].includes(clip.meta?.clip)||clip.meta.species!==base.meta.species||clip.meta.source!==base.meta.source||
    ['boneInverses','channels','attachments'].some(key=>JSON.stringify(clip.meta[key]??null)!==JSON.stringify(base.meta[key]??null)))throw Error('Incompatible baked locomotion rig');
  if(result.has(clip.meta.clip)&&result.get(clip.meta.clip)!==clip)throw Error('Ambiguous baked locomotion clip');result.set(clip.meta.clip,clip);
 }
 if(result.size>1&&((base.meta.attachments?.length??0)>0||!['Walk_Skip','Run','Idle'].includes(base.meta.clip)))throw Error('Unsupported baked locomotion attachments');
 return result;
}

// A bounded selection over resident clips, not another animation player. The
// caller supplies the authoritative phase and selection nodes; no CPU tick is
// introduced here. Rigid tools are the union of compatible authored channels.
function nativeActionBakes(base,values,phaseSource){
 const names=phaseSource.clipNames,allowed=base.meta.schema==='wg-worker-gpu-walk/1'?['Harvest','Plant','Water','Idle','Alert']:Object.hasOwn(ANIMAL_ACTIONS.animals,base.meta.species)?['Walking','Running','Charged_Upward_Slash','Right_Hand_Sword_Slash','Weapon_Combo','Weapon_Combo_2']:[];
 if(!Array.isArray(names)||names.length<1||names.length>4||new Set(names).size!==names.length||names.some(name=>!allowed.includes(name))||!phaseSource.clipNode?.isNode||typeof phaseSource.sampleClip!=='function')throw Error('Native action clip selector unavailable');
 const bakes=new Map();let attachments=null;
 for(const value of values){
  if(!value?.texture?.isDataTexture||!names.includes(value.meta?.clip)||bakes.has(value.meta.clip)||value.meta.species!==base.meta.species||value.meta.source!==base.meta.source||value.meta.sourceSha256!==base.meta.sourceSha256||['boneInverses','channels'].some(key=>JSON.stringify(value.meta[key]??null)!==JSON.stringify(base.meta[key]??null)))throw Error('Incompatible baked action rig');
  if(value.meta.attachments?.length){if(attachments&&JSON.stringify(attachments.meta.attachments)!==JSON.stringify(value.meta.attachments))throw Error('Incompatible baked action tools');attachments=value;}
  bakes.set(value.meta.clip,value);
 }
 if(bakes.size!==names.length)throw Error('Incomplete native action clips');
 return {clips:new Map(names.map(name=>[name,bakes.get(name)])),attachments};
}
function bakedActionGraph(bakes,phaseSource){
 const bind=reference('_wgWalkBindMatrix','mat4'),inverse=reference('_wgWalkInverse','mat4');
 return Object.freeze({position:Fn(()=>{
  const position=vec3().toVar(),normal=vec3(0,1,0).toVar();
  for(const [index,bake] of [...bakes.values()].entries())If(phaseSource.clipNode.equal(index),()=>{
   const nodes=bakedWalkNodes(bake,{bind,inverse,phase:phaseSource.resolve(float(0),bake.meta.clip,bake.meta.duration)});position.assign(nodes.position);normal.assign(nodes.normal);
  });
  normalLocal.assign(normal);return position;
 })()});
}

// One replica per source material and graph, scoped to the owning renderer.
// Progressive texture transitions update the single replica through its lease.
const sharedWalkMaterials=new WeakMap();let nextBakedMaterial=0;
function acquireWalkMaterial(renderer,original,graph,resourceRegistry){
 let graphs=sharedWalkMaterials.get(renderer);if(!graphs){graphs=new WeakMap();sharedWalkMaterials.set(renderer,graphs);}let sources=graphs.get(graph);if(!sources){sources=new WeakMap();graphs.set(graph,sources);}let record=sources.get(original);
 if(!record){const material=original.isNodeMaterial?cloneWebGpuNodeMaterial(original):renderer.library.fromMaterial(original);if(!material?.isNodeMaterial||material===original||material.positionNode||material.normalNode){if(material&&material!==original)material.dispose?.();throw Error('Unsupported baked walking material');}material.positionNode=graph.position;let unregister;try{unregister=typeof original._wgRegisterReplica==='function'?original._wgRegisterReplica(material):null;}catch(error){material.dispose();throw error;}let lease;try{if(resourceRegistry){lease=resourceRegistry.adopt({namespace:'baked-walk-material',key:String(++nextBakedMaterial),dispose:()=>material.dispose()});lease.commit();}}catch(error){unregister?.();if(lease)lease.release();else material.dispose();throw error;}record={material,unregister,lease,resourceRegistry,refs:0};sources.set(original,record);}
 if(record.resourceRegistry!==resourceRegistry)throw Error('Baked material resource owner changed');record.refs++;let released=false;return {material:record.material,release(){if(released)return;released=true;if(--record.refs===0){sources.delete(original);record.unregister?.();if(record.lease)record.lease.release();else record.material.dispose();}}};
}

// Opt-in only: separate meshes retain the live rig for attacks and physical
// poses. Materials and geometry are never modified on the source rig.
export function createBakedWalkPresentation({model,root,renderer,bake,confirmedClock=null,phaseSource=null,resourceRegistry=null,sourceMaterial=null}={}){
 if(sourceMaterial!==null&&typeof sourceMaterial!=='function'||resourceRegistry!==null&&typeof resourceRegistry?.adopt!=='function'||!model?.isObject3D||!root?.isObject3D||!renderer?.backend?.isWebGPUBackend||!bake?.texture||confirmedClock!==null&&(!confirmedClock.node?.isNode||!Number.isFinite(confirmedClock.elapsed)))throw TypeError('Invalid baked presentation');
 root.updateWorldMatrix(true,true);const rootInverse=new Matrix4().copy(root.matrixWorld).invert(),meshes=[],rigids=[],leases=[],replicaSources=new Map(),phaseOffset=uniform(0),clockEnabled=uniform(0);let enabled=false,disposed=false;
 const rigidOriginalMaterials=new Map(),restoreToolVisibility=captureWorkerToolMeshVisibility(model);
 try{
  // A full-body motion binding can retire before the first Water action. Pin
  // its canonical tool materials now, while that binding can still resolve them.
  for(const name of WORKER_TOOL_NAMES)model.getObjectByName(name)?.traverse(node=>{if(node.isMesh&&!node.isSkinnedMesh&&!rigidOriginalMaterials.has(node))rigidOriginalMaterials.set(node,sourceMaterial?sourceMaterial(node):node.material);});
  model.traverse(source=>{if(!source.isSkinnedMesh)return;
   const channel=bake.meta.channels.find(c=>c.name===source.name);if(!channel||source.skeleton.bones.map(b=>b.name).join('\0')!==bake.bones.join('\0')||source.bindMatrix.elements.some((value,i)=>!Number.isFinite(value)||Math.abs(value-channel.bindMatrix[i])>1e-6)||bake.meta.boneInverses&&(source.skeleton.boneInverses.length!==bake.bones.length||source.skeleton.boneInverses.some((matrix,bone)=>matrix.elements.some((value,i)=>!Number.isFinite(value)||Math.abs(value-bake.meta.boneInverses[bone*16+i])>1e-6))))throw Error('Unsupported baked walking rig');
   const inverse=new Matrix4().multiplyMatrices(rootInverse,source.matrixWorld).invert(),graph=sharedBakedWalkGraph(bake,confirmedClock,phaseSource);
   const convert=original=>{const lease=acquireWalkMaterial(renderer,original,graph,resourceRegistry);leases.push(lease);replicaSources.set(lease.material,original);return lease.material;};
   const original=sourceMaterial?sourceMaterial(source):source.material,material=Array.isArray(original)?original.map(convert):convert(original),mesh=new Mesh(source.geometry,material);if(phaseSource?.objectState)mesh._wgPhase=phaseSource.objectState;mesh._wgWalkBindMatrix=source.bindMatrix;mesh._wgWalkInverse=inverse;mesh._wgWalkPhaseOffset=phaseOffset.value;mesh._wgWalkClockWeight=clockEnabled.value;mesh._wgWalkDuration=bake.meta.duration;mesh._wgWalkSampleRate=bake.meta.sampleRate;mesh._wgWalkFrames=bake.meta.frames;mesh._wgWalkLastSample=bake.meta.sampleTimes.at(-1);mesh._wgRecoveryOffset=new Vector3();mesh._wgExitBlend=0;
   mesh.position.copy(source.position);mesh.quaternion.copy(source.quaternion);mesh.scale.copy(source.scale);mesh.matrixAutoUpdate=source.matrixAutoUpdate;if(!source.matrixAutoUpdate)mesh.matrix.copy(source.matrix);mesh.morphTargetInfluences=source.morphTargetInfluences;mesh.morphTargetDictionary=source.morphTargetDictionary;mesh.castShadow=source.castShadow;mesh.receiveShadow=source.receiveShadow;mesh.frustumCulled=false;mesh.visible=false;meshes.push({source,mesh,inverse,baseMaterial:original,proxy:null,visible:source.visible});
  });
  if(!meshes.length||meshes.length!==bake.meta.channels.length)throw Error('Incomplete baked walking rig');for(const item of meshes)item.source.parent.add(item.mesh);
  for(const [index,attachment] of (bake.meta.attachments??[]).entries()){const source=model.getObjectByName(attachment.name);if(!source?.isMesh||source.isSkinnedMesh||source.parent?.name!==attachment.parent)throw Error('Unsupported baked attachment rig');const graph=sharedBakedRigidGraph(bake,confirmedClock,phaseSource),convert=original=>{const lease=acquireWalkMaterial(renderer,original,graph,resourceRegistry);leases.push(lease);replicaSources.set(lease.material,original);return lease.material;},original=sourceMaterial?sourceMaterial(source):source.material,material=Array.isArray(original)?original.map(convert):convert(original),mesh=new Mesh(source.geometry,material);if(phaseSource?.objectState)mesh._wgPhase=phaseSource.objectState;mesh._wgWalkAttachmentIndex=index;mesh._wgWalkPhaseOffset=0;mesh._wgWalkClockWeight=0;mesh.castShadow=source.castShadow;mesh.receiveShadow=source.receiveShadow;mesh.frustumCulled=false;mesh.visible=false;root.add(mesh);rigids.push({source,mesh,baseMaterial:original,visible:source.visible,proxy:null});}
 }catch(error){for(const item of [...meshes,...rigids])item.mesh.removeFromParent();for(const lease of leases)lease.release();throw error;}
 function preparePick(pickPhaseSource=phaseSource,selectedBake=bake,pickRigids=rigids){
  if(disposed||!enabled)throw Error('Baked walk not active');
  const exit=pickPhaseSource?.status?.().exit?
   Math.max(0,Math.min(1,pickPhaseSource.sampleExit()/RECOVERY_EXIT_SECONDS)):null;
  const f=Math.fround,rawPhase=f(pickPhaseSource?.sampleForClip?pickPhaseSource.sampleForClip(selectedBake.meta.clip,selectedBake.meta.duration):pickPhaseSource?.status?.().installed?pickPhaseSource.sample():Math.max(0,f(f((confirmedClock?.motionNode??confirmedClock?.node)?.value??0)*f(clockEnabled.value))+f(phaseOffset.value))),idleExit=selectedBake.meta.clip==='Idle'?exit??0:0,idleWeight=idleExit*idleExit*(3-2*idleExit),phase=f((idleExit>0?rawPhase%selectedBake.meta.duration:rawPhase)*(1-idleWeight)),t=selectedBake.meta.playback==='once'?Math.min(phase,selectedBake.meta.sampleTimes.at(-1)):phase%selectedBake.meta.duration,a=Math.min(Math.floor(t*selectedBake.meta.sampleRate),selectedBake.meta.frames-2),b=a+1,start=a/selectedBake.meta.sampleRate,end=b===selectedBake.meta.frames-1?selectedBake.meta.sampleTimes.at(-1):b/selectedBake.meta.sampleRate,mix=Math.max(0,Math.min(1,(t-start)/Math.max(.0000001,end-start))),data=selectedBake.texture.image.data,bones=selectedBake.bones.length,stride=bones+(selectedBake.meta.attachments?.length??0),input=new Vector3(),v=new Vector4(),sum=new Vector4(),scratch=new Vector4(),matrix=new Matrix4();
  try{for(const item of meshes){const {mesh,source,inverse}=item;if(!item.proxy){const geometry=new BufferGeometry();geometry.setIndex(mesh.geometry.index);for(const [name,attribute] of Object.entries(mesh.geometry.attributes))if(name!=='position'&&name!=='skinIndex'&&name!=='skinWeight'&&name!=='normal')geometry.setAttribute(name,attribute);geometry.setAttribute('position',new BufferAttribute(new Float32Array(mesh.geometry.attributes.position.count*3),3));for(const group of mesh.geometry.groups)geometry.addGroup(group.start,group.count,group.materialIndex);geometry.setDrawRange(mesh.geometry.drawRange.start,mesh.geometry.drawRange.count);const proxy=new Mesh(geometry,mesh.material);proxy.position.copy(mesh.position);proxy.quaternion.copy(mesh.quaternion);proxy.scale.copy(mesh.scale);proxy.matrixAutoUpdate=mesh.matrixAutoUpdate;if(!proxy.matrixAutoUpdate)proxy.matrix.copy(mesh.matrix);proxy.visible=false;proxy.userData.wgCpuPickProxy=true;mesh.parent.add(proxy);item.proxy=proxy;}const output=item.proxy.geometry.attributes.position,index=source.geometry.attributes.skinIndex,weight=source.geometry.attributes.skinWeight;
   const exitLayers=(selectedBake.meta.exitLayers??1)-1,layer=(exit??mesh._wgExitBlend)*exitLayers;
   const lo=Math.floor(layer),hi=Math.min(lo+1,exitLayers),blend=layer-lo;
   for(let i=0;i<output.count;i++){mesh.getVertexPosition(i,input);v.set(input.x,input.y,input.z,1).applyMatrix4(source.bindMatrix);sum.set(0,0,0,0);for(let k=0;k<4;k++){const w=weight.getComponent(i,k),bone=index.getComponent(i,k);if(!w)continue;const x=((lo*selectedBake.meta.frames+a)*stride+bone)*16,y=((lo*selectedBake.meta.frames+b)*stride+bone)*16,u=((hi*selectedBake.meta.frames+a)*stride+bone)*16,z=((hi*selectedBake.meta.frames+b)*stride+bone)*16;for(let n=0;n<16;n++)matrix.elements[n]=(data[x+n]*(1-mix)+data[y+n]*mix)*(1-blend)+(data[u+n]*(1-mix)+data[z+n]*mix)*blend;sum.addScaledVector(scratch.copy(v).applyMatrix4(matrix),w);}if(selectedBake.meta.clip==='Worker_GetUp'){const u=Math.max(0,Math.min(1,phase/selectedBake.meta.duration)),m=u*u*(3-2*u),d=mesh._wgRecoveryOffset;sum.x+=d.x*m;sum.y+=d.y*m;sum.z+=d.z*m;}sum.applyMatrix4(inverse);output.setXYZ(i,sum.x,sum.y,sum.z);}output.needsUpdate=true;item.proxy.geometry.computeBoundingSphere();item.proxy.geometry.computeBoundingBox();mesh.visible=false;item.proxy.raycast=mesh.raycast;item.proxy.visible=item.visible;item.proxy.updateWorldMatrix(true,false);}for(const [i,item] of pickRigids.entries()){const attachment=item.attachmentName?(selectedBake.meta.attachments??[]).findIndex(value=>value.name===item.attachmentName):i;item.mesh.visible=false;if(attachment<0){if(item.proxy)item.proxy.visible=false;continue;}if(!item.proxy){item.proxy=new Mesh(item.mesh.geometry,item.mesh.material);item.proxy.matrixAutoUpdate=false;item.proxy.visible=false;item.proxy.userData.wgCpuPickProxy=true;root.add(item.proxy);}const x=(a*stride+bones+attachment)*16,y=(b*stride+bones+attachment)*16;for(let n=0;n<16;n++)item.proxy.matrix.elements[n]=data[x+n]*(1-mix)+data[y+n]*mix;item.mesh.visible=false;item.proxy.visible=true;item.proxy.updateWorldMatrix(true,false);}}
  catch(error){for(const item of [...meshes,...pickRigids]){if(item.proxy)item.proxy.visible=false;item.mesh.visible=item.visible;}throw error;}return ()=>{for(const item of [...meshes,...pickRigids]){if(item.proxy)item.proxy.visible=false;item.mesh.visible=item.visible;}};}
 // Rebind only a prepared material graph. Existing meshes, geometry, bind
 // transforms and source rig remain owned by this same presentation instance.
 function prepareMaterialVariant(nextPhaseSource,{clipBakes=[],allowDisabled=false}={}){
  if(disposed||!enabled&&!allowDisabled||typeof allowDisabled!=='boolean'||typeof nextPhaseSource?.resolve!=='function'||nextPhaseSource.objectState||!Array.isArray(clipBakes))throw Error('Baked material variant unavailable');
  const action=nextPhaseSource.clipNames!==undefined?nativeActionBakes(bake,clipBakes,nextPhaseSource):null;
  if(action)nextPhaseSource={...nextPhaseSource,clipNames:Object.freeze([...nextPhaseSource.clipNames]),sharedKey:undefined};
  if(action&&rigids.length)throw Error('Native action requires a body-only source presentation');
  let wasEnabled=enabled;const clips=action?.clips??compatibleLocomotionBakes(bake,clipBakes),combined=action?bakedActionGraph(clips,nextPhaseSource):clips.size>1?bakedLocomotionGraph(clips,nextPhaseSource):null;
  const alternateLeases=[],alternatives=[],sources=new Map(),snapshots=[],extraRigids=[];let closed=false,extrasActive=false;
  function release(){if(closed)return;closed=true;for(const item of extraRigids){item.mesh.removeFromParent();item.proxy?.removeFromParent();}for(const lease of alternateLeases)lease.release();}
  try{for(const item of [...meshes,...rigids]){
   const graph=meshes.includes(item)?combined??sharedBakedWalkGraph(bake,confirmedClock,nextPhaseSource):sharedBakedRigidGraph(bake,confirmedClock,nextPhaseSource),convert=original=>{const lease=acquireWalkMaterial(renderer,original,graph,resourceRegistry);alternateLeases.push(lease);sources.set(lease.material,original);return lease.material;},material=Array.isArray(item.baseMaterial)?item.baseMaterial.map(convert):convert(item.baseMaterial),geometry=item.mesh.geometry;
   alternatives.push(Object.freeze({mesh:item.mesh,material}));snapshots.push({item,material:item.mesh.material,geometry,position:geometry.attributes.position,index:geometry.index});
  }
   for(const [index,attachment] of (action?.attachments?.meta.attachments??[]).entries()){
    const source=model.getObjectByName(attachment.name);if(!source?.isMesh||source.isSkinnedMesh||source.parent?.name!==attachment.parent)throw Error('Unsupported native action tool');
    const graph=sharedBakedRigidGraph(action.attachments,confirmedClock,nextPhaseSource),original=rigidOriginalMaterials.get(source);if(!original)throw Error('Native action tool has no canonical material');
    const convert=value=>{const lease=acquireWalkMaterial(renderer,value,graph,resourceRegistry);alternateLeases.push(lease);sources.set(lease.material,value);return lease.material;},material=Array.isArray(original)?original.map(convert):convert(original),mesh=new Mesh(source.geometry,material);
    mesh._wgWalkAttachmentIndex=index;mesh._wgWalkPhaseOffset=0;mesh._wgWalkClockWeight=0;mesh.castShadow=source.castShadow;mesh.receiveShadow=source.receiveShadow;mesh.frustumCulled=false;mesh.visible=false;root.add(mesh);
    const item={mesh,material,source,visible:true,sourceVisible:source.visible,sourceParent:source.parent,geometry:source.geometry,position:source.geometry.attributes.position,index:source.geometry.index,attachmentName:attachment.name,proxy:null};extraRigids.push(item);alternatives.push(Object.freeze({mesh,material}));
   }
  }catch(error){release();throw error;}
  const toolsUnchanged=()=>extraRigids.every(item=>item.mesh.parent===root&&item.mesh.geometry===item.geometry&&item.mesh.material===item.material&&item.source.parent===item.sourceParent&&item.source.geometry===item.geometry&&item.geometry.attributes.position===item.position&&item.geometry.index===item.index&&item.source.visible===item.sourceVisible&&!item.mesh.visible);
  return {materialAlternatives:Object.freeze(alternatives),replicaSources:sources,reusable:extraRigids.length===0,prepareReuse(){if(closed||disposed||extrasActive||extraRigids.length||snapshots.some(({item,geometry,position,index})=>!item.mesh.parent||item.mesh.geometry!==geometry||geometry.attributes.position!==position||geometry.index!==index))throw Error('Retired baked graph changed');wasEnabled=enabled;for(const snapshot of snapshots)snapshot.material=snapshot.item.mesh.material;return true;},valid:()=>!closed&&!disposed&&!extrasActive&&enabled===wasEnabled&&toolsUnchanged()&&snapshots.every(({item,material,geometry,position,index})=>item.mesh.parent&&item.mesh.geometry===geometry&&geometry.attributes.position===position&&geometry.index===index&&item.mesh.material===material&&item.mesh.visible===(wasEnabled?item.visible:false)),
   activate(){if(closed||extrasActive||!toolsUnchanged())throw Error('Native action tools changed');for(const item of extraRigids){item.source.visible=false;item.mesh.visible=true;}extrasActive=true;},
   rollbackActivation(){if(closed||!extrasActive||extraRigids.some(item=>item.source.visible!==false))throw Error('Native action tools cannot be restored');for(const item of extraRigids){item.source.visible=item.sourceVisible;item.mesh.visible=false;}extrasActive=false;},
   deactivate(){if(closed||!extrasActive)throw Error('Native action variant is not active');restoreToolVisibility();for(const item of extraRigids)item.mesh.visible=false;extrasActive=false;},
   hideExtraMeshes(){for(const item of extraRigids)item.mesh.visible=false;},restoreExtraMeshes(){if(extrasActive)for(const item of extraRigids)item.mesh.visible=true;},
   preparePick:()=>{const clip=combined?nextPhaseSource.sampleClip():bake.meta.clip,selected=clips.get(clip);if(!selected)throw Error('Native picking clip unavailable');return preparePick(nextPhaseSource,selected,action?extraRigids:rigids);},dispose:release};
 }

 // Restore a presentation disabled for a candidate without resetting its
 // phase uniforms or bind transforms. The actor retains the original selection.
 function restoreVisibility(){if(disposed)throw Error('Baked presentation disposed');for(const item of [...meshes,...rigids]){item.source.visible=false;item.mesh.visible=item.visible;}enabled=true;}
 return {recoveryPoseMeshes(){if(disposed||!enabled)throw Error('Baked recovery pose is not active');const references=sharedBakedWalkGraph(bake,confirmedClock,phaseSource).references;return new Map(meshes.filter(({mesh})=>mesh.visible).map(({mesh})=>[mesh,references]));},restoreVisibility,hideSources(){for(const item of [...meshes,...rigids])item.source.visible=false;},get clip(){return bake.meta.clip;},prepareMaterialVariant,set(time,{advance=true,recoveryOffset=null,exitBlend=0}={}){if(disposed||!Number.isFinite(time)||time<0||!Number.isFinite(exitBlend)||exitBlend<0||exitBlend>1||typeof advance!=='boolean'||recoveryOffset!==null&&(!recoveryOffset.isVector3||![recoveryOffset.x,recoveryOffset.y,recoveryOffset.z].every(Number.isFinite)))throw TypeError('Invalid baked walking phase');if(!enabled){root.updateWorldMatrix(true,true);rootInverse.copy(root.matrixWorld).invert();for(const item of meshes)item.inverse.multiplyMatrices(rootInverse,item.source.matrixWorld).invert();}if(confirmedClock&&advance){const now=(confirmedClock.motionNode??confirmedClock.node).value,offset=time-now,reconstructed=Math.fround(Math.fround(now)+Math.fround(offset)),safe=Number.isFinite(reconstructed)&&reconstructed>=0&&reconstructed<bake.meta.duration&&Math.abs(reconstructed-time)<=.0001;clockEnabled.value=safe?1:0;phaseOffset.value=safe?offset:time;}else{clockEnabled.value=0;phaseOffset.value=time;}for(const {mesh} of [...meshes,...rigids]){mesh._wgWalkPhaseOffset=phaseOffset.value;mesh._wgWalkClockWeight=clockEnabled.value;mesh._wgExitBlend=exitBlend;if(mesh._wgRecoveryOffset){if(recoveryOffset)mesh._wgRecoveryOffset.copy(recoveryOffset);else mesh._wgRecoveryOffset.set(0,0,0);}}restoreVisibility();},motionMeshes(){if(disposed)throw Error('Baked walking presentation disposed');return [...meshes,...rigids].map(item=>item.mesh);},motionReplicaSources(){if(disposed)throw Error('Baked walking presentation disposed');return replicaSources;},admissionObjects(){if(disposed)throw Error('Baked walking presentation disposed');return [...meshes,...rigids].flatMap(item=>[item.source,item.mesh]);},supportsExitBlend(){return (bake.meta.exitLayers??1)>1;},preparePick,isEnabled(){return enabled;},status(){return {enabled,confirmedClock:!!confirmedClock,phaseOffset:phaseOffset.value,clockWeight:clockEnabled.value};},disable(){if(disposed||!enabled)return;for(const item of [...meshes,...rigids]){item.source.visible=item.visible;item.mesh.visible=false;}enabled=false;},dispose(){if(disposed)return;this.disable();disposed=true;for(const item of meshes){item.mesh.removeFromParent();if(item.proxy){item.proxy.removeFromParent();item.proxy.geometry.dispose();}}for(const item of rigids){item.mesh.removeFromParent();item.proxy?.removeFromParent();}for(const lease of leases)lease.release();}};
}
