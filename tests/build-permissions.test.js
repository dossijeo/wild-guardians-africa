import test from 'node:test';
import assert from 'node:assert/strict';
import {buildPermissions} from '../src/ui/build-permissions.js';
import {newGame,resume} from '../src/simulation/game.js';
import {BALANCE} from '../src/simulation/balance.js';
import {rational,numberOf} from '../src/simulation/money.js';

test('an already open construction panel follows sunset, live raids, pauses, recovery and available coins',()=>{
  const state=newGame({seed:712});resume(state,'intro');
  state.structures.push({kind:'center',status:'intact'});state.ledger.balance=rational(1000);
  const read=()=>{
    const p=buildPermissions(state,numberOf(state.ledger.balance));
    return [!p.center,!p.wall,...['zarzas','piedra','unknown'].map(id=>!p.material(BALANCE.walls.find(spec=>spec.id===id)))];
  };
  assert.deepEqual(read(),[false,false,false,false,true]);
  state.time=300;assert.deepEqual(read(),[true,true,true,true,true]);
  state.time=0;state.raid={animals:[{id:'active-beast'}]};assert.deepEqual(read(),[true,true,true,true,true]);
  state.raid=null;state.pauses.push('hiring');assert.deepEqual(read(),[true,true,true,true,true]);
  resume(state,'hiring');state.ledger.balance=rational(10);assert.deepEqual(read(),[false,false,true,true,true]);
  state.ledger.balance=rational(40);assert.deepEqual(read(),[false,false,false,true,true]);
  state.ledger.balance=rational(0);assert.deepEqual(read(),[false,false,true,true,true]);
  state.ledger.balance=rational(1000);assert.deepEqual(read(),[false,false,false,false,true]);
  state.structures=[];assert.deepEqual(read(),[false,true,true,true,true]);
});
test('only an affordable wall can be selected with the minimum hiring reserve',()=>{
 const state=newGame({seed:712});resume(state,'intro');
 state.structures.push({kind:'center',status:'intact'});
 for(const wall of BALANCE.walls){
  assert.equal(buildPermissions(state,wall.cost+29).material(wall),false);
  assert.equal(buildPermissions(state,wall.cost+30).material(wall),true);
 }
});
