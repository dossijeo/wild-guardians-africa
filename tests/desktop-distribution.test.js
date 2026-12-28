import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {checkDistribution} from '../tools/check-distribution.mjs';

const workers=['worker-runtime-host','webgpu-world-worker','webgpu-draw-worker','worker-loading-diorama-render','sky-pixels-worker']
 .map(name=>'assets/'+name+'-v1.js');
const files=count=>new Set([...workers,...Array.from({length:count-workers.length},(_,i)=>'data/'+i)]);

test('Windows uses the WebGPU release build and checks the Tauri frontend directory',()=>{
 const {build}=JSON.parse(readFileSync(new URL('../src-tauri/tauri.conf.json',import.meta.url)));
 assert.equal(build.frontendDist,'../dist');
 assert.equal(build.beforeBuildCommand,'npm run build:webgpu && node tools/check_web_package.mjs dist --desktop');
});
test('Windows software graphics policy is confined to the installed QA executable and cleaned up on failure',()=>{
 const workflow=readFileSync(new URL('../.github/workflows/windows.yml',import.meta.url),'utf8');
 const steps=workflow.split(/^      - name: /m);
 const setup=steps.find(s=>s.includes('id: software-gpu'));
 const cleanup=steps.find(s=>s.includes("always() && steps.software-gpu.outputs.created == 'true'"));
 for(const step of [setup,cleanup]){
  assert.match(step,/RUNNER_ENVIRONMENT -ne 'github-hosted'/);
  assert.match(step,/\$name = 'wild-guardians-africa\.exe'/);
 }
 const flags=setup.match(/\$flags = '([^']+)' -f \$gpuLog/)[1];
 assert.match(flags,/--use-webgpu-adapter=swiftshader\b/);
 assert.match(flags,/--use-angle=swiftshader\b/);
 assert.equal(cleanup.match(/\$expected = '([^']+)' -f \$gpuLog/)[1],flags);
 assert.match(setup,/New-ItemProperty -LiteralPath \$key -Name \$name .* -Value \$flags/);
 assert.match(cleanup,/Remove-ItemProperty -LiteralPath \$key -Name \$name/);
});
test('desktop requires the loading and sky workers as well as the runtime workers',()=>{
 const inventory=files(1219);
 checkDistribution(inventory,1_005_478_465,'--desktop');
 for(const path of workers){
  const partial=new Set(inventory);
  partial.delete(path);
  assert.throws(()=>checkDistribution(partial,1_005_478_465,'--desktop'),/missing/);
 }
});
test('default verification keeps both itch limits and rejects unknown targets',()=>{
 checkDistribution(files(1000),500_000_000);
 assert.throws(()=>checkDistribution(files(1001),1),/itch.io/);
 assert.throws(()=>checkDistribution(files(1000),500_000_001),/itch.io/);
 assert.throws(()=>checkDistribution(files(4),1,'--desk'),/Unknown/);
});
