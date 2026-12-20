import test from 'node:test';
import assert from 'node:assert/strict';
import {mountHud} from '../src/ui/wild-ui/hud.js';
import {layoutHud} from '../src/ui/native-hud.js';
import {sheet} from '../src/ui/wild-ui/sheets.js';
import {hiringSheet} from '../src/ui/wild-ui/hiring.js';

test('Wild panels keep every action inside the frame and separate at compact sizes',()=>{
 for(const [w,h] of [[360,640],[393,851],[568,320],[740,360],[1280,800]]){
  for(const [count,buttons] of [[8,0],[5,1],[4,0],[2,0],[0,7]]){
   const items=[];
   const options=n=>Array.from({length:n},(_,i)=>({id:'choice-'+i,label:'Mijo',action(){}}));
   sheet(()=>({title:'Cultivar',close(){},body:'Selecciona una opción. '.repeat(5),cards:options(count),buttons:options(buttons)}))({w,h,put:item=>items.push(item)});
   const frame=items.find(i=>i.id==='sheet'),actions=items.filter(i=>i.action);
   assert.equal(frame.image,'hud-frame');
   assert.equal(actions.length,count+buttons+1);
   for(const a of actions){
    assert(a.w>0&&a.h>0&&a.x>=frame.x&&a.y>=frame.y&&a.x+a.w<=frame.x+frame.w+.01&&a.y+a.h<=frame.y+frame.h+.01,a.id);
    for(const b of actions)if(a!==b){
     assert(a.x+a.w<=b.x+.01||b.x+b.w<=a.x+.01||a.y+a.h<=b.y+.01||b.y+b.h<=a.y+.01,a.id+' vs '+b.id);
    }
   }
  }
 }
});

function fixture(t){
 const calls=[],attributes=new Map();
 const stage=Object.assign(new EventTarget(),{id:'world',clientWidth:1280,clientHeight:800,classList:{toggle(){}},style:{},append(){},getAttribute(){}});
 const canvas={style:{},dataset:{},focus(){},setAttribute:(k,v)=>attributes.set(k,v),getAttribute:k=>attributes.get(k)};
 let frame,items,enabled=true,submitted=0;
 const flush=()=>{const fn=frame;frame=null;fn?.(performance.now());};
 const env={window:new EventTarget(),document:new EventTarget(),Image:class {},requestAnimationFrame:fn=>{frame=fn;return 1;},cancelAnimationFrame:()=>{frame=null;}};
 t.after(()=>hud.dispose());
 for(const [key,val] of Object.entries(env)){
  const old=Object.getOwnPropertyDescriptor(globalThis,key);
  globalThis[key]=val;
  t.after(()=>{if(old)Object.defineProperty(globalThis,key,old);else delete globalThis[key];});
 }
 const hud=mountHud({canvas,renderer:{setSize(){},getPixelRatio:()=>1},ui:{layout(list){items=list;},draw(){submitted++;}},dispose(){}},
  {stage,dims:layoutHud(stage),run:fn=>fn(),onAction:id=>calls.push(id),enabled:()=>enabled});
 const update=(progress=0)=>{hud.update({day:3,clock:'08:15',money:'140',energy:{label:'Despertar',progress,disabled:progress<100}});flush();};
 const key=(key,extra={})=>{
  const event=Object.assign(new Event('keydown',{cancelable:true}),{key,...extra});
  window.dispatchEvent(event);flush();return event.defaultPrevented;
 };
 const pointer=(type,id)=>{
  const [,clientX,clientY]=JSON.parse(canvas.dataset.controls).find(([key])=>key===id);
  stage.dispatchEvent(Object.assign(new Event(type,{cancelable:true}),{pointerId:1,button:0,clientX,clientY}));flush();
 };
 update();
 return {hud,stage,calls,canvas,update,key,pointer,flush,enable:v=>{enabled=v;},get submitted(){return submitted;},get items(){return items;}};
}
test('Wild HUD shortcuts dispatch the same actions as buttons and respect the confirmed charge',t=>{
 const {key,calls,update,items}=fixture(t);
 for(const k of ['1','2','3','4','H','P'])assert.equal(key(k),true);
 assert.deepEqual(calls,['home','build','grow','magic','home','menu']);
 for(const k of ['Escape','e','t','5'])assert.equal(key(k),false);
 update(100);assert.ok(key('5'));assert.equal(calls.at(-1),'energy');
 assert.equal(items.find(i=>i.id==='days-label').label,'Día 3');
 assert.equal(items.find(i=>i.id==='money-label').label,'140');
});
test('modified shortcuts, composition, disabled and inert HUD and blocking dialogs suppress tools',t=>{
 const {key,calls,enable,hud,stage,flush}=fixture(t);
 for(const flag of ['ctrlKey','metaKey','altKey','repeat','isComposing'])assert.equal(key('2',{[flag]:true}),false);
 enable(false);key('2');enable(true);stage.inert=true;key('2');stage.inert=false;
 hud.show('pause',sheet(()=>({title:'Pausa',buttons:[{id:'resume',label:'Volver',action:()=>hud.close()}]})),true);
 flush();key('2');assert.deepEqual(calls,[]);
 key('Enter');key('2');assert.deepEqual(calls,['build']);
});
test('pointer activation requires the same enabled control on release',t=>{
 const {pointer,calls}=fixture(t);
 pointer('pointerdown','grow');pointer('pointercancel','grow');
 pointer('pointerdown','build');pointer('pointerup','grow');assert.deepEqual(calls,[]);
 pointer('pointerdown','build');pointer('pointerup','build');assert.deepEqual(calls,['build']);
});
test('minimized desktop keeps keyboard focus and save confirmations current without drawing frames',async t=>{
 const f=fixture(t),{hud,canvas:{dataset},key}=f;
 const count=f.submitted;
 document.hidden=true;
 hud.show('pause',sheet(()=>({title:'Pausa',buttons:[{id:'resume',label:'Volver',action:()=>hud.close()},{id:'save',label:'Guardar',action:()=>hud.saved()}]})),true);
 await Promise.resolve();
 assert.equal(dataset.screen,'pause');assert.equal(dataset.focus,'resume');
 key('Tab');await Promise.resolve();assert.equal(dataset.focus,'save');
 assert.equal(dataset.saved,'0');key('Enter');assert.equal(dataset.saved,'1');
 key('Home');key('Enter');await Promise.resolve();assert.equal(dataset.screen,'game');
 assert.equal(f.submitted,count);
 document.hidden=false;document.dispatchEvent(new Event('visibilitychange'));f.flush();assert.equal(f.submitted,count+1);
});
test('hiring accepts numeric entry, edits and confirmation through the canvas',async t=>{
 const {hud,canvas,key,flush}=fixture(t);
 let result;
 hud.show('hiring',hiringSheet({day:1,available:500,selection:{},close(){},confirm:crew=>{result=crew;},refresh:hud.invalidate}),true,'crew-count-0');
 flush();key('1');key('2');assert.equal(JSON.parse(canvas.dataset.crew)[0],12);
 key('Backspace');assert.equal(JSON.parse(canvas.dataset.crew)[0],1);
 key('End');assert.equal(canvas.dataset.focus,'hireConfirm');
 key('Enter');await Promise.resolve();assert.equal(result.youngMale,1);
});
