// Exercise the real night closure rules with controlled solvency and day.
import assert from 'node:assert/strict';
import * as Game from 'game/src/simulation/game.js';
import {Navigation} from 'game/src/world/navigation.js';
import {villageLayout,findVillageEntry} from 'game/src/world/villages.js';
import {rational} from 'game/src/simulation/money.js';
import catalog from 'game/public/content/villages.json';
import {musicPublication} from './music-facts.mjs';

for (const [day,cash,type,act] of [[100,0,'GameOver',0],[100,2000,'CampaignWon',10],[10,2000,'Dawn',1],[9,2000,'Dawn',0]]) {
  const s=Game.newGame({seed:712,culture:'mapungubwe',slotId:'score-test'});
  Game.resume(s,'intro');
  const v=s.villages[0];
  v.x=-100;
  v.buildings=villageLayout(catalog.find(p=>p.id==='mapungubwe'),-100,0);
  const nav=new Navigation(712,'sabana',{});
  nav.field={blocked:()=>false,slope:()=>0,surface:()=>0};
  nav.propsAt=()=>[];
  nav.setState(s);
  v.entry=findVillageEntry(nav,[],-100,0);
  s.ledger.balance=rational(200000);
  Game.placeStructure(s,'center',{x:0,z:0},nav);
  Object.assign(s,{day,completedNights:day-1,cinematicSeenAct:Math.floor((day-1)/10),
    initialPreparation:false,dayPlan:{done:true},nightPlan:{done:true},time:599.9});
  s.tutorial.step='done';
  s.ledger.balance=rational(cash);
  const previous=s.events.length;
  Game.tick(s,.1,nav);
  assert.equal(s.completedNights, day);
  const events=s.events.slice(previous);
  const packet=musicPublication(s,events,50,false);
  assert.equal(packet.act,act);
  assert.deepEqual(packet.facts.filter(([t])=>['GameOver','CampaignWon','Dawn'].includes(t)).map(e=>e[0]),[type]);
  assert.deepEqual(musicPublication(s,events,1,true).facts,[]);
  if(type==='CampaignWon'){
    const start=s.events.length;
    Game.continuePostgame(s);
    const post=musicPublication(s,s.events.slice(start),51,false);
    assert.ok(post.postgame && !post.act);
    assert.deepEqual(post.facts.map(e=>e[0]),['PostgameStarted']);
  }
  console.log('night',day,'balance',cash,type,'act',act);
}
