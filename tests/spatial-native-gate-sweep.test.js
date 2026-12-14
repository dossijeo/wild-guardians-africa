import test from 'node:test';
import assert from 'node:assert/strict';
import {createNativeRouteExecutionFixture as fixture} from './helpers/native-route-execution.js';
import {createSpatialGateIntents} from '../src/world/wild-engine/spatial-gate-intents.js';
import {gateLeafFootprint} from '../src/world/gate-passages.js';
import {footprintDistance} from '../src/world/footprints.js';

function setup(opening=1){const f=fixture(),gate={id:'structure-990001',gate:true,status:'intact',material:'zarzas',...f.point(0,0),gateOpen:opening},
 service=createSpatialGateIntents(f.session,f.state);assert(service.register(gate));return {...f,gate,service};}
const at=(f,t)=>{f.state.elapsed=t;assert.equal(f.w.nav_intent_set_time(t),1);};
const put=(f,id,p,r=.02,kind=1)=>f.w.spatial_body_upsert(id,p.x,p.z,r,kind,1);
function unreserved(f,a,b){
 f.session.actorSectorRevision({worker:true});const ptr=f.w.nav_intent_attack_route_input_ptr(1);
 new Float32Array(f.w.memory.buffer,ptr,2).set([b.x,b.z]);
 assert.equal(f.w.nav_intent_restore_home(900011,a.x,a.z,b.x,b.z,1),1);
 const handle=f.bridge.intentChanges().at(-1).routeHandle,result=f.bridge.prepareNativeRouteMotion(handle,{radius:.28,flight:true});
 assert.equal(result.status,'prepared');f.bridge.intentChanges();return result.routeHandle;
}

