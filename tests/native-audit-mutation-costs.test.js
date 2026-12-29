import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';
import {rewriteMutationCosts} from '../tools/guardian/native-audit-mutation-costs.mjs';
import {rewritePreparationCosts} from '../tools/guardian/native-audit-preparation-costs.mjs';
const paths={host:'rendering/remote-webgpu-host.js',publication:'simulation/native-intent-control-publication.js',admission:'world/native-resource-admission.js',bridge:'world/wild-engine/spatial-intent-bridge.js'};
for(const [owner,path]of Object.entries(paths))test('mutation observation requires every original '+owner+' seam',()=>{
 const source=readFileSync(new URL('../src/'+path,import.meta.url),'utf8'),observed=rewriteMutationCosts(source,owner);
 assert.match(observed,/performance\.mark\('native-mutation:/);assert.notEqual(source,observed);
 assert.equal((observed.match(/\bawait\b/g)??[]).length,(source.match(/\bawait\b/g)??[]).length,'observation must not add an asynchronous boundary');
 assert.equal((observed.match(/\.onSubmittedWorkDone\(/g)??[]).length,(source.match(/\.onSubmittedWorkDone\(/g)??[]).length,'do not create a second fence');
 assert.throws(()=>rewriteMutationCosts(source+source,owner),/seam changed/);
 const seam=owner==='host'?'metrics.nativeMutationQuiescedAt=absoluteNow();':owner==='publication'?"type:'IntentMutationQuiesce'":owner==='bridge'?'wasm.nav_farm_arrival_route_proposal_commit_bound(...boundary,preparedTicket)':'commitAttempted=true;';
 assert.throws(()=>rewriteMutationCosts(source.replace(seam,'changed();'),owner),/seam changed/);
});
test('mutation and preparation annotations compose in the same Host response',()=>{
 const source=readFileSync(new URL('../src/'+paths.host,import.meta.url),'utf8'),observed=rewriteMutationCosts(rewritePreparationCosts(source),'host');
 assert.match(observed,/qaStage\('initialize-uploads'\)/);assert.match(observed,/qaMutation\('hold-start'/);
 assert.match(observed,/metrics\.qaPresentationOpportunities\.push/,'retain early opportunities beyond the existing ring');
 assert.throws(()=>rewriteMutationCosts(source,'other'),/Unknown/);
});
test('detached commits and restored flight keep their original guards under observation',()=>{
 const observe=owner=>rewriteMutationCosts(readFileSync(new URL('../src/'+paths[owner],import.meta.url),'utf8'),owner);
 const admission=observe('admission');
 assert.match(admission,/if\(source\)qaMutation\('before-quiesce',[^;]+;\s*if\(source\)receipt=await source\.quiesceGpuForMutation\(/);
 assert.match(admission,/if\(receipt\)qaMutation\('quiesced',receipt\);\s*let consumed=false/);
 assert.match(admission,/if\(receipt\)qaMutation\('before-release',receipt\);source\?\.releaseGpuAfterMutation\(/);
 const bridge=observe('bridge');
 assert.match(bridge,/if\(!cold\?\.flight\)\{qaMutation\('farm-projection'\);projectNativeFarmArrivalRouteExecution\([^;]+;\}qaMutation\('farm-binding'\);/);
 assert.match(bridge,/captureNativeRoutePresentation=\(handle,homeBinding=null\)=>\{qaMutation\('route-presentation-start'\)/);
});
