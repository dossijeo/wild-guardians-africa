// Exercise the exact executable, IPC and rig data distributed with the SDL game.
const {spawnSync} = require('node:child_process');
const {readFileSync} = require('node:fs');
const {gunzipSync} = require('node:zlib');
const assert = require('node:assert/strict');
const path = require('node:path');
const [engine, fixture] = process.argv.slice(2);
const snapshot = gunzipSync(readFileSync(fixture)).toString();
const {structures:[center],raid:{animals:[beast]}} = JSON.parse(snapshot);
const shield = {action:'shield',x:center.x,z:center.z+1};
const attack = {action:'attack',targetId:beast.id};
const advance = n => Array.from({length:n},()=>({action:'advance',seconds:.15}));
const commands = [
  {action:'start',snapshot}, shield, attack, ...advance(2), attack,
  ...advance(5), {action:'save'}, ...advance(140)
];
const child = spawnSync(process.execPath,[path.join(engine,'campaign.cjs')],{
  input:commands.map(cmd=>JSON.stringify(cmd)+'\n').join(''),
  windowsHide:true,encoding:'utf8',timeout:60000,maxBuffer:16*1024*1024
});
assert.ifError(child.error);
assert.equal(child.status,0,child.stderr);
const views = child.stdout.trim().split('\n').map(line=>JSON.parse(line));
for(const [i,v] of views.entries()) assert.ok(!v.error,commands[i].action+' '+v.error);
assert.equal(views.length,commands.length);
assert.equal(views[1].defense.effects[0][0],'shield');
assert.equal(views[1].gesture.kind,'shield');
assert.equal(views[1].defense.cooldown,90);
assert.equal(views[2].note,'target-unavailable');
assert.ok(!views[2].defense.enabled[3]);
assert.deepEqual(views[2].cues??[],[]);
assert.ok(views[4].defense.enabled[3]);
assert.equal(views[5].note,'');
assert.equal(views[5].gesture.kind,'attack');
assert.ok(Number.isFinite(views[5].gesture.origin.y));
assert.equal(views[11].note,'save-unavailable');
assert.ok(!views[11].save);
const poses=views.flatMap(v=>v.palettes);
assert.ok(poses.length>1);
for(const [id,x,y,z,bones] of poses){
  assert.equal(id,beast.id);
  assert.ok([x,y,z].every(Number.isFinite));
  assert.ok(bones.length>0&&bones.length%16===0&&bones.every(Number.isFinite));
}
assert.notDeepEqual(poses[0][4],poses.at(-1)[4]);
assert.equal(views.flatMap(v=>v.cues??[]).filter(s=>s==='beast_take_damage').length,1);
const last=views.at(-1);
assert.deepEqual(last.palettes,[]);
assert.equal(last.gesture,null);
assert.deepEqual(last.defense.effects,[]);
assert.ok(last.defense.cooldown>0&&!last.defense.enabled[0]);
assert.equal(last.placed.structures[0].hp,center.hp);
assert.ok(last.actors.some(([id,,clip])=>id===beast.id&&['run','walk'].includes(clip)));
console.log(beast.species,poses.length,'physics frames, resumed approach after shield expiry');
