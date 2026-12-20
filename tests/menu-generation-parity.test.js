import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createMenu} from '../src/ui/wild-ui/menu.js';
import {controls,viewport,hit} from '../src/ui/wild-ui/controls.js';

const selector=JSON.parse(readFileSync(new URL('../public/content/selector.json',import.meta.url)));
const tick=()=>new Promise(resolve=>setImmediate(resolve));
function fixture(){
 const storage=new Map(),history=[],settings={sfx:.5,music:.7,quality:'alta',resolution:'profile'};
 const slots=[{slotId:'alpha',day:12,cultureName:'Mapungubwe',biomeName:'Sabana',money:'100'},
  {slotId:'beta',day:23,cultureName:'Musgum',biomeName:'Manglares',money:'200'}];
 let items,now=0,lang='es';
 const actions={prepare:()=>history.push('prepare'),cancel:()=>history.push('cancel'),start:value=>history.push(value),
  list:async()=>slots,remove:async id=>{history.push(['remove',id]);const at=slots.findIndex(s=>s.slotId===id);assert(at>=0);slots.splice(at,1);},
  settings:value=>Object.assign(settings,value),music(){},open(){},license(){}};
 const input=controls({change(){},back:()=>menu.back()});
 const refresh=(id,reset)=>{items=menu.layout(viewport(1280,800));input.set(items,id,reset);};
 const menu=createMenu({selector,settings,storage:{getItem:key=>storage.get(key),setItem:(key,value)=>storage.set(key,value)},actions,
  language:{translate:value=>value,getLanguage:()=>lang,setLanguage:value=>{lang=value;}},refresh,now:()=>now});
 refresh();
 const click=id=>{const b=items.find(item=>item.id===id);assert(b?.action&&!b.disabled,`${menu.screen}: ${id}`);const x=b.x+b.w/2,y=b.y+b.h/2;assert.equal(hit(items,x,y),b);input.pointer('down',x,y);input.pointer('up',x,y);};
 return {menu,input,slots,history,settings,click,items:()=>items,advance:()=>now+=500,close:()=>menu.dispose()};
}

test('real selector manifest supplies distinct visible options and new-game choice',()=>{
 assert(selector.biomes.length>1&&selector.cultures.length>1);
 for(const list of [selector.biomes,selector.cultures]){
  assert.equal(new Set(list.map(item=>item.id)).size,list.length);
  assert(list.every(item=>item.id&&item.name&&item.description&&item.src));
 }
 const f=fixture();try{
  for(const id of ['new','continue','options','library','exit'])assert(f.items().some(item=>item.id===id&&item.action));
  f.click('new');assert.equal(f.menu.screen,'biome');
  const biome=selector.biomes.at(-1).id,culture=selector.cultures.at(-1).id;
  f.click(biome);f.click('confirm');assert.equal(f.menu.screen,'culture');f.click(culture);f.click('confirm');
  assert.deepEqual(f.history,['prepare',{biome,culture}]);assert.equal(f.menu.screen,'busy');
 }finally{f.close();}
});

test('deletion identifies a slot, cancels safely and removes only the confirmed slot',async()=>{
 const f=fixture();try{
  f.click('continue');await tick();f.click('delete-beta');
  assert.equal(f.input.state().focus,'back');
  assert(f.items().some(item=>item.label?.includes('23')&&item.label?.includes('Musgum')));
  f.click('erase');assert.deepEqual(f.slots.map(s=>s.slotId),['alpha','beta']);
  f.input.key('Escape');assert.equal(f.menu.screen,'continue');
  f.click('delete-beta');f.advance();f.click('erase');await tick();
  assert.deepEqual(f.slots.map(s=>s.slotId),['alpha']);
  f.click('load-alpha');assert.deepEqual(f.history,['prepare',['remove','beta'],{slotId:'alpha'}]);
 }finally{f.close();}
});

test('settings expose language and world resolution as working controls',()=>{
 const f=fixture();try{
  f.click('options');const lang=f.items().find(item=>item.id==='language');assert(lang?.action);lang.action();
  const resolution=f.items().find(item=>item.id==='resolution');assert(resolution?.action);resolution.action();
  assert.notEqual(f.settings.resolution,'profile');
 }finally{f.close();}
});
