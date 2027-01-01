import assert from 'node:assert/strict';

// Both distributions pass the same asset and link checks in check_web_package.
export function checkDistribution(inventory,bytes,target='--itch'){
 if(target==='--desktop'){
  const paths=[...inventory];
  for(const name of ['worker-runtime-host','webgpu-world-worker','webgpu-draw-worker','worker-loading-diorama-render','sky-pixels-worker']){
   assert(paths.some(path=>path.startsWith('assets/'+name+'-')&&path.endsWith('.js')),
    'Desktop WebGPU package missing '+name);
  }
  return;
 }
 assert.equal(target,'--itch','Unknown distribution target');
 assert(inventory.size<=1000&&bytes<=500_000_000,
  `itch.io package has ${inventory.size} files and ${bytes} bytes; limits are 1000 files and 500000000 bytes`);
}
