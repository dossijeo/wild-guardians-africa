import test from 'node:test';
import assert from 'node:assert/strict';
import * as Game from '../src/simulation/game.js';
import {applyEvent} from '../src/simulation/events.js';
import {cropSpec} from '../src/simulation/rules.js';
import {createPlant} from '../src/simulation/crops.js';
import {agriculturalDawnMessage} from '../src/ui/agricultural-notice.js';
import {serialize,deserialize} from '../src/persistence/snapshots.js';

test('dawn announcement follows the actual applied event through save/load, not unrelated notices',()=>{
 const s=Game.newGame({seed:712,slotId:'dawn-notice'});s.day=2;
 s.plants.push(createPlant('plant','mijo',6,0,'center'));
 s.eventPlan={id:'season',kind:'season',negative:false,magnitude:.2};applyEvent(s);
 const text=s.messages.at(-1).text;Game.notice(s,'Partida guardada.');
 assert.equal(agriculturalDawnMessage(s),text);assert.equal(agriculturalDawnMessage(deserialize(serialize(s))),text);
 s.day++;assert.equal(agriculturalDawnMessage(s),null);
});
test('no announcement is invented before application or after the notice is evicted',()=>{
 const s=Game.newGame({seed:712,slotId:'missing-notice'});s.eventPlan={kind:'season',magnitude:.2,negative:false};
 assert.equal(agriculturalDawnMessage(s),null);s.plants.push(createPlant('plant','mijo',6,0,'center'));applyEvent(s);
 for(let i=0;i<8;i++)Game.notice(s,'Otro aviso');assert.equal(agriculturalDawnMessage(s),null);
});

test('good season announces only growing crops that receive extra watering time',()=>{
 for(const mixed of [true,false]){
  const s=Game.newGame({seed:712,slotId:'season-notice'});
  const ripe=createPlant('plant-1','mijo',6,0,'center');
  ripe.growth=cropSpec(ripe.species).growth_seconds;
  for(const water of ripe.water)water.status='manual';
  s.plants.push(ripe);
  const growing=createPlant('plant-2','mijo',9,0,'center');
  if(mixed)s.plants.push(growing);
  s.eventPlan={id:'season',kind:'season',negative:false,magnitude:.2};
  applyEvent(s);
  assert.deepEqual(s.eventPlan.targetIds,mixed?[growing.id]:[]);
  assert.equal(ripe.toleranceBonus,undefined);
  const events=s.events.filter(e=>e.type==='AgriculturalEventApplied');
  assert.equal(events.length,mixed?1:0);
  if(mixed){
   assert.equal(growing.toleranceBonus,.2);
   assert.deepEqual(events[0].targets,[growing.id]);
  }else assert.equal(agriculturalDawnMessage(s),null);
 }
});