test('a visual leaf can rotate past a neighbour outside the passage',()=>{
 const f=setup();try{
  const p=f.point(.3,.9),r=.02;
  assert(footprintDistance(gateLeafFootprint(f.gate,.3),p.x,p.z)<r);
  assert(footprintDistance(gateLeafFootprint(f.gate,0),p.x,p.z)>r);
  assert.equal(put(f,77,p,r),1);
  assert.equal(f.service.prepareMotion().status,'prepared');
  assert.equal(f.service.read(f.gate.id).target,0);
  assert.equal(f.w.nav_gate_sweep_evaluations(),0);
 }finally{f.session.dispose();}
});
test('clear motor certification is checked once, then sampling performs no collision work',()=>{
 const f=setup();try{
  assert.equal(f.service.prepareMotion().status,'prepared');assert(f.service.bodySweepCertified(f.gate.id));
  const evaluations=f.w.nav_gate_sweep_evaluations(),pairs=f.w.nav_gate_sweep_pairs(),plans=f.w.nav_intent_route_queries();
  for(let i=0;i<1000;i++){at(f,10+i/2000);assert(f.service.read(f.gate.id));assert(f.service.polygon(f.gate.id));}
  assert.equal(f.w.nav_gate_sweep_evaluations(),evaluations);assert.equal(f.w.nav_gate_sweep_pairs(),pairs);
  assert.equal(f.w.nav_intent_route_queries(),plans);assert.equal(f.service.read(f.gate.id).authorizedPassage,false);
 }finally{f.session.dispose();}
});
test('a moving leaf does not reserve the swing area but a closed passage blocks entry',()=>{
 const f=setup();try{
  f.service.prepareMotion();
  assert.equal(put(f,77,f.point(.3,.9)),1);
  at(f,10.3);assert.equal(put(f,88,f.point(0,0)),0);
  at(f,10.6);assert.equal(f.service.read(f.gate.id).opening,0);
  assert.equal(put(f,88,f.point(0,0)),0);assert.equal(f.body(88),null);
 }finally{f.session.dispose();}
});
test('the exact quarter swing does not reject a body merely inside the full circular envelope',()=>{
 const f=setup();try{
  const p=f.point(.3,-.9);assert.equal(put(f,77,p),1);
  assert.equal(f.service.prepareMotion().status,'prepared');assert(f.service.bodySweepCertified(f.gate.id));
  at(f,10.6);assert.equal(f.service.read(f.gate.id).opening,0);
 }finally{f.session.dispose();}
});
test('only the occupied passage waits to close, and it closes when clear',()=>{
 const f=setup();try{
  const other={...f.gate,id:'structure-990002',...f.point(20,0)};assert(f.service.register(other));
  assert.equal(put(f,1,f.point(0,0),.28,0),1);
  assert(f.service.bindWorker('worker-900011',1));
  assert.equal(f.service.prepareMotion().status,'prepared');
  assert.equal(f.service.read(f.gate.id).target,1);
  assert.equal(f.service.read(other.id).target,0);
  at(f,10.6);assert.equal(f.service.read(f.gate.id).opening,1);
  assert.equal(put(f,1,f.point(0,1.3),.28,0),1);
  assert.equal(f.service.prepareMotion().status,'prepared');
  assert.equal(f.service.read(f.gate.id).target,0);
  at(f,11.2);assert.equal(f.service.read(f.gate.id).opening,0);
 }finally{f.session.dispose();}
});
test('the same candidate path conflicts with a closing leaf but not an open one or a later closing interval',()=>{
 const f=fixture();try{
  const handle=unreserved(f,f.point(.3,-.9),f.point(.3,2)),service=createSpatialGateIntents(f.session,f.state),
   gate={id:'structure-990001',gate:true,status:'intact',material:'zarzas',...f.point(0,0),gateOpen:1};
  assert(service.register(gate));
  assert.equal(f.bridge.nativeGateRouteSweep(gate.id,handle,0).status,'blocked');
  assert.equal(f.bridge.nativeGateRouteSweep(gate.id,handle,1).status,'clear');
  at(f,12);assert.equal(f.bridge.nativeGateRouteSweep(gate.id,handle,0).status,'clear');
  assert.equal(f.bridge.reserveNativeRoute(handle,1).authorizedAutonomy,false,'read-only sweep is not admission');
 }finally{f.session.dispose();}
});
test('opening animation alone cannot permit early entry',()=>{
 const f=setup(0);try{
  const a=f.point(.05,-2),b=f.point(.05,2);
  f.session.actorSectorRevision({worker:true});
  const ptr=f.w.nav_intent_attack_route_input_ptr(1);
  new Float32Array(f.w.memory.buffer,ptr,2).set([b.x,b.z]);
  assert.equal(f.w.nav_intent_restore_home(900011,a.x,a.z,b.x,b.z,1),1);
  assert.equal(put(f,1,a,.28,0),1);
  assert(f.service.bindWorker('worker-900011',1));
  assert.equal(f.service.prepareMotion().status,'prepared');
  assert.equal(f.service.read(f.gate.id).target,1);
  at(f,10.59);assert.equal(put(f,1,f.point(0,0),.28,0),0);
  at(f,10.6);assert.equal(put(f,1,f.point(0,0),.28,0),1);
 }finally{f.session.dispose();}
});
test('gate sweep queries enforce the authority epoch even when native tuple counters repeat',()=>{
 const a=fixture(),b=fixture();try{
  const handle=unreserved(a,a.point(.3,-.9),a.point(.3,2));
  assert.equal(b.bridge.nativeGateRouteSweep('structure-990001',handle,0).status,'stale');
  assert.equal(b.w.nav_gate_sweep_pairs(),0);
 }finally{a.session.dispose();b.session.dispose();}
});
test('a paused motor keeps its opening and closed passage until resume',()=>{
 const f=setup(.3);try{
  assert.equal(put(f,77,f.point(.3,.9)),1);
  assert.equal(f.service.prepareMotion({enabled:false}).status,'prepared');
  at(f,11);assert.equal(f.service.read(f.gate.id).opening,.3);
  assert.equal(put(f,88,f.point(0,0)),0);
 }finally{f.session.dispose();}
});
test('an undefined saved pose must be resolved before certifying physical motor continuity',()=>{
 const f=fixture();try{
  const service=createSpatialGateIntents(f.session,f.state),gate={id:'structure-990001',gate:true,status:'intact',material:'zarzas',...f.point(0,0)};
  assert(service.register(gate));const before=service.read(gate.id);
  assert.equal(service.prepareMotion().status,'incomplete-facts');assert.deepEqual(service.read(gate.id),before);
  assert.equal(service.bodySweepCertified(gate.id),false);
  assert.equal(service.reconcile().status,'updated');assert.equal(service.prepareMotion().status,'prepared');
 }finally{f.session.dispose();}
});

test('overlapping passage users keep the leaf open until the last body clears',()=>{
 const f=setup(),{service,gate,w}=f;
 function move(body,z,time,occupied){
  at(f,time);
  assert.equal(put(f,body,f.point(0,z),.28,0),1);
  if(Math.abs(z)<1)assert(service.bindWorker('worker-'+(900010+body),body));
  assert.equal(service.prepareMotion().status,'prepared');
  const pose=service.read(gate.id);
  assert.equal(pose.opening,1);
  assert.equal(pose.occupied,occupied);
  assert.equal(pose.target,Number(occupied));
 }
 try{
  move(1,-.4,10,true);
  move(2,.4,10.3,true);
  move(1,-3,10.6,true);
  move(2,3,10.9,false);
  for(let i=1;i<=30;i++){
   at(f,10.9+i*.02);
   service.read(gate.id);
   service.polygon(gate.id);
  }
  assert.equal(service.read(gate.id).opening,0);
  assert.equal(w.nav_gate_sweep_evaluations(),0);
  assert.equal(w.nav_gate_sweep_pairs(),0);
 }finally{f.session.dispose();}
});
