const resourceKey='__remoteGpuId';

export function withUnculledRecoveryMeshes(meshes,render){
 const culled=new Map(meshes.map(mesh=>[mesh,mesh.frustumCulled]));
 try{
  for(const mesh of culled.keys())mesh.frustumCulled=false;
  return render();
 }finally{
  for(const [mesh,value] of culled)mesh.frustumCulled=value;
 }
}

export function captureRemoteRecoveryPose(backend,meshes,camera,render){
 const original=backend.draw;
 let witness=null;
 backend.draw=function(object,...args){
  const result=original.call(this,object,...args);
  const references=object.camera===camera&&meshes.get(object.object);
  if(witness||!references)return result;
  for(const group of object.getBindings())for(const binding of group.bindings){
   if(!binding.isNodeUniformsGroup)continue;
   const phase=binding.uniforms.find(value=>value.nodeUniform?.node===references.phaseOffset.node);
   const weight=binding.uniforms.find(value=>value.nodeUniform?.node===references.clockWeight.node);
   const id=this.get(binding).buffer?.[resourceKey];
   if(phase?.itemSize===1&&weight?.itemSize===1&&typeof id==='string'){
    witness={id,phaseOffset:phase.offset*4,weightOffset:weight.offset*4};return result;
   }
  }
  return result;
 };
 try{return {rendered:render(),witness};}finally{backend.draw=original;}
}

export function captureRecoveredGateOpenings(backend,gates,camera,render){
 const draw=backend.draw,witness=new Map(),meshes=new Map(gates.map(gate=>[gate.mesh,gate]));
 backend.draw=function(object,...args){
  const result=draw.call(this,object,...args);
  const gate=object.camera===camera&&meshes.get(object.object);
  if(!gate||witness.has(gate.gateId))return result;
  for(const group of object.getBindings())for(const binding of group.bindings){
   if(!binding.isNodeUniformsGroup)continue;
   const opening=binding.uniforms.find(value=>value.nodeUniform?.node===gate.openingNode);
   const id=this.get(binding).buffer?.[resourceKey];
   if(opening?.itemSize===1&&typeof id==='string'){
    witness.set(gate.gateId,{gateId:gate.gateId,id,offset:opening.offset*4});return result;
   }
  }
  return result;
 };
 try{
  const rendered=withUnculledRecoveryMeshes([...meshes.keys()],render);
  return {rendered,witness:witness.size===gates.length?gates.map(gate=>witness.get(gate.gateId)):null};
 }finally{backend.draw=draw;}
}

export function captureRemoteGuardianPose(backend,root,camera,render){
 // A replacement must submit the rig even if the current camera would cull it.
 const meshes=new Map(),draw=backend.draw,uniforms=[];
 root.traverseVisible(mesh=>{if(mesh.isSkinnedMesh){meshes.set(mesh,mesh.frustumCulled);mesh.frustumCulled=false;}});
 const seen=new Set();
 backend.draw=function(object,...args){
  const result=draw.call(this,object,...args),mesh=object.object;
  if(object.camera!==camera||!meshes.has(mesh)||seen.has(mesh))return result;
  for(const group of object.getBindings())for(const binding of group.bindings){
   if(!binding.isUniformBuffer||binding.buffer!==mesh.skeleton.boneMatrices)continue;
   const id=this.get(binding).buffer?.[resourceKey];
   if(typeof id==='string'){
    uniforms.push({id,values:binding.buffer.slice()});seen.add(mesh);return result;
   }
  }
  return result;
 };
 try{
  const rendered=render();
  return {rendered,witness:seen.size&&seen.size===meshes.size?uniforms:null};
 }finally{backend.draw=draw;for(const [mesh,culled] of meshes)mesh.frustumCulled=culled;}
}

export function captureRecoveredStationaryBodies(backend,roots,camera,render){
 const draw=backend.draw,meshes=new Map(),seen=new Set();
 const populated=roots.map(root=>{
  const before=meshes.size;
  root.traverseVisible(mesh=>{
   if(mesh.isMesh&&mesh.material?.visible!==false){meshes.set(mesh,mesh.frustumCulled);mesh.frustumCulled=false;}
  });
  return meshes.size>before;
 });
 backend.draw=function(object,...args){
  const result=draw.call(this,object,...args);
  if(object.camera===camera&&meshes.has(object.object))seen.add(object.object);
  return result;
 };
 try{
  const rendered=render();
  return {rendered,complete:populated.every(Boolean)&&seen.size===meshes.size};
 }finally{backend.draw=draw;for(const [mesh,culled] of meshes)mesh.frustumCulled=culled;}
}

export function recoveredGuardianPoseUniforms(witness,boneCount){
 if(!Array.isArray(witness)||!witness.length||witness.length>32)return null;
 const rows=new Map();
 for(const row of witness){
  const {id,values}=row??{};
  if(typeof id!=='string'||!(values instanceof Float32Array)||values.length%16||
     values.length/16>boneCount||values.length/16<Math.max(1,boneCount-2)||!values.every(Number.isFinite))return null;
  const old=rows.get(id);
  if(old&&(values.length!==old.length||!values.every((n,i)=>n===old[i])))return null;
  rows.set(id,values);
 }
 return rows;
}

