import test from 'node:test';
import assert from 'node:assert/strict';
import {runNativeGateRouteAcceptance} from './helpers/native-gate-route-acceptance.js';

test('e-R2 admits two closed gates, suspends, rejects a blocked resume and arrives after readmission',()=>{
 const {admission,ordinaryExecution,changes}=runNativeGateRouteAcceptance();
 assert.equal(admission.holds.length,2);
 assert(admission.promises.every(group=>group.length===1));
 assert.equal(ordinaryExecution.before.nav_gate_sweep_evaluations,0);
 assert.deepEqual(ordinaryExecution.after,ordinaryExecution.before);
 assert(changes.some(e=>e.type==='RouteCompleted'));
});
