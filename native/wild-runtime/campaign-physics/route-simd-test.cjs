'use strict';
const fs = require('node:fs');
const {check_routes} = new WebAssembly.Instance(
  new WebAssembly.Module(fs.readFileSync(process.argv[2]))).exports;
for (const seed of [1, 712, 9789323]) {
  const result = check_routes(seed);
  if (result !== 0) throw Error('Route SIMD mismatch, seed ' + seed + ', check ' + result);
}
console.log('Route SIMD passed 196608 cases');
