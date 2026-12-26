import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createMenu} from '../src/ui/wild-ui/menu.js';
import {controls,viewport,hit} from '../src/ui/wild-ui/controls.js';
import {labPanel} from '../src/ui/wild-ui/labs/panel.js';

const selector=JSON.parse(readFileSync(new URL('../public/content/selector.json',import.meta.url)));
const manifest=JSON.parse(readFileSync(new URL('../public/cinematics/manifest.json',import.meta.url)));
const tick=()=>new Promise(resolve=>setImmediate(resolve));
function fixture(){
 const events=[],view=viewport(1280,800),settings={sfx:.5,music:.7,quality:'alta',resolution:'profile'};let items;
 const input=controls({change(){},back:()=>menu.back()});
 const actions={prepare(){},cancel(){},start(){},settings(){},music(){},license:id=>events.push(['license',id]),
  list:async()=>[{unlockedCinematicAct:2}],manifest:async()=>manifest,open:(key,detail)=>events.push(['open',key,detail?.act])};
 const refresh=(id,reset)=>{items=menu.layout(view);input.set(items,id,reset);};
 const menu=createMenu({selector,settings,storage:{getItem(){return null;},setItem(){}},actions,
  language:{translate:x=>x,getLanguage:()=> 'es'},refresh});refresh();
 const click=id=>{const b=items.find(item=>item.id===id);assert(b?.action&&!b.disabled,id);const x=b.x+b.w/2,y=b.y+b.h/2;assert.equal(hit(items,x,y),b);input.pointer('down',x,y);input.pointer('up',x,y);};
 return {menu,input,events,click,items:()=>items};
}

test('library offers live labs and unlocked chapters through the real menu model',async()=>{
 const f=fixture();try{
  f.click('library');
  for(const id of ['crops','walls','destruction','cinema'])assert(f.items().some(item=>item.id===id&&item.action));
  f.click('crops');f.click('walls');f.click('destruction');
  assert.deepEqual(f.events,[['open','crops',undefined],['open','walls',undefined],['open','destruction',undefined]]);
  f.click('cinema');await tick();assert.equal(f.menu.screen,'cinema');
  assert(manifest.acts.length>=3);f.click('act-1');
  const locked=f.items().find(item=>item.id==='act-3');assert(locked?.disabled);locked.action();
  assert.deepEqual(f.events.at(-1),['open','cinema',1]);assert.equal(f.events.length,4);
  f.input.key('Escape');assert.equal(f.menu.screen,'library');assert.equal(f.input.state().focus,'cinema');
  f.input.key('Escape');assert.equal(f.menu.screen,'home');
 }finally{f.menu.dispose();}
});

test('laboratory panel gives usable navigation and defaults confirmation to cancel',()=>{
 const events=[],pages=[{id:'one',label:'One',items:[{id:'test-action',label:'Test',action:()=>events.push('action')}]},
  {id:'two',label:'Two',items:[{id:'second',label:'Second',action:()=>events.push('second')}]}];
 const actions={back:()=>events.push('back'),home:()=>events.push('home'),capture:()=>events.push('capture'),
  language:()=>events.push('language'),tools:()=>events.push('tools'),center:()=>events.push('center'),
  choose:()=>events.push('choose'),show:id=>events.push(['show',id]),answer:value=>events.push(['answer',value])};
 const args={say:(es)=>es,title:'Cultivos',pages,pageId:'one',actions};
 const panel=labPanel(viewport(1280,800),args);
 for(const id of ['lab-back','lab-home','lab-center','lab-pages','test-action'])assert(panel.items.some(item=>item.id===id&&item.action));
 panel.items.find(item=>item.id==='lab-next').action();assert.deepEqual(events,[['show','two']]);
 const dialog=labPanel(viewport(1280,800),{...args,question:'¿Continuar?'}),input=controls({change(){},back(){}});
 input.set(dialog.items,'lab-cancel');assert.equal(input.state().focus,'lab-cancel');input.key('Enter');
 assert.deepEqual(events.at(-1),['answer',false]);
 assert(dialog.items.some(item=>item.id==='lab-approve'&&item.action));
});
