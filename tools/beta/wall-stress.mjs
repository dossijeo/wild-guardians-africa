// Usage: node tools/beta/wall-stress.mjs <unpacked WebGPU site>
// Ground truth is a set of paired strokes sampled on the original six sites.
// Each clear edge was sampled with a 0.24 m half-width before subdivision.
// Moving the middle segment into the obstacle must invalidate the entire order.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';

const site = resolve(process.argv[2]);
const read = file => fs.readFileSync(resolve(site,file));
globalThis.self = {location:{href:import.meta.url}};
const {default:create} = await import(pathToFileURL(resolve(site,'engine/wild-native-worker.js')));
const m = await create({wasmBinary:read('engine/wild-native-worker.wasm')});
function input(command) {
  const b = Buffer.from(JSON.stringify(command));
  const offset = m._campaign_input(b.length);
  m.HEAPU8.set(b,offset);
}
function send(command) {
  input(command);
  const out = m._campaign_submit(0);
  if (!out) throw Error(m.UTF8ToString(m._campaign_error()));
  const start = m.HEAPU32[out/4];
  return JSON.parse(Buffer.from(m.HEAPU8.buffer,start+12,m.HEAPU32[start/4+1]).toString());
}

const failures = [];
const cases = process.argv.includes("--facade-only") ? {} : JSON.parse(fs.readFileSync(new URL('./wall-sites.json',import.meta.url)));
const times = [], first = [], closed = [];
let gesture=0,accepted=0,blocked=0,unconfirmed=0;
function preview(path) {
  input({gesture,material:0,path});
  return m._campaign_wall_preview();
}
// The middle edge follows the tangent to the obstacle. Preserve the bends,
// including the short return on each side and the unequal sides of the loop.
function stroke([kind,loop,x,z,turn,shift],bad) {
  const u=Math.cos(turn*Math.PI/4),v=Math.sin(turn*Math.PI/4);
  const points=[[-4.2,2.4],[-2.8,.85],[-1.3,0],[1.3,0],[2.4,.65],[4.1,1.3]];
  if (loop) points.push([4.8,4.2],[3.6,6.6],[-.5,7.4],[-3.8,6.4],points[0]);
  else points.push([4.5,3.8]);
  return points.map(([t,h])=>{
    const d=h-(bad?shift:0);
    return [Math.fround(x+u*d-v*t), Math.fround(z+v*d+u*t)];
  });
}
for (const [siteId,fixtures] of Object.entries(cases)) {
  const reference = read('site-1-'+siteId+'-0.json').toString();
  send({action:'start',snapshot:reference,reference});
  const center=send({action:'recommended'}).placed.structures[0];
  send({action:'plant',crop:0,x:center.x,z:center.z+5});
  send({action:'hire',crew:[0,0,1,1]});
  const base=send({action:'save'});
  const restart=snapshot=>{
    m._campaign_close();
    return send({action:'start',snapshot,reference});
  };
  restart(base.save);
  for (const [id,fixture] of fixtures.entries()) {
    for (const reverse of [false,true]) for (const bad of [true,false]) {
      const path=stroke(fixture,bad);
      if (reverse) path.reverse();
      const label=[siteId,id,fixture[0],reverse,bad].join('/');
      ++gesture;
      let code;
      for(let k=2;k<=path.length;k++) {
        const begin=performance.now();
        code=preview(path.slice(0,k));
        (k===2?first:times).push(performance.now()-begin);
      }
      ++gesture;
      assert.equal(preview(path),code,label+' cached preview');

      const [startX,startZ]=path.shift(),[x,z]=path.pop();
      const begin=performance.now();
      const result=send({action:'wall',material:0,startX,startZ,x,z,bends:path});
      const loop=fixture[1];
      if (!bad && loop) closed.push(performance.now()-begin);
      // On the far rim of the canyon the terrain can support masonry,
      // but even the original empty site has no confirmed route from
      // the village. Keep those unknowns separate from physical hits.
      if (!bad && fixture[6]==='route-unconfirmed' && result.wallIssue) {
        assert.equal(code,0,label+' footprint');
        assert.equal(result.wallIssue[0],8,label+' no certified passage');
        assert.equal(result.money,base.money,label+' balance');
        assert.deepEqual(result.placed.structures,base.placed.structures,label+' partial wall');
        ++unconfirmed;
        continue;
      }
      if ((code>0)!==bad || Boolean(result.wallIssue)!==bad) {
        const problem={label,code,issue:result.wallIssue};
        console.error(problem);
        failures.push(problem);
        restart(base.save);
        continue;
      }
      if (bad) {
        assert.ok([6,7].includes(result.wallIssue?.[0]),label+' obstacle');
        assert.equal(result.money,base.money,label+' balance');
        assert.deepEqual(result.placed.structures,base.placed.structures,label+' partial wall');
        ++blocked;
      } else {
        assert.equal(code,0,label+' preview');
        assert.equal(result.wallIssue,undefined,label+' order');
        assert.equal(result.placed.structures.filter(s=>s.gate).length,loop,label+' doors');
        assert.equal(base.money-result.money,10*(result.placed.structures.length-1),label+' price');
        const reopened=restart(send({action:'save'}).save);
        assert.equal(reopened.money,result.money,label+' double payment');
        assert.deepEqual(reopened.placed.structures,result.placed.structures,label+' restored');
        restart(base.save);
        ++accepted;
      }
    }
  }
  console.log(JSON.parse(reference).biome,fixtures.length*4);
  m._campaign_close();
}
function timing(a) {
  if (!a.length) return {count:0};
  a.sort((x,y)=>x-y);
  return {count:a.length,median:a[a.length>>1],p95:a[Math.floor(.95*a.length)],max:a.at(-1)};
}
console.log(JSON.stringify({accepted,blocked,unconfirmed,first:timing(first),moves:timing(times),closed:timing(closed)}));
assert.deepEqual(failures,[]);

