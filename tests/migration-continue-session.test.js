import test from 'node:test';
import assert from 'node:assert/strict';
import {continueMigration} from '../tools/guardian/migration-support/continue-session.mjs';

const state=(head='abc',objective='Estado: **en ejecución; no completado**.')=>({
  branch:'codex/guardian-3d-animation',head,objective,outcome:'succeeded'});

function fixture(states,overrides={}){
  const actions=[];
  return {actions,run:()=>continueMigration({
    async waitIdle(){actions.push('idle');},
    async inspect(){actions.push('inspect');assert(states.length);return states.shift();},
    async send(text){assert(text.includes('No arranques otro continuador'));actions.push('send');},
    stopped:()=>false,maxTurns:3,deadline:100,now:()=>0,log:()=>{},...overrides})};
}

test('waits for the initiating turn and continues one turn at a time until explicit completion',async()=>{
  const f=fixture([state(),state('def'),state('def'),state('ghi','Estado: **completado**.')]);
  assert.equal(await f.run(),'completed');
  assert.deepEqual(f.actions,['idle','inspect','send','inspect','inspect','send','inspect']);
});

test('stops without sending on a stop request, deadline, completed migration or unexpected branch',async()=>{
  for(const overrides of [{stopped:()=>true},{now:()=>100}]){
    const f=fixture([],overrides);assert.equal(await f.run(),'stopped');assert.deepEqual(f.actions,['idle']);
  }
  const done=fixture([state('abc','Estado: **completado**')]);assert.equal(await done.run(),'completed');
  const wrong=fixture([{...state(),branch:'main'}]);await assert.rejects(wrong.run(),/rama/);assert(!wrong.actions.includes('send'));
});

test('stops on interruption, missing progress or turn budget without retrying',async()=>{
  for(const [after,expected,overrides] of [
    [{...state('def'),outcome:'interrupted'},'turn-not-succeeded',{}],
    [state(),'no-commit-progress',{}],
    [state('def'),'turn-limit',{maxTurns:1}],
  ]){
    const f=fixture([state(),after],overrides);assert.equal(await f.run(),expected);
    assert.equal(f.actions.filter(x=>x==='send').length,1);
  }
});