export function submittedGuardianPose(op,snapshot,required,gpuWrittenBuffers){
 // Compare the CPU-prepared pose with the exact retained uniform generation
 // consumed by a nonempty draw, after ordered uploads and before submission.
 const matched=new Set(),eligible=new Map();
 for(const [id,values] of required){
  const entry=snapshot.get(id),shadow=entry?.uniformShadow;
  if(!shadow||gpuWrittenBuffers.has(id)||shadow.byteLength!==values.byteLength)continue;
  const bytes=new Uint8Array(values.buffer,values.byteOffset,values.byteLength);
  if(shadow.every((byte,i)=>byte===bytes[i]))eligible.set(id,entry);
 }
 for(const commandBuffer of op.args[0]){
  if(commandBuffer.texturePreparation)continue;
  for(const pass of commandBuffer.__remoteCommands){
   if(pass.method!=='beginRenderPass'||!pass.args[0]?.colorAttachments?.some(Boolean))continue;
   const bound=new Map();
   for(const {method,args} of pass.commands){
    if(method==='setBindGroup'){
     const group=snapshot.get(args[1]?.[resourceKey]),ids=[];
     if(group?.kind==='createBindGroup'&&(!args[2]||args[2].every(offset=>offset===0)))for(const {resource} of group.descriptor.entries){
      const id=resource.buffer?.[resourceKey],entry=eligible.get(id);
      if(entry&&group.dependencyEntries.get(id)===entry&&!(resource.offset??0)&&
         (resource.size??entry.uniformShadow.length)===entry.uniformShadow.length)ids.push(id);
     }
     bound.set(args[0],ids);
    }else if((method==='draw'||method==='drawIndexed')&&args[0]>0&&(args[1]??1)>0){
     for(const ids of bound.values())for(const id of ids)matched.add(id);
    }else if(method==='executeBundles')bound.clear();
   }
  }
 }
 return matched;
}

// Read the exact retained uniform generation used by a populated render draw.
// A writeBuffer, a texture job or an unused bind group cannot attest the pose.
export function submittedRecoveryPose(op,snapshot,value,phase){
 const {id,phaseOffset,weightOffset}=value??{},buffer=snapshot.get(id);
 if(!buffer?.uniformShadow||phaseOffset===weightOffset||
    ![phaseOffset,weightOffset].every(offset=>uniformOffset(buffer,offset)))return null;
 const bytes=new DataView(buffer.uniformShadow.buffer,buffer.uniformShadow.byteOffset,buffer.uniformShadow.byteLength);
 if(bytes.getFloat32(phaseOffset,true)!==phase||bytes.getFloat32(weightOffset,true)!==0)return null;
 return submittedUniform(op,snapshot,id,buffer,[phaseOffset,weightOffset])?{phase,weight:0}:null;
}

export function recoveredGateOpeningUniforms(witness,expected){
 if(!Array.isArray(witness)||witness.length!==expected.length)return null;
 const offsets=new Set();
 for(const [i,row] of witness.entries()){
  if(row?.gateId!==expected[i].gateId||typeof row.id!=='string'||!Number.isSafeInteger(row.offset)||row.offset<0||row.offset%4)return null;
  const key=JSON.stringify([row.id,row.offset]);
  if(offsets.has(key))return null;
  offsets.add(key);
 }
 return witness.map(({gateId,id,offset},i)=>({gateId,id,offset,opening:Math.fround(expected[i].opening)}));
}

export function submittedGateOpening(op,snapshot,{id,offset,opening},gpuWrittenBuffers){
 const buffer=snapshot.get(id);
 if(!buffer?.uniformShadow||gpuWrittenBuffers.has(id)||!uniformOffset(buffer,offset))return false;
 const bytes=new DataView(buffer.uniformShadow.buffer,buffer.uniformShadow.byteOffset,buffer.uniformShadow.byteLength);
 return bytes.getFloat32(offset,true)===opening&&submittedUniform(op,snapshot,id,buffer,[offset]);
}

const uniformOffset=(buffer,offset)=>Number.isSafeInteger(offset)&&offset>=0&&offset%4===0&&offset+4<=buffer.uniformShadow.length;

function submittedUniform(op,snapshot,id,buffer,offsets){
 for(const commandBuffer of op.args[0]){
  if(commandBuffer.texturePreparation)continue;
  for(const pass of commandBuffer.__remoteCommands){
   if(pass.method!=='beginRenderPass'||!pass.args[0]?.colorAttachments?.some(Boolean))continue;
   const bound=new Map();
   for(const {method,args} of pass.commands){
    if(method==='setBindGroup'){
     const group=snapshot.get(args[1]?.[resourceKey]);
     const usesBuffer=group?.kind==='createBindGroup'&&(!args[2]||args[2].every(offset=>offset===0))&&
       group.dependencyEntries.get(id)===buffer&&group.descriptor.entries.some(({resource})=>{
        const begin=resource.offset??0,end=begin+(resource.size??buffer.uniformShadow.length-begin);
        return resource.buffer?.[resourceKey]===id&&offsets.every(offset=>offset>=begin&&offset+4<=end);
       });
     bound.set(args[0],usesBuffer);
    }else if((method==='draw'||method==='drawIndexed')&&args[0]>0&&(args[1]??1)>0&&[...bound.values()].some(Boolean)){
     return true;
    }else if(method==='executeBundles')bound.clear();
   }
  }
 }
 return false;
}
