import test from 'node:test';import assert from 'node:assert/strict';import {OverlayPolicy,OVERLAY_EFFECTS} from '../src/ui/overlay-policy.js';import {GameJuiceModel} from '../src/ui/game-juice-model.js';import * as Game from '../src/simulation/game.js';import {serialize,deserialize} from '../src/persistence/snapshots.js';
test('readable overlays retain a single active effect and priority replacement',()=>{assert.equal(Object.keys(OVERLAY_EFFECTS).length,9);const p=new OverlayPolicy();assert.equal(p.request('growth',0),true);assert.equal(p.update(0).id,'growth');assert.equal(p.request('growth',1),false);assert.equal(p.request('nightfall',1),false);assert.equal(p.request('raid',2),true);assert.equal(p.update(2).id,'raid');assert.equal(p.update(2502),null);});
test('surface priority defers once, expires, reduced motion uses gentle envelope',()=>{const p=new OverlayPolicy();p.request('dawn',0);assert.equal(p.update(1,{blocked:true}),null);assert.equal(p.update(5001),null);p.request('critical',6000);assert.equal(p.update(6000,{reduced:true}).end,8000);assert.equal(p.request('critical',6200),false);p.dispose();assert.equal(p.active,null);assert.equal(p.pending,null);});
test('overlays map fresh confirmed domain events, never history or saved mutations',()=>{const s=Game.newGame({seed:712}),m=new GameJuiceModel(s);const mapping={RaidSpawned:'raid',NightStarted:'nightfall',CampaignWon:'victory',GameOver:'defeat'};for(const [type,effect] of Object.entries(mapping)){Game.emit(s,type);const before=serialize(s);assert.deepEqual(m.consume(s),[{kind:'overlay',effect}]);assert.equal(serialize(s),before);assert.deepEqual(m.consume(s),[]);}const loaded=deserialize(serialize(s)),restored=new GameJuiceModel(loaded);assert.deepEqual(restored.consume(loaded),[]);restored.dispose();m.dispose();});

test('rapid magic does not stack, restart or prolong the active overlay',()=>{const p=new OverlayPolicy();p.request('shield',0);const active=p.update(0);for(let at=100;at<2500;at+=100){assert.equal(p.request(at%300?'growth':'multiply',at),false);assert.equal(p.update(at),active);assert.equal(p.pending,null);}assert.equal(active.end,2500);assert.equal(p.update(2500),null);assert.equal(p.update(9000),null);});
test('terminal results replace danger once and remain readable without a queued replay',()=>{const p=new OverlayPolicy();p.request('critical',0);p.update(0);p.request('victory',100);const result=p.update(100);assert.equal(result.id,'victory');assert.equal(result.end,3100);for(const id of ['growth','shield','critical','victory'])assert.equal(p.request(id,1500),false);assert.equal(p.update(3099),result);assert.equal(p.update(3100),null);assert.equal(p.pending,null);});

test('explicit confirmed events are consumed once without mutating state or replaying old snapshots',()=>{
 const state=Game.newGame({seed:712}),model=new GameJuiceModel(state);
 try{
  Game.emit(state,'RaidSpawned');const event=structuredClone(state.events.at(-1)),before=serialize(state);
  assert.deepEqual(model.consume(state,[event]),[{kind:'overlay',effect:'raid'}]);
  assert.deepEqual(model.consume(state,[event]),[]);
  assert.equal(serialize(state),before);
 }finally{model.dispose();}
});
