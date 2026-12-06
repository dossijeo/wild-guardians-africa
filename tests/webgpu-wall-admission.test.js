import test from 'node:test';
import assert from 'node:assert/strict';
import {Group} from 'three';
import {createWebGpuAdmittedWall} from '../src/rendering/webgpu-wall-admission.js';

const turn=()=>new Promise(resolve=>setImmediate(resolve));
function fixture({prepareInitial=false}={}){
 const requests=[],walls=[],errors=[];let ready=0;
 class Wall extends Group{
  constructor(value){super();this.stageKey=value.stage;this.entityId=value.id;this.gate=value.gate;this.lastStatus=value.stage;this.visual=value.stage==='ruined'?0:1;this.parts=[{stage:value.stage,mesh:new Group()}];this.disposed=false;walls.push(this);}
  nextConfirmedStageKey(value){return value.stage;}
  update(value){assert.equal(value.stage,this.stageKey);this.value=value.value;}
  dispose(){this.disposed=true;}
 }
 const pipelineAdmission={prepare(wall,{signal}){return new Promise((resolve,reject)=>{requests.push({wall,signal,resolve,reject});signal.addEventListener('abort',()=>reject(new DOMException('cancelled','AbortError')),{once:true});});}};
 const view=createWebGpuAdmittedWall({prototypes:{},entity:{stage:'intact'},elapsed:0,pipelineAdmission,prepareInitial,createWall:(_,entity)=>new Wall(entity),onReady:()=>ready++,onError:error=>errors.push(error.message)});
 return {view,requests,walls,errors,get ready(){return ready;}};
}
test('the prepared initial wall is the same instance used by confirmed updates',async()=>{
 const f=fixture({prepareInitial:true});
 try{
  const part=f.view.initialParticipant;
  assert.equal(f.view.ready,false);
  assert.equal(part.object,f.walls[0]);
  assert.equal(part.object.visible,false);
  assert.deepEqual(f.requests,[]);
  part.activate();part.attach();const result=part.finalize();result.retire();result.notify();
  f.view.update({stage:'intact',value:2},1);await turn();
  assert.equal(f.view.ready,true);
  assert.equal(f.walls.length,1);
  assert.equal(part.object.value,2);
  assert.deepEqual(f.requests,[]);
 }finally{f.view.dispose();}
});
test('keeps the current wall while the next confirmed phase is prepared',async()=>{
 const f=fixture();await turn();assert.equal(f.view.ready,false);f.requests[0].resolve();await turn();assert.equal(f.view.ready,true);assert.equal(f.view.parts[0].stage,'intact');
 f.view.update({stage:'damaged',value:1},1);await turn();assert.equal(f.view.parts[0].stage,'intact');assert.equal(f.walls[0].disposed,false);
 f.requests[1].resolve();await turn();assert.equal(f.view.parts[0].stage,'damaged');assert.equal(f.walls[0].disposed,true);assert.equal(f.ready,2);f.view.dispose();
});
test('cancels obsolete phases and never publishes their late results',async()=>{
 const f=fixture();await turn();f.requests[0].resolve();await turn();f.view.update({stage:'damaged'},1);await turn();f.view.update({stage:'ruined'},2);await turn();
 assert.equal(f.requests[1].signal.aborted,true);assert.equal(f.walls[1].disposed,true);f.requests[1].resolve();f.requests[2].resolve();await turn();
 assert.equal(f.view.parts[0].stage,'ruined');assert.deepEqual(f.errors,[]);f.view.dispose();
});
for(const gate of [false,true])test(`a recovered ${gate?'gate':'wall'} ruin waits for its own admitted visible mesh`,async()=>{
 const f=fixture(),ruin={id:'structure-749',stage:'ruined',gate};
 try{
  await turn();f.requests[0].resolve();await turn();
  f.view.update(ruin,1);await turn();
  assert.equal(f.view.recoveredRuinReady(ruin),false);
  f.requests[1].resolve();await turn();
  assert.equal(f.view.recoveredRuinReady(ruin),true);
  assert.equal(f.view.recoveredRuinReady({...ruin,id:'structure-750'}),false);
  assert.equal(f.view.recoveredRuinReady({...ruin,gate:!gate}),false);
  f.walls[1].nativeGpuGate={lease:{}};
  assert.equal(f.view.recoveredRuinReady(ruin),false);
  f.walls[1].nativeGpuGate=null;
  f.view.parts[0].mesh.visible=false;
  assert.equal(f.view.recoveredRuinReady(ruin),false);
 }finally{f.view.dispose();}
});
test('a failed replacement preserves the previous visible wall',async()=>{
 const f=fixture();await turn();f.requests[0].resolve();await turn();f.view.update({stage:'damaged'},1);await turn();f.requests[1].reject(Error('pipeline failed'));await turn();
 assert.equal(f.view.parts[0].stage,'intact');assert.equal(f.walls[0].disposed,false);assert.deepEqual(f.errors,['pipeline failed']);f.view.dispose();
});
test('blessing state reaches both the visible wall and a pending replacement',async()=>{const requests=[],walls=[];class Wall extends Group{constructor(value){super();this.stageKey=value.stage;this.blessingUniform={value:{active:false}};this.parts=[];walls.push(this);}nextConfirmedStageKey(value){return value.stage;}update(value){this.blessingUniform.value.active=false;}dispose(){}}const pipelineAdmission={prepare(){return new Promise(resolve=>requests.push(resolve));}},view=createWebGpuAdmittedWall({prototypes:{},entity:{stage:'intact',blessed:false},elapsed:0,pipelineAdmission,createWall:(_,entity)=>new Wall(entity),setWallPresentation:(wall,entity)=>{wall.blessingUniform.value.active=entity.blessed;}});try{await turn();requests[0]();await turn();view.update({stage:'damaged',blessed:true},1);await turn();assert.equal(walls[0].blessingUniform.value.active,true);assert.equal(walls[1].blessingUniform.value.active,true);requests[1]();await turn();view.update({stage:'damaged',blessed:false},2);assert.equal(walls[1].blessingUniform.value.active,false);}finally{view.dispose();}});
