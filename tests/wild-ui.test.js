import {CinematicPlayer} from '../src/ui/cinematic-player.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {controls,viewport,hit} from '../src/ui/wild-ui/controls.js';
import {disposeWildRenderer} from '../src/ui/wild-ui/renderer.js';
import {createMenu} from '../src/ui/wild-ui/menu.js';
import {loadingLayout} from '../src/ui/wild-ui/loading.js';
import {readFileSync} from 'node:fs';
import {PerspectiveCamera,Scene} from 'three';
import {createFireflies} from '../src/ui/wild-ui/fireflies.js';
import {createJourney} from '../src/ui/wild-ui/journey.js';
import {frame} from '../src/ui/wild-ui/totem.js';

test('Wild UI closes its own device after renderer cleanup and forwards unexpected losses',()=>{
 const events=[];
 const device={destroy(){events.push('destroy');}};
 const renderer={
  backend:{isWebGPUBackend:true,parameters:{},device,context:{unconfigure(){events.push('unconfigure');}}},
  dispose(){events.push('dispose');},
  onDeviceLost(info){assert.equal(this,renderer);events.push(info.reason);}
 };
 disposeWildRenderer(renderer);
 renderer.onDeviceLost({reason:'destroyed'});
 renderer.onDeviceLost({reason:'unknown'});
 assert.deepEqual(events,['dispose','unconfigure','destroy','unknown']);
});

test('A borrowed WebGPU device or a fallback renderer keeps its original loss handler',()=>{
 for(const borrowed of [true,false]){
  const device={destroy:()=>assert.fail('unexpected device destruction')};
  const backend={isWebGPUBackend:borrowed,parameters:borrowed?{device}:{},device};
  const onDeviceLost=()=>{};
  let disposed=false;
  const renderer={backend,onDeviceLost,dispose(){disposed=true;}};
  disposeWildRenderer(renderer);
  assert.ok(disposed);
  assert.equal(renderer.onDeviceLost,onDeviceLost);
 }
});

const selector=JSON.parse(readFileSync(new URL('../public/content/selector.json',import.meta.url)));
const tick=()=>new Promise(resolve=>setImmediate(resolve));

test('A mid-flight return retraces the current pose, even with late layout updates',()=>{
 const trip=createJourney();
 trip.go('continue',100,false);
 const first=trip.sample(650);
 assert.ok(first.moving&&first.progress>0&&first.progress<1);
 assert.equal(first.opacity,0);
 trip.go('continue',680,false);
 const midway=trip.sample(950);
 trip.go(null,950,false);
 const reversed=trip.sample(950);
 assert.equal(reversed.progress,midway.progress);
 assert.equal(reversed.door,'continue');
 assert.ok(Math.abs(trip.sample(1250).progress-first.progress)<1e-6);
 assert.equal(trip.sample(1900).progress,0);
 assert.equal(trip.sample(1900).opacity,1);
 assert.equal(trip.sample(1900).moving,false);
});

test('Skipping and reduced motion settle on the selected terrace with a fixed lens',()=>{
 const view=viewport(1280,800);
 const camera=new PerspectiveCamera(32,1,.1,120);
 for(const reduced of [true,false]){
  const trip=createJourney();
  frame(camera,view,trip.sample(0));
  const start=camera.position.clone();
  let lastHeight=Infinity;
  for(const section of ['continue','new','options','library','exit']){
   trip.go(section,0,reduced);
   if(!reduced)trip.finish();
   const end=trip.sample(1);
   assert.equal(end.opacity,1);
   assert.equal(end.moving,false);
   frame(camera,view,end);
   assert.ok(camera.position.z<start.z&&camera.position.y<lastHeight);
   lastHeight=camera.position.y;
   assert.equal(camera.fov,32);
   trip.go(null,2,reduced);
   if(!reduced)trip.finish();
   frame(camera,view,trip.sample(3));
   assert.ok(camera.position.distanceTo(start)<1e-6);
  }
 }
});

