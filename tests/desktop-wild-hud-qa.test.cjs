const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync(require('node:path').join(__dirname, '../src-tauri/menu-qa.js'), 'utf8');

function harness({hidden = false, commit = true, fast = false} = {}) {
  let ticks=0;
  const data = {screen:'game', focus:'menu', controls:JSON.stringify([['menu',1,1]]), saved:'7'};
  const canvas = {dataset:data};
  const commands = [];
  const context = {
    document:{hidden, querySelector:s=>s==='#wild-hud'?canvas:null},
    performance:fast?{now:()=>ticks+=10000}:performance, setTimeout:fast?(fn=>queueMicrotask(fn)):setTimeout, KeyboardEvent:class {constructor(type,options){this.type=type;Object.assign(this,options);}},
    window:{dispatchEvent(event){
      commands.push(event.key);
      queueMicrotask(()=>{
        const ids=['resume','save','exit'];
        if(event.key==='p' && data.screen==='game'){data.screen='pause';data.focus='resume';data.controls=JSON.stringify(ids.map(id=>[id,1,1]));}
        else if(data.screen==='pause' && event.key==='Home') data.focus=ids[0];
        else if(data.screen==='pause' && event.key==='Tab') data.focus=ids[(ids.indexOf(data.focus)+1)%ids.length];
        else if(data.screen==='pause' && event.key==='Enter'){
          if(data.focus==='save' && commit)data.saved=String(Number(data.saved)+1);
          if(data.focus==='resume'){data.screen='game';data.focus='menu';data.controls=JSON.stringify([['menu',1,1]]);}
        }
      });
    }}
  };
  vm.runInNewContext(source,context);
  return {hud:context.window.desktopHudQa(),data,commands};
}
for(const hidden of [false,true]) test('keyboard pause/save/resume, hidden='+hidden,async()=>{
  const {hud,data,commands}=harness({hidden});
  await hud.pause();const before=hud.saved();await hud.activate('pause','save');
  assert.equal(await hud.waitSavedAfter(before),8);await hud.resume();
  assert.equal(data.screen,'game');assert.deepEqual(commands,['p','Home','Tab','Enter','Home','Enter']);
});
test('missing saved counter fails instead of accepting an old notification',()=>{
  const {hud,data}=harness();delete data.saved;assert.throws(()=>hud.saved(),/counter missing/);
});
test('disabled or absent target is not activated',async()=>{
  const {hud,commands}=harness();await hud.pause();await assert.rejects(hud.activate('pause','missing'),/unavailable/);assert.deepEqual(commands,['p']);
});

test('a stale saved counter cannot satisfy a new manual save',async()=>{
 const {hud}=harness({commit:false,fast:true});await hud.pause();const before=hud.saved();
 await hud.activate('pause','save');await assert.rejects(hud.waitSavedAfter(before),/new save confirmation/);
});
