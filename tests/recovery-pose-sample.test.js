import test from 'node:test';
import assert from 'node:assert/strict';
import {Group,Bone,Mesh,PerspectiveCamera,Vector3} from 'three';
import {RecoveryPoseSample} from '../src/rendering/recovery-pose-sample.js';
import {captureRecoveredStationaryBodies,withUnculledRecoveryMeshes} from '../src/rendering/remote-recovery-pose.js';
test('reuses complete physical-time pose including passive descendants',()=>{
 const root=new Group(),model=new Group(),hip=new Bone(),tail=new Bone();root.add(model);model.add(hip);hip.add(tail);
 const sample=new RecoveryPoseSample(model);hip.position.set(1,2,3);tail.rotation.z=.7;tail.scale.setScalar(.9);sample.capture(.4);
 const expected=tail.getWorldPosition(new Vector3());hip.position.set(0,0,0);tail.rotation.z=0;tail.scale.setScalar(1);
 assert.equal(sample.apply(.4),true);assert.ok(tail.getWorldPosition(new Vector3()).distanceTo(expected)<1e-9);assert.equal(tail.rotation.z,.7);assert.equal(tail.scale.x,.9);
 assert.equal(sample.apply(.41),false);
 root.position.x=2;assert.equal(sample.apply(.4),false);
 root.position.x=0;root.rotation.y=.2;assert.equal(sample.apply(.4),false);
 root.rotation.y=0;model.scale.setScalar(2);assert.equal(sample.apply(.4),false);
});

test('a recovered stationary body requires its visible meshes in the main draw',()=>{
 const first=new Group(),second=new Group(),one=new Mesh(),two=new Mesh(),hidden=new Mesh();
 hidden.visible=false;first.add(one,hidden);second.add(two);
 const camera=new PerspectiveCamera(),shadow=new PerspectiveCamera();
 const draw=()=>{},backend={draw};
 const capture=useSecond=>captureRecoveredStationaryBodies(backend,[first,second],camera,()=>{
  assert.equal(one.frustumCulled,false);
  assert.equal(two.frustumCulled,false);
  backend.draw({camera,object:one});
  backend.draw({camera:useSecond?camera:shadow,object:two});
  return true;
 });
 assert.deepEqual(capture(false),{rendered:true,complete:false});
 assert.deepEqual(capture(true),{rendered:true,complete:true});
 assert.equal(backend.draw,draw);
 assert.equal(one.frustumCulled,true);
 assert.equal(two.frustumCulled,true);
});

test('only the recovered meshes bypass culling, for one synchronous draw',()=>{
 const gate=new Mesh(),alreadyUnculled=new Mesh(),unrelatedWall=new Mesh();
 alreadyUnculled.frustumCulled=false;
 const render=()=>{
  assert.equal(gate.frustumCulled,false);
  assert.equal(alreadyUnculled.frustumCulled,false);
  assert.equal(unrelatedWall.frustumCulled,true);
 };
 assert.equal(withUnculledRecoveryMeshes([gate,alreadyUnculled,gate],()=>{render();return true;}),true);
 assert.equal(gate.frustumCulled,true);
 assert.throws(()=>withUnculledRecoveryMeshes([gate,alreadyUnculled],()=>{render();throw Error('draw failed');}),/draw failed/);
 assert.equal(gate.frustumCulled,true);
 assert.equal(alreadyUnculled.frustumCulled,false);
});
