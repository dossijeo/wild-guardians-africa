import test from 'node:test';
import assert from 'node:assert/strict';
import * as Game from '../src/simulation/game.js';
import {NPC_TYPES} from '../src/ui/native-hud.js';
import {hiringSheet} from '../src/ui/wild-ui/hiring.js';
import {PROFILES,hiringCost} from '../src/simulation/workforce.js';
import {HIRING_RESERVE,BUDGET_WARNING_THRESHOLD,ensurePurchaseBudget} from '../src/simulation/budget.js';
import {rational,numberOf,transact} from '../src/simulation/money.js';
import {serialize,deserialize} from '../src/persistence/snapshots.js';
const nav={placement:()=>({valid:true,suppress:[]}),setState(){},walkable:()=>true,path:(_a,b)=>[{x:b.x,z:b.z}]};
test('all ages and sexes use the requested 30/40 wages in both hiring and the HUD',()=>{
 for(const id of ['olderMale','olderFemale','youngMale','youngFemale']){
  const expected=id.startsWith('older')?30:40;
  assert.equal(PROFILES.find(p=>p.id===id).wage,expected);
  assert.equal(NPC_TYPES.find(p=>p.id===id).wage,expected);
  assert.equal(hiringCost({[id]:3}),expected*3);
 }
 assert.equal(HIRING_RESERVE,30);assert.equal(BUDGET_WARNING_THRESHOLD,70);
 for(const p of NPC_TYPES) assert.equal(p.wage,PROFILES.find(profile=>profile.id===p.id).wage);
});
test('a historical 100-coin debit survives reload unchanged; only the newly confirmed contract uses 30',()=>{
 const s=Game.newGame({slotId:'old-wage'});Game.resume(s,'intro');Game.placeStructure(s,'center',{x:4,z:0},nav);
 transact(s.ledger,'historic-contract',rational(-100));s.day=2;Game.pause(s,'hiring');
 const restored=deserialize(serialize(s)),before=numberOf(restored.ledger.balance);
 assert.equal(restored.ledger.entries['historic-contract'].n,'-100');
 Game.hire(restored,'new-contract',{olderFemale:1});
 assert.equal(numberOf(restored.ledger.balance),before-30);
 assert.equal(restored.ledger.entries['historic-contract'].n,'-100');assert.equal(restored.ledger.entries['new-contract'].n,'-30');
 assert.equal(Game.hire(restored,'repeat',{olderFemale:1}),false);
});
test('optional spending can reach exactly the minimum hiring reserve but cannot consume it',()=>{
 const s=Game.newGame();s.ledger.balance=rational(35);
 assert.doesNotThrow(()=>ensurePurchaseBudget(s,5));assert.throws(()=>ensurePurchaseBudget(s,6),e=>e.code==='hiring-reserve');
 assert.equal(numberOf(s.ledger.balance),35);
});


function sheetFixture(options={}){
 const selection=options.selection??{};
 let refreshes=0;
 const draw=hiringSheet({day:1,clock:'07:05',time:0,available:70,selection,confirm:async()=>{},close(){},refresh(){refreshes++;},...options,selection});
 const items=()=>{const found=new Map();draw({w:1280,h:800,now:0,put:item=>found.set(item.id,item)});return found;};
 return {items,selection,get refreshes(){return refreshes;}};
}
test('hiring keeps the chosen team when opening help and keeps actions apart on small screens',()=>{
 for(const [w,h] of [[1280,800],[360,640],[393,851],[740,360],[568,320]]){
  const selection={};
  const draw=hiringSheet({day:3,time:70,selection,available:100,additional:true,repair(){},close(){},confirm(){},refresh(){}});
  function layout(){
   const items=[];draw({w,h,put:item=>items.push(item)});
   const actions=items.filter(i=>i.action);
   for(const a of actions){
    assert(a.w>0&&a.h>0&&a.x>=0&&a.y>=0&&a.x+a.w<=w&&a.y+a.h<=h,a.id);
    for(const b of actions)if(b!==a){
     const overlap=Math.min(a.x+a.w,b.x+b.w)-Math.max(a.x,b.x)>.01&&Math.min(a.y+a.h,b.y+b.h)-Math.max(a.y,b.y)>.01;
     assert(!overlap,a.id+' vs '+b.id);
    }
   }
   return new Map(items.map(item=>[item.id,item]));
  }
  layout().get('crew-plus-3').action();
  const before=layout();
  before.get('hiring-rules').action();
  const help=layout();
  assert(help.get('hiring-explanation').copy);
  assert(!help.has('crew-plus-3'));
  help.get('hiring-rules').action();
  const after=layout();
  assert.equal(after.get('crew-count-3').value,1);
  assert.equal(after.get('hiring-balance').value,before.get('hiring-balance').value);
 }
});
test('hiring sheet counts workers and enforces the exact available budget',async()=>{
 let confirmed;
 const ui=sheetFixture({available:70,confirm:async selection=>{confirmed=selection;}});
 assert.equal(ui.items().get('hireConfirm').disabled,true);
 ui.items().get('crew-plus-0').action(); // youngMale: 40
 ui.items().get('crew-plus-2').action(); // olderMale: 30
 let items=ui.items();
 assert.equal(items.get('crew-count-0').value,1);assert.equal(items.get('crew-count-2').value,1);
 assert.equal(items.get('hiring-cost').value,'70');assert.equal(items.get('hiring-balance').value,'0');
 assert.equal(items.get('hireConfirm').disabled,false);
 ui.items().get('crew-plus-2').action();items=ui.items();
 assert.equal(items.get('hiring-cost').value,'100');assert.equal(items.get('hireConfirm').disabled,true);
 items.get('crew-minus-2').action();await ui.items().get('hireConfirm').action();
 assert.deepEqual(confirmed,{youngMale:1,olderMale:1});
});
test('additional hiring prorates once and disables ended shifts',()=>{
 const ui=sheetFixture({additional:true,time:100,available:20,selection:{olderFemale:1}});
 let items=ui.items();assert.equal(items.get('hiring-cost').value,'20');assert.equal(items.get('hireConfirm').disabled,false);
 items.get('crew-plus-3').action();items=ui.items();
 assert.equal(items.get('crew-count-3').value,2);assert.equal(items.get('hiring-cost').value,'40');assert.equal(items.get('hireConfirm').disabled,true);
 const ended=sheetFixture({additional:true,time:250,selection:{}}).items();
 assert.equal(ended.get('crew-plus-0').disabled,true);assert.equal(ended.get('crew-plus-1').disabled,false);
});
test('rejected hiring promise retains selection, re-enables actions and permits retry',async()=>{
 let attempts=0;const ui=sheetFixture({selection:{olderFemale:1},confirm:async()=>{if(++attempts===1)throw Error('cuota');}});
 await ui.items().get('hireConfirm').action();
 let items=ui.items();assert.equal(items.get('hiring-message').copy,'cuota');
 assert.equal(items.get('crew-count-3').value,1);assert.equal(items.get('hireConfirm').disabled,false);
 await items.get('hireConfirm').action();items=ui.items();
 assert.equal(attempts,2);assert.notEqual(items.get('hiring-message').copy,'cuota');assert.ok(ui.refreshes>=4);
});