// Separate from the paired obstacle timings. Recreate the bends of the
// photographed Swahili enclosure with two embed depths and four approaches.
function facade() {
  const snapshot = read('site-1-0-2.json').toString();
  send({action:'start',snapshot,reference:snapshot});
  const center=send({action:'recommended'}).placed.structures[0];
  const plant=(dx,dz)=>send({action:'plant',crop:0,x:center.x+dx,z:center.z+dz});
  plant(0,5);
  send({action:'hire',crew:[0,0,1,1]});
  for (const [dx,dz] of [[-2,4.6],[2,4.6],[-1,5],[1,5],[-3,5],[-2,5.6],[2,5.6],[3,5],
                         [-3,6],[-1,6],[1,6],[3,6],[-2,7],[0,7],[2,7]]) plant(dx,dz);
  const base=send({action:'save'});
  const reopen=save=>{
    m._campaign_close();
    return send({action:'start',snapshot:save,reference:snapshot});
  };
  let gates=0, warnings=0;
  // Minimum offset in this series that clears the delivery disk for
  // a shallow and a deep seat respectively, at each angle of approach.
  for (const [dz,shallow,deep] of [[0,1.25,2],[-.6,.5,.5],[-1.3,.5,.5],[-2,1.25,1.25]]) {
    for (const offset of [0,.5,1.25,2]) for (const [d,min] of [[4.1,shallow],[2.9,deep]]) {
      const label=[dz,offset,d].join('/');
      const path=[[-d,-.4],[-5.65,.35],[-6.3,1.15],[-7,4.6],[-6.45,7],[-4.5,8.5],[.4,9.3],
        [5.4,8],[6.3,7.3],[6.25,2],[5.65,1.3],[5.1+offset,.85+dz*.4],[5.65+offset,-.4+dz],[d,-.6+dz]]
        .map(([x,z])=>[Math.fround(x+center.x),Math.fround(z+center.z)]);
      ++gesture;
      for(let k=2;k<path.length;k++) preview(path.slice(0,k));
      assert.equal(preview(path),offset<min ? -4 : 0,label+' delivery preview');
      const [startX,startZ]=path.shift(),[x,z]=path.pop();
      const result=send({action:'wall',material:0,startX,startZ,x,z,bends:path});
      assert.equal(result.placed.plants.length,10,label+' crops');
      if(offset<min) {
        assert.equal(result.wallIssue?.[0],11,label+' delivery');
        assert.equal(result.money,base.money,label+' debit');
        assert.deepEqual(result.placed.structures,base.placed.structures,label+' partial wall');
        ++warnings;
      } else {
        assert.equal(result.wallIssue,undefined,label+' order');
        assert.equal(result.placed.structures.filter(s=>s.gate).length,1,label+' door');
        assert.equal(base.money-result.money,10*(result.placed.structures.length-1),label+' price');
        const restored=reopen(send({action:'save'}).save);
        assert.equal(restored.money,result.money,label+' double payment');
        assert.deepEqual(restored.placed.structures,result.placed.structures,label+' restored');
        ++gates;
      }
      reopen(base.save);
    }
  }
  m._campaign_close();
  console.log('Facade', {gates,warnings});
}
facade();
