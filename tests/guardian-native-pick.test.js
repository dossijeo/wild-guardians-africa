import assert from 'node:assert/strict';
import test from 'node:test';
import {guardianFrameTokenMatches,pickSubmittedGuardian} from '../src/rendering/guardian-native-pick.js';

function fixture(){
 const prepared={version:1,kind:26,worldBoundary:{version:1,authorityEpoch:'s',nativeSession:1,ticket:1,effectiveTime:8},
  sourceControlSequence:2,endTime:14,actorId:21,bodyId:1,targetId:14,centerId:2,requestSequence:2,slot:0,generation:3,
  radius:.9,x:75,z:18,phase:0,yaw:0,targetX:89,targetZ:-7,centerX:83,centerZ:0};
 const reference={...prepared,worldBoundary:{...prepared.worldBoundary,ticket:2,effectiveTime:10},endTime:16};
 const token={sequence:66,terrainGeneration:9,selectableGeneration:237,cameraVersion:36,viewportVersion:1};
 const guardianContext={publication:{sequence:66}};
 const pointerBinding={nativeAnimalCrop:prepared,relativeTime:.5,semantic:'relative',epoch:8,elapsed:8.5,executionEpoch:10};
 const original={sequence:42,clockElapsed:10.5,worldBoundary:reference.worldBoundary,cameraVersion:36,viewportVersion:1,bindings:[pointerBinding]};
 const witness={...original,sequence:44,clockElapsed:11.25,bindings:[{...pointerBinding,relativeTime:1.25,elapsed:9.25}]};
 let drawing,selected='animal-21';
 const surface={stream:{status:()=>({sequence:66})},terrain:{revisionGeneration:()=>9,status:()=>({pending:false})},
  selectableGeneration:237,nativeGuardianPickReference:()=>reference,guardianContext:()=>guardianContext,
  withSubmittedPickTime(frame,operation){drawing=frame;try{return operation();}finally{drawing=null;}},
  pick(coordinate){assert.equal(drawing.sequence,42);assert.equal(drawing.getAnimalCropAge(prepared),.5);
   return {sequence:66,entityId:selected,point:coordinate};}
 };
 const input={surface,source:{token:{...token,sequence:60,selectableGeneration:229},reference,worldBoundary:reference.worldBoundary,transportSequence:42},
  rendered:{token,reference,worldBoundary:reference.worldBoundary},submission:{sequence:44,guardianPointerFrame:witness,guardianPointerOriginal:original},
  cameraVersion:36,viewportVersion:1,coordinate:{x:0,y:.008}};
 return {input,witness,original,guardianContext,select(id){selected=id;}};
}

test('a Guardian click takes the existing ray and animal into an acknowledged frame across a publication advance',()=>{
 const {input,guardianContext}=fixture();
 assert.equal(guardianFrameTokenMatches(input.source.token,input.rendered.token),false);
 assert.deepEqual(pickSubmittedGuardian(input),{sequence:66,entityId:'animal-21',point:input.coordinate,
  guardianContext,guardianSubmittedFrame:input.rendered.token});
});

test('Guardian cannot borrow another submitted camera, terrain, body, or draw',()=>{
 for(const mutate of [
  f=>f.input.cameraVersion++,f=>f.input.viewportVersion++,f=>f.input.surface.selectableGeneration++,
  f=>f.input.source.token.terrainGeneration++,f=>f.input.source.token.sequence=67,
  f=>f.input.source.reference={...f.input.source.reference,generation:4},
  f=>f.input.rendered.worldBoundary={...f.witness.worldBoundary,ticket:3},
  f=>f.input.submission.sequence++,f=>delete f.input.submission.guardianPointerFrame,
  f=>f.witness.cameraVersion++,f=>f.witness.viewportVersion++,
  f=>f.original.sequence++,f=>f.original.cameraVersion++,f=>delete f.input.submission.guardianPointerOriginal,
  f=>f.witness.bindings[0].executionEpoch++,f=>f.witness.bindings.length=0,
  f=>f.select('animal-22'),f=>f.select(null),
 ]){
  const f=fixture();mutate(f);assert.throws(()=>pickSubmittedGuardian(f.input),/Stale WebGPU pick/);
 }
});
