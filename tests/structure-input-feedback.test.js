import test from 'node:test';
import assert from 'node:assert/strict';
import {PerspectiveCamera} from 'three';
import {createStructureInputFeedback} from '../src/app/structure-input-feedback.js';

function fixture(){
 let draw;
 const stage={wildHud:{layer(id,callback){draw=callback;return ()=>{draw=null;};},invalidate(){}}};
 const camera=new PerspectiveCamera(60,1,.1,100);
 camera.position.set(0,0,5);camera.lookAt(0,0,0);camera.updateProjectionMatrix();
 const canvas={getBoundingClientRect:()=>({left:10,top:20,width:200,height:100})};
 const feedback=createStructureInputFeedback({stage,camera,canvas});
 function markers(){
  const result=[];
  draw?.({put:item=>result.push([item.x+item.w/2,item.y+item.h/2])});
  return result;
 }
 return {markers,feedback};
}

test('input feedback appears before picking, follows the world and removes by command id',()=>{
 const {feedback,markers}=fixture();
 const input=feedback.start({clientX:60,clientY:50});
 assert.deepEqual(markers(),[[60,50]]);
 assert.equal(input.bind('command',{x:0,y:0,z:0}),true);
 input.cancelUnlessBound();assert.equal(markers().length,1);
 feedback.update();assert.deepEqual(markers(),[[110,70]]);
 feedback.remove('command');assert.deepEqual(markers(),[]);
 feedback.dispose();
});
test('an unbound or cancelled selection cannot leave a marker behind',()=>{
 const {markers,feedback}=fixture();
 feedback.start({clientX:1,clientY:2}).cancelUnlessBound();
 assert.deepEqual(markers(),[]);
 feedback.start({clientX:1,clientY:2});feedback.dispose();
 assert.deepEqual(markers(),[]);
});
test('recovery clears only the old client generation and ignores stale acknowledgements',()=>{
 const {markers,feedback}=fixture(),oldClient={},newClient={};
 const pending=feedback.start({clientX:1,clientY:1},oldClient),old=feedback.start({clientX:2,clientY:2},oldClient),current=feedback.start({clientX:3,clientY:3},newClient);
 assert.equal(old.bind('old',{x:0,y:0,z:0},oldClient),true);
 assert.equal(current.bind('new',{x:0,y:0,z:0},newClient),true);
 feedback.clearScope(oldClient);assert.deepEqual(markers(),[[3,3]]);
 assert.equal(pending.bind('late',{x:0,y:0,z:0},newClient),false);
 feedback.remove('new',oldClient);assert.deepEqual(markers(),[[3,3]]);
 feedback.remove('new',newClient);assert.deepEqual(markers(),[]);feedback.dispose();
});
test('a rejected command removes its marker even when it belongs to a client generation',()=>{
 const {feedback,markers}=fixture(),client={};
 const marker=feedback.start({clientX:1,clientY:2},client);
 assert.equal(marker.bind('command',{x:0,y:0,z:0},client),true);
 feedback.remove('command');assert.deepEqual(markers(),[]);feedback.dispose();
});
test('rebinding a live marker invalidates older acknowledgements without affecting other markers',()=>{
 const {feedback,markers}=fixture(),client={},otherClient={};
 const first=feedback.start({clientX:1,clientY:2},client),other=feedback.start({clientX:3,clientY:4},client);
 assert.equal(first.bind('old',{x:0,y:0,z:0},client),true);
 assert.equal(other.bind('reserved',{x:0,y:0,z:0},client),true);
 assert.equal(first.bind('reserved',{x:1,y:0,z:0},client),false);
 assert.equal(first.bind('new',{x:1,y:0,z:0},otherClient),false);
 assert.equal(first.bind('new',{x:1,y:0,z:0},client),true);
 feedback.remove('old',client);assert.equal(markers().length,2);
 feedback.remove('new',client);assert.deepEqual(markers(),[[3,4]]);
 assert.equal(first.bind('late',{x:0,y:0,z:0},client),false);
 feedback.dispose();
});
