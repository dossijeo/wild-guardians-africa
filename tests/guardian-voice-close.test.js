import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
// Production presentation methods; media, worker and layer edges are doubles.
// This policy does not need HTML, a GPU context or real audio playback.
const source=readFileSync(new URL('../src/ui/guardian.js',import.meta.url),'utf8').replace(/^import .*;\r?\n/gm,'').replace('export class NativeGuardian','class NativeGuardian');
function fixture(status='loading'){
 let closed=0,ended;const context=vm.createContext({document:{hidden:false},performance:{now:()=>100000},window:{},guardianCopy:text=>text,spiritVoice:()=>({})});
 vm.runInContext(source+';globalThis.Guardian=NativeGuardian;',context);
 const actor=Object.create(context.Guardian.prototype);
 Object.assign(actor,{stage:{},hud:null,key:null,disposed:false,age:100,duration:1,lastStamp:0,lifecycle:{phase:'reading',open(){},advance(){}},canvas:{style:{}},moveGuide(){},draw(){},voice:{status,duration:null,play(_record,callback){ended=callback},stop(){}},hide(){closed++;this.key=null}});
 return {actor,closed:()=>closed,ended:()=>ended()};
}
 test('closeAfter cannot retire loading or playing voice on a caption timer; real ended closes once',()=>{
 for(const status of ['loading','playing']){
  const f=fixture(status);f.actor.show({key:'reserve',text:'Reserva',closeAfter:true});f.actor.age=100;f.actor.update();assert.equal(f.closed(),0);
  f.ended();assert.equal(f.closed(),1);
 }
});
test('opening hiring can hide the guardian while the instructions finish or the player confirms',()=>{
 for(const confirm of [false,true]){
  const f=fixture('playing'),{actor}=f;
  delete actor.hide;
  let stops=0,ended=0,dismissed=0,closes=0;
  actor.voice.active=true;
  actor.voice.stop=()=>{stops++;actor.voice.active=false};
  actor.lifecycle.close=()=>{closes++;actor.lifecycle.phase='closed'};
  actor.show({key:'basic.hiring:reading:',text:'Contrata',onVoiceEnded:()=>ended++,dismiss:()=>dismissed++});
  for(let i=0;i<3;i++)actor.hide({immediate:true,preserveVoice:true});
  assert.equal(closes,1);
  assert.equal(stops,0);
  assert.equal(actor.voice.active,true);
  if(confirm)actor.hide({immediate:true,interrupt:true});
  f.ended();
  assert.equal(ended,confirm?0:1);
  assert.equal(dismissed,confirm?1:0);
  assert.equal(stops,confirm?1:0);
 }
});
test('a superseded ended callback cannot close the next presentation',()=>{
 const f=fixture('playing');f.actor.show({key:'old',text:'Uno',closeAfter:true});f.actor.key='new';f.ended();assert.equal(f.closed(),0);
});
test('closeAfter retains timed fallback when media is unavailable or no voice exists',()=>{
 for(const status of ['fallback',null]){
  const f=fixture(status);if(status===null)f.actor.voice=null;f.actor.closeAfter=true;f.actor.update();assert.equal(f.closed(),1);
 }
});
test('portrait narration leaves the action rail and awakening reachable',()=>{
 const {actor}=fixture();
 actor.show({key:'guide',text:'Cultivar',dismiss(){},advance(){},skip(){}});
 actor.hud={rect:id=>({left:id==='energy'?270:274})};
 const items=[];
 actor.layout({w:360,h:640,put:item=>items.push(item)});
 assert.equal(items.length,4);
 for(const item of items){
  assert(item.x>=0&&item.x+item.w<=262);
  assert(item.y>=0&&item.y+item.h<=640);
 }
});

test('layer controls stop voice before invoking advance, dismiss or skip',()=>{
 for(const [id,key] of [['guardian-next','advance'],['guardian-close','dismiss'],['guardian-skip','skip']]){
  const f=fixture('playing'),order=[],items=[];f.actor.voice.stop=()=>order.push('stop');
  f.actor.show({key:'controls',text:'Hola',[key]:()=>order.push(key)});
  f.actor.layout({w:800,h:600,put:item=>items.push(item)});
  const control=items.find(item=>item.id===id);assert(control);control.action();assert.deepEqual(order,['stop',key]);
 }
});
