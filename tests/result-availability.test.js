import test from 'node:test';
import assert from 'node:assert/strict';
import {renderResultAvailability} from '../src/app/result-availability.js';

function fixture(){
 let opened=0;
 const state={result:'victory',tutorial:{reading:'basic.center'},pauses:[]};
 const surfaces={active:null,deferred:new Set(),shouldOpen:()=>true};
 const render=()=>renderResultAvailability({state,surfaces,openResult:()=>opened++});
 return {state,surfaces,render,get opened(){return opened;}};
}
test('result waits for tutorial reading and reopens a deferred dialog',()=>{
 const f=fixture();f.render();assert.equal(f.opened,0);
 f.state.tutorial.reading=null;f.render();assert.equal(f.opened,1);
 f.surfaces.shouldOpen=()=>false;f.surfaces.deferred.add('result');
 f.render()();assert.equal(f.opened,2);
 f.surfaces.active='modal';assert.equal(f.render(),null);
});
test('deferred hiring takes priority and exposes no result action',()=>{
 const f=fixture();f.state.tutorial.reading=null;f.state.pauses=['hiring'];
 f.surfaces.deferred.add('result');assert.equal(f.render(),null);assert.equal(f.opened,0);
});