test('Sanctuary fireflies move and illuminate in model space, respect settings and release their batch',t=>{
 const original=globalThis.OffscreenCanvas;
 t.after(()=>{
  if(original)globalThis.OffscreenCanvas=original;
  else delete globalThis.OffscreenCanvas;
 });
 globalThis.OffscreenCanvas=class {
  getContext(){return {createRadialGradient(){return {addColorStop(){}};},fillRect(){}};}
 };
 const scene=new Scene(),camera=new PerspectiveCamera();
 const effect=createFireflies(scene);
 const swarm=scene.children.find(o=>o.isInstancedMesh);
 const lamps=scene.children.filter(o=>o.isPointLight);
 const settings={quality:'balanced',fireflies:true,firePower:1,reduced:false};
 const update=t=>effect.update(camera,t,settings);
 update(0);
 const initial=swarm.instanceMatrix.array.slice();
 assert.ok(lamps.length&&lamps.every(l=>l.intensity>0));
 assert.ok(swarm.material.depthTest&&!swarm.material.depthWrite);
 update(1);
 assert.notDeepEqual(swarm.instanceMatrix.array,initial);
 for(const [i,light] of lamps.entries()){
  const centre=swarm.instanceMatrix.array.slice(16*i+12,16*i+15);
  assert.deepEqual(centre,Float32Array.from(light.position.toArray()));
 }
 settings.reduced=true;update(5);
 assert.deepEqual(swarm.instanceMatrix.array,initial);
 settings.reduced=false;settings.quality='high';
 for(let i=0;i<60;i++){
  update(i);
  assert.ok(swarm.instanceMatrix.array.every(Number.isFinite));
 }
 const high=swarm.count;
 settings.quality='low';update(1);
 assert.ok(swarm.count>0&&swarm.count<high);
 settings.fireflies=false;update(2);
 assert.ok(!swarm.visible&&lamps.every(l=>l.intensity===0));
 effect.dispose();assert.equal(scene.children.length,0);
});
function fixture(size=[1280,800],override={}){
 const view=viewport(...size);
 const history=[],storage=new Map(),settings={sfx:.5,music:.7,quality:'alta',resolution:'profile'};
 const slots=Array.from({length:6},(_,i)=>({slotId:'qa-'+i,day:i+1,cultureName:'Mapungubwe',biomeName:'Sabana',money:'100'}));
 const actions={
  prepare:()=>history.push('prepare'),cancel:()=>history.push('cancel'),
  start:data=>history.push(data),list:async()=>slots,
  remove:id=>{history.push(id);slots.splice(slots.findIndex(s=>s.slotId===id),1);},
  open:key=>history.push(key),settings:values=>Object.assign(settings,values),
  ...override
 };
 let items,now=0;
 const input=controls({change(){},back:()=>menu.back()});
 function refresh(id,reset){items=menu.layout(view);input.set(items,id,reset);}
 const menu=createMenu({selector,refresh,actions,settings,storage:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v)},
  language:{translate:x=>x,getLanguage:()=>'es'},now:()=>now});
 refresh();
 const at=id=>items.find(i=>i.id===id);
 function click(id){
  const button=at(id);
  assert.ok(button,id+' on '+menu.screen);
  const {x,y,w,h}=button;
  assert.equal(hit(items,x+w/2,y+h/2),button);
  for(const type of ['down','up'])input.pointer(type,x+w/2,y+h/2);
 }
 function bounds(){
  for(const {x,y,w,h,id} of items){
   assert.ok(x>=-1e-6&&y>=-1e-6&&w>0&&h>0&&x+w<=view.width+.01&&y+h<=view.height+.01,menu.screen+' '+id+' '+size);
  }
  for(const a of items.filter(i=>i.action))for(const b of items.filter(i=>i.action&&i!==a)){
   assert.ok(a.x+a.w<=b.x+.01||b.x+b.w<=a.x+.01||a.y+a.h<=b.y+.01||b.y+b.h<=a.y+.01,a.id+' overlaps '+b.id);
  }
 }
 return {menu,input,history,settings,storage,at,click,bounds,advance:()=>now+=500};
}

