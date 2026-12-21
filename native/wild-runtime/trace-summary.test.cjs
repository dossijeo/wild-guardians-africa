'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process');
const {summarize,HEADER}=require('./trace-summary.cjs');
const row=(end,frame,scene=0,w=1280,h=720,pending=0,input=1)=>[end,frame,input,2,3,4,5,6,scene,w,h,pending].join(',');
test('percentiles, thresholds, boundaries and stage maxima',()=>{
 const csv=[HEADER,row(1,0),row(2,16670000),row(3,16670001,0,1280,720,1,7000000),row(4,33330000),row(5,50000001),row(6,999000000,2),row(7,30000000,2),row(8,0,2),row(9,40000000,2),row(10,60000000,0),row(11,17000000,0)].join('\n');
 const r=summarize(csv),menu=r.groups.find(g=>g.scene==='menu'),world=r.groups.find(g=>g.scene==='world');
 assert.equal(r.valid,7);assert.equal(r.discontinuities,2);assert.equal(r.transitions.count,2);assert.equal(r.transitions.max_ms,999);
 assert.deepEqual([menu.count,menu.p50_ms,menu.p95_ms,menu.p99_ms,menu.max_ms],[5,17,50.000001,50.000001,50.000001]);
 assert.deepEqual([menu.over_16_67,menu.over_33_33,menu.over_50,menu.longest_run,menu.pending_frames],[4,1,1,3,1]);
 assert.equal(menu.max_stage_ms.input,7);assert.deepEqual([world.count,world.longest_run,world.over_33_33],[2,1,1]);
});
test('resolution changes and invalid rows break streaks',()=>{
 const r=summarize([HEADER,row(1,20000000),row(2,20000000),row(3,90000000,0,800,600),row(4,20000000,0,800,600),'partial',row(6,20000000,0,800,600)].join('\n'));
 assert.deepEqual(r.invalid_rows,[6]);assert.equal(r.transitions.count,1);assert.equal(r.transitions.max_ms,90);
 assert.equal(r.groups.find(g=>g.resolution==='800x600').longest_run,1);
});
test('CLI emits JSON and marks bad rows with exit 2',()=>{
 const dir=process.env.WG_BETA_TMP||require('node:os').tmpdir(),file=path.join(dir,`trace-summary-${process.pid}.csv`);
 fs.writeFileSync(file,[HEADER,row(1,0),row(2,20000000),'bad'].join('\n'));
 try{const r=cp.spawnSync(process.execPath,[path.join(__dirname,'trace-summary.cjs'),file],{encoding:'utf8'});assert.equal(r.status,2);assert.deepEqual(JSON.parse(r.stdout).invalid_rows,[4]);}
 finally{fs.unlinkSync(file);}
 assert.throws(()=>summarize('wrong\n'),/Cabecera/);
});
