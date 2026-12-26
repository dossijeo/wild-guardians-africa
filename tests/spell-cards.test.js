import test from 'node:test';
import assert from 'node:assert/strict';
import {BALANCE} from '../src/simulation/balance.js';
import {spellCardStatus,spellPanel} from '../src/ui/spell-cards.js';
import * as Game from '../src/simulation/game.js';
import {translate} from '../public/i18n/catalog.js';

const nav={placement:()=>({valid:true}),setState(){},terrainValid:()=>true,walkable:()=>true,path:(_a,b)=>[{x:b.x,z:b.z}]};
function ready(){const s=Game.newGame({seed:712,slotId:'cards'});Game.resume(s,'intro');Game.placeStructure(s,'center',{x:12,z:8},nav);Game.plant(s,'seed','mijo',17,8,nav);Game.openInitialHiring(s);Game.hire(s,'hire',{olderMale:1});return s;}

test('cards and game validation agree on unlocks and general permissions for valid targets',()=>{
  for(const [day,time] of [[1,0],[1,299.9],[1,300],[2,0],[5,0]])for(const change of [()=>{},s=>s.pauses.push('menu'),s=>s.structures[0].status='ruined',s=>s.workers=[]]){
    const s=ready();s.day=day;s.time=time;change(s);
    for(const spec of BALANCE.spells){
      const card=spellCardStatus(s,spec),point=spec.id==='shield'?{x:40,z:40}:{x:17,z:8};
      assert.equal(card.disabled,!Game.previewSpell(s,spec.id,point.x,point.z,nav).valid,`${spec.id} day ${day} time ${time}`);
    }
  }
});

test('shield cooldown starts on cast and pauses freeze it; agricultural powers have no cooldown',()=>{
  const s=ready();s.day=2;Game.cast(s,'cast-shield','shield',40,40,nav);
  const shield=BALANCE.spells.find(spec=>spec.id==='shield');
  assert.equal(spellCardStatus(s,shield).cooldown,90);
  assert.equal(spellCardStatus(s,shield).label,'Recargando');
  Game.tick(s,1,nav);
  assert.ok(s.spells[0].remaining>18);
  assert.ok(Math.abs(spellCardStatus(s,shield).cooldown-89)<1e-8);
  Game.pause(s,'menu');Game.tick(s,10,nav);
  assert.ok(Math.abs(spellCardStatus(s,shield).cooldown-89)<1e-8);

  const farm=ready(),growth=BALANCE.spells.find(spec=>spec.id==='growth');
  Game.cast(farm,'cast-growth','growth',17,8,nav,farm.plants[0].id);
  assert.equal(spellCardStatus(farm,growth).cooldown,0);
  assert.equal(spellCardStatus(farm,growth).disabled,false);
});

test('Wild UI retains the four original spell symbols, details and translations',()=>{
  const {cards}=spellPanel(ready());
  assert.equal(cards.filter(c=>c.disabled).length,2);
  assert.deepEqual(cards.map(c=>c.image),[0,1,2,3].map(i=>'/content/spell-'+i+'.svg'));
  assert.equal(cards.filter(c=>c.detail.includes('una planta · sin recarga')).length,2);
  for(const [es,en] of [['Disponible desde la noche 1','Available from night 1'],['Disponible desde el día 1','Available from day 1'],['Recargando','Cooling down'],['No disponible ahora','Unavailable now'],['una planta · sin recarga','one plant · no cooldown']]){
    assert.equal(translate(es,'es'),es);
    assert.equal(translate(es,'en'),en);
  }
});

test('spell panel explains per-plant and terrain targeting in both languages',()=>{
  const hint='Crecimiento y Multiplicar: toca una planta. Escudo: toca el terreno. Ataque: toca una bestia activa. Cada aplicación mantiene la selección diez segundos.';
  assert.ok(spellPanel(ready()).body.includes(hint));
  assert.equal(translate(hint,'es'),hint);
  assert.equal(translate(hint,'en'),'Growth and Multiply: tap a plant. Shield: tap the ground. Attack: touch an active beast. Each cast keeps selection active for ten seconds.');
});

test('the shield keeps its control identity through unlock, cast and recharge',()=>{
  const s=ready(),calls=[],read=()=>spellPanel(s,(...args)=>calls.push(args)).cards.find(c=>c.id==='spell-shield');
  assert.equal(read().disabled,true);
  s.time=300;
  assert.equal(read().disabled,false);
  read().action(.25);
  assert.deepEqual(calls,[['shield',.25]]);
  s.cooldowns.shield=89.00000000000006;
  assert.equal(read().detail,'89 s');
  s.cooldowns.shield=44.2;
  assert.equal(read().detail,'45 s');
  assert.equal(read().disabled,true);
});

test('Attack card follows the gesture and ignores old cooldowns',()=>{
 const s=ready();s.day=2;s.raid={animals:[]};const spec=BALANCE.spells.find(spec=>spec.id==='attack');
 s.cooldowns.attack=12;s.guardianAttackStartedAt=s.elapsed;assert.equal(spellCardStatus(s,spec).disabled,true);assert.equal(spellCardStatus(s,spec).label,'Terminando el ataque');
 s.elapsed+=1.74;assert.equal(spellCardStatus(s,spec).disabled,false);
});