test('Wild UI lays out real selector and menu targets on touch and desktop surfaces',async()=>{
 for(const size of [[393,851],[851,393],[1280,800],[1024,768],[640,320],[768,1024],[320,568],[800,800]]){
  const {menu,bounds,click,history,storage}=fixture(size);
  bounds();
  for(const id of ['continue','options','library','help','exit']){
   click(id);await tick();bounds();
   if(id==='options'){click('light');bounds();menu.back();}
   menu.back();assert.equal(menu.screen,'home');
  }
  click('new');bounds();assert.equal(menu.section,'new');
  const biome=selector.biomes.at(-1).id;click(biome);
  click('zoom');bounds();menu.back();click('confirm');bounds();
  assert.equal(menu.section,'new');
  const culture=selector.cultures.at(-1).id;click(culture);click('confirm');
  assert.deepEqual(history,['prepare','cancel','prepare',{biome,culture}]);
  assert.deepEqual(JSON.parse(storage.get('wildguardians.newGameMenu.v2')),{biomeId:biome,cultureId:culture});
  assert.equal(menu.screen,'busy');
 }
});

test('Keyboard, repeat and drag-off do not accidentally start a session',()=>{
 const {menu,input,history,at}=fixture();
 const start=at('new');
 input.pointer('down',start.x+1,start.y+1);input.pointer('up',0,0);
 assert.equal(menu.screen,'home');
 input.key('Enter');input.key('ArrowRight');input.key('Enter');input.key('Enter',false,true);
 assert.equal(menu.screen,'culture');
 input.key('Escape');input.key('Escape');assert.equal(input.state().focus,'new');
 assert.deepEqual(history,['prepare','cancel']);
 input.key('Enter');input.key('Enter');input.key('Enter');input.key('Enter');
 assert.equal(history.length,4);
 assert.equal(history.at(-1).biome,selector.biomes[1].id);
});

test('Deletion requires a separate confirmation and keeps the selected slot identity across pages',async()=>{
 const {input,history,advance,click,menu}=fixture();
 click('continue');await tick();click('page1');click('delete-qa-5');
 assert.equal(input.state().focus,'back');
 click('erase');assert.deepEqual(history,['prepare']);
 input.key('Escape');assert.equal(input.state().focus,'delete-qa-5');
 click('delete-qa-5');advance();click('erase');input.key('Enter');await tick();
 assert.equal(menu.screen,'continue');
 click('load-qa-4');assert.deepEqual(history,['prepare','qa-5',{slotId:'qa-4'}]);
});

test('Stale save responses cannot replace a different menu screen',async()=>{
 let resolve;
 const {menu,click}=fixture(undefined,{list:()=>new Promise(done=>{resolve=done;})});
 click('continue');menu.back();click('options');resolve([]);await tick();
 assert.equal(menu.screen,'options');
});

test('Game options and sanctuary preferences have independent quality controls',()=>{
 const {click,input,settings,menu}=fixture();
 click('options');click('quality');assert.equal(settings.quality,'muy_baja');
 input.key('ArrowUp');input.key('ArrowRight');
 assert.equal(settings.music,.75);
 click('light');click('quality');assert.equal(menu.style.quality,'high');assert.equal(settings.quality,'muy_baja');
});

test('The loading strip only takes the cancel region from the interactive world',()=>{
 for(const width of [360,568,1280]){
  const list=loadingLayout(width,{title:'Cargando',percent:43,cancel:'Cancelar'},()=>{});
  assert.equal(list.find(x=>x.kind==='progress').value,.43);
  const button=list.find(x=>x.id==='cancel');
  assert.equal(hit(list,button.x+1,button.y+1),button);assert.equal(hit(list,width/2,50),undefined);
 }
});

