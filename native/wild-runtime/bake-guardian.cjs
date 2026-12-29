'use strict';

// The Guardian is distributed as a single rig with embedded textures and
// separate tracks for the mantle, levitation and the four hand gestures.
const {createHash}=require('node:crypto');

async function bakeGuardian(plan,bytes,loader,three){
  const jsonEnd=20+bytes.readUInt32LE(12);
  const doc=JSON.parse(bytes.toString('utf8',20,jsonEnd));
  const binary=bytes.subarray(jsonEnd+8);
  const sourceSha256=createHash('sha256').update(bytes).digest('hex');
  plan.mapping={sourceSha256,primitives:doc.meshes.flatMap((m,mesh)=>
    m.primitives.map(({material},primitive)=>({mesh,primitive,material})))};
  plan.materialDoc=doc;
  plan.embedded=doc.images.map(image=>{
    const v=doc.bufferViews[image.bufferView],offset=v.byteOffset??0;
    if(v.buffer!==0||offset+v.byteLength>binary.length)throw Error('Guardian image outside GLB');
    return binary.subarray(offset,offset+v.byteLength);
  });
  // Let Three decode geometry and animation only. Sharp reads the image
  // buffer views above so the build never needs a browser image decoder.
  const scene=structuredClone(doc);
  delete scene.images;delete scene.textures;delete scene.materials;
  for(const mesh of scene.meshes)for(const primitive of mesh.primitives)delete primitive.material;
  const header=Buffer.from(JSON.stringify(scene));
  const padded=(header.length+3)&~3;
  const clean=Buffer.alloc(20+padded+8+binary.length,32);
  bytes.copy(clean,0,0,20);
  clean.writeUInt32LE(clean.length,8);
  clean.writeUInt32LE(padded,12);
  header.copy(clean,20);
  bytes.copy(clean,20+padded,jsonEnd);
  const gltf=await loader.parseAsync(clean.buffer.slice(clean.byteOffset,clean.byteOffset+clean.length),'');
  gltf.scene.updateMatrixWorld(true);
  const channels=[];
  let skeleton;
  gltf.scene.traverse(mesh=>{
    if(!mesh.isSkinnedMesh)return;
    skeleton??=mesh.skeleton;
    channels.push({name:mesh.name,bindMatrix:mesh.bindMatrix.toArray(),bindMatrixInverse:mesh.bindMatrixInverse.toArray()});
  });
  if(!channels.length||!skeleton)throw Error('Missing Guardian skin');
  const bones=skeleton.bones.map(b=>b.name);
  const {guardianHandEmitters,guardianHandPosition}=await import(require('node:url').pathToFileURL(plan.hands));
  const emitters=guardianHandEmitters(gltf.scene);
  const hands=['L','R'].map(side=>gltf.scene.getObjectByName('Hand'+side)??gltf.scene.getObjectByName('Hand.'+side));
  if(hands.some(h=>!emitters.has(h)))throw Error('Missing spell emitters');
  const clips=[];
  const sampleRate=30,duration=2.2,frames=Math.round(duration*sampleRate);
  const sampleTimes=Array.from({length:frames},(_,i)=>i/sampleRate);
  for(const name of ['Spell_Grow','Spell_Multiply','Spell_Shield','Spell_Attack']){
    const mixer=new three.AnimationMixer(gltf.scene);
    const actions=[name,'Float','Mantle_Spell'].map(id=>{
      const clip=three.AnimationClip.findByName(gltf.animations,id);
      if(!clip||clip.duration<=0)throw Error('Missing Guardian animation '+id);
      return mixer.clipAction(clip).play();
    });
    actions[0].setLoop(three.LoopOnce,1);
    actions[0].clampWhenFinished=true;
    const palette=new Float32Array(frames*bones.length*16);
    const emit=[];
    for(const [frame,age] of sampleTimes.entries()){
      // webgpu-guardian-attack.js samples the release and follow-through
      // separately to align the strike with the confirmed 240 ms impact.
      const phase=name!=='Spell_Attack'?age/1.5:age<=.24?.1+age/.24*.5:.6+(age-.24)/1.5*.4;
      for(const [index,action] of actions.entries()){
        const length=action.getClip().duration;
        action.time=index===0?Math.min(1,phase)*length:age%length;
      }
      mixer.update(0);
      gltf.scene.updateMatrixWorld(true);
      skeleton.update();
      emit.push(hands.flatMap(h=>guardianHandPosition(emitters,h,new three.Vector3()).toArray()));
      palette.set(skeleton.boneMatrices,frame*bones.length*16);
    }
    mixer.stopAllAction();
    if(!palette.every(Number.isFinite))throw Error('Nonfinite Guardian pose');
    clips.push({channels,sourceSha256,matrices:Buffer.from(palette.buffer),
      descriptor:{name,frames,sampleRate,sampleTimes,duration,playback:'once',layers:1,bones,
        matrixCount:frames*bones.length,attachments:[],emit}});
  }
  // Tutorial's ungestured Guardian3D pose: the actual Idle, Float and
  // Mantle_Breeze actions run concurrently at weight 1. This is a new WGA
  // clip; original spell clips below are unchanged.
  {
    const mixer=new three.AnimationMixer(gltf.scene);
    const names=['Idle','Float','Mantle_Breeze'];
    const originals=names.map(name=>{
      const clip=three.AnimationClip.findByName(gltf.animations,name);
      if(!clip||!(clip.duration>0))throw Error('Missing tutorial Guardian clip '+name);
      return clip;
    });
    // Joint centers and positive Y axes in bind space. Applying a skin
    // palette reconstructs their current frame without a second skeleton.
    const pointing=[];
    for (const side of ['L','R']) {
      let parent=null;
      for(const part of ['Arm','Forearm','Hand']){
        const index=bones.findIndex(n=>n.replace('.','')===part+side);
        const bone=skeleton.bones[index];
        if(!bone || (parent&&bone.parent!==parent))throw Error('Missing guardian joint '+part+side);
        parent=bone;
        const bind=skeleton.boneInverses[index].clone().invert().elements;
        pointing.push({index,origin:bind.slice(12,15),axis:bind.slice(4,7)});
      }
      if(parent.children.length)throw Error('Guardian hand descendants require additional rotation');
    }
    const actions=originals.map(clip=>mixer.clipAction(clip).play());
    const duration=Math.min(...originals.map(clip=>clip.duration)),sampleRate=30,frames=Math.ceil(duration*sampleRate),sampleTimes=Array.from({length:frames},(_,i)=>i/sampleRate);
    const palette=new Float32Array(frames*bones.length*16);
    for(const [frame,time] of sampleTimes.entries()){
      actions.forEach((action,i)=>{action.enabled=true;action.weight=1;action.time=time%originals[i].duration;});
      mixer.update(0);gltf.scene.updateMatrixWorld(true);skeleton.update();palette.set(skeleton.boneMatrices,frame*bones.length*16);
    }
    mixer.stopAllAction();
    if(!palette.every(Number.isFinite))throw Error('Nonfinite tutorial Guardian pose');
    clips.push({channels,sourceSha256,matrices:Buffer.from(palette.buffer),descriptor:{name:'Tutorial_Idle',pointing,frames,sampleRate,sampleTimes,duration,playback:'loop',layers:1,bones,matrixCount:frames*bones.length,attachments:[]}});
  }
  // The fifth summon uses the original ungestured mixer, followed by
  // the authored lap pose and wind. Keep the four casts and guide intact.
  {
    const source=name=>import(new URL(name+'.js',require('node:url').pathToFileURL(plan.hands)));
    const {GuardianLapPose}=await source('guardian-lap-pose');
    const {GuardianPose}=await source('guardian-pose');
    const {spellWindBinding}=await source('guardian-spell-wind');
    const duration=2.8, frames=Math.round(duration*sampleRate);
    const sampleTimes=Array.from({length:frames},(_,i)=>i/sampleRate);
    const mixer=new three.AnimationMixer(gltf.scene);
    const actions=['Idle','Float','Mantle_Breeze'].map(name=>
      mixer.clipAction(three.AnimationClip.findByName(gltf.animations,name)).play());
    // Both the targets and the reach clamp in GuardianLapPose use metres.
    // Solve at world scale, then restore model space before sampling.
    const group=new three.Group();
    const initialScale=gltf.scene.scale.clone();
    const lap=new GuardianLapPose(gltf.scene,group),pose=new GuardianPose(gltf.scene,mixer),wind=[];
    gltf.scene.traverse(bone=>{
      if(!bone.isBone)return;
      const binding=spellWindBinding(bone);
      if(binding)wind.push(binding);
    });
    if(lap.sides.length!==2||!wind.length)throw Error('Missing ritual rig');
    const ease=x=>{const t=Math.max(0,Math.min(1,x));return t*t*(3-2*t);};
    const palette=new Float32Array(frames*bones.length*16),emit=[];
    for(const [frame,age] of sampleTimes.entries()){
      const focus=ease((age-.2)/.45)*(1-ease((age-2.05)/.45));
      for(const action of actions)action.time=age%action.getClip().duration;
      pose.update();
      gltf.scene.scale.setScalar(2.4);
      gltf.scene.updateMatrixWorld(true);
      lap.update(focus);
      gltf.scene.scale.copy(initialScale);
      for(const {bone,phase} of wind){
        bone.rotation.z+=.08*focus*Math.sin(age*5-phase);
        bone.rotation.x+=.1*focus*Math.sin(age*4-phase);
      }
      gltf.scene.updateMatrixWorld(true);
      skeleton.update();
      emit.push(hands.flatMap(h=>guardianHandPosition(emitters,h,new three.Vector3()).toArray()));
      palette.set(skeleton.boneMatrices,frame*bones.length*16);
    }
    mixer.stopAllAction();
    if(!palette.every(Number.isFinite)||!emit.every(v=>v.every(Number.isFinite)))throw Error('Nonfinite ritual pose');
    clips.push({channels,sourceSha256,matrices:Buffer.from(palette.buffer),
      descriptor:{name:'Spell_Awakening',frames,sampleRate,sampleTimes,duration,playback:'once',layers:1,bones,
        matrixCount:frames*bones.length,attachments:[],emit}});
  }
  return {gltf,clips};
}
module.exports=bakeGuardian;