test('The sanctuary loads the original model and logo and keeps all five doors usable',()=>{
 const manifest=JSON.parse(readFileSync(new URL('../public/content/menu.json',import.meta.url)));
 assert.equal(manifest.logo,"/assets/f0b526251bd6723aea6e47de398f5297b2ad8cb69241196d82b37fa6110dd178.webp");
 assert.equal(manifest.totem,"/assets/6fb0b48a96d820d1738c6e36ed2d1cacaf54844df37298450b79d68b4703d80c.glb");
 for(const path of [manifest.logo,manifest.totem]){
  assert.ok(path.startsWith('/assets/')&&readFileSync(new URL('../public'+path,import.meta.url)).length>0);
 }
 for(const size of [[393,851],[851,393],[1280,800]]){
  const {at,input}=fixture(size);
  const doors=['continue','new','options','library','exit'].map(at);
  assert.equal(input.state().focus,'new');
  for(const [i,door] of doors.entries()){
   assert.equal(door.kind,'door');
   if(i)assert.ok(door.y>doors[i-1].y);
  }
  input.key('ArrowUp');
  assert.equal(input.state().focus,'continue');
  assert.equal(input.key('Tab',true),false);
  input.key('End');assert.equal(input.key('Tab'),false);
  const logo=at(undefined);
  for(const button of [at('help'),at('audio')]){
   assert.ok(button.x+button.w<=logo.x||button.x>=logo.x+logo.w);
  }
 }
});

test('A failed save listing allows retry and opening a specific restored slot',async()=>{
 let available=false;
 const {click,history}=fixture(undefined,{async list(){
  if(!available)throw Error('Storage unavailable');
  return [{slotId:'real-id',cultureName:'Musgum',day:20,biomeName:'Sabana',money:'200'}];
 }});
 click('continue');await tick();
 available=true;click('retry');await tick();click('load-real-id');
 assert.deepEqual(history,['prepare',{slotId:'real-id'}]);
});

test('Gallery uses the furthest saved chapter and never starts a locked act',async()=>{
 const manifest=JSON.parse(readFileSync(new URL('../public/cinematics/manifest.json',import.meta.url)));
 for(const size of [[393,851],[851,393],[1280,800],[320,568]]){
  const played=[];
  const {click,menu,bounds,at,input}=fixture(size,{
   list:async()=>[{unlockedCinematicAct:6},{unlockedCinematicAct:2},{}],
   manifest:async()=>manifest,open:(key,detail)=>played.push([key,detail.act])
  });
  click('library');click('cinema');await tick();bounds();
  assert.equal(input.state().focus,'act-1');
  click('act-5');click('page');bounds();
  assert.equal(input.state().focus,'act-6');
  click('act-6');
  for(let i=7;i<=10;i++){
   const card=at('act-'+i);
   assert.ok(card.disabled&&!card.image);
   card.action();
  }
  assert.deepEqual(played,[['cinema',5],['cinema',6]]);
  menu.back();assert.equal(input.state().focus,'cinema');
  menu.back();assert.equal(input.state().focus,'library');
 }
});

test('An abandoned gallery request cannot take focus from the library',async()=>{
 let resolve,signal;
 const {click,menu,input}=fixture(undefined,{manifest:s=>{
  signal=s;return new Promise(done=>{resolve=done;});
 }});
 click('library');click('cinema');menu.back();
 assert.ok(signal.aborted);
 resolve({acts:[]});await tick();
 assert.equal(menu.screen,'library');assert.equal(input.state().focus,'cinema');
});

test('A successful retry stays latched during the cinematic exit',async()=>{
 let attempts=0,closed=0,retry;
 const player=Object.assign(Object.create(CinematicPlayer.prototype),{
  active:true,token:1,delay:0,voice:{pause(){},removeAttribute(){},load(){}},
  cover(){},fade(){},unmount(){},retry(action){retry=action;},
  onComplete(){if(++attempts===1)throw Error('refused');},onClosed(){closed++;}
 });
 await player.finish();
 assert.equal(player.active,true);
 retry();await Promise.resolve();retry();
 await new Promise(resolve=>setTimeout(resolve,10));
 assert.deepEqual([attempts,closed,player.active],[2,1,false]);
});
