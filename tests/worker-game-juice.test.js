import test from 'node:test';
import assert from 'node:assert/strict';
import {PerspectiveCamera} from 'three';
import * as Game from '../src/simulation/game.js';
import {serialize} from '../src/persistence/snapshots.js';
import {GameJuice} from '../src/ui/game-juice.js';
import {CameraTerrainUnavailable} from '../src/app/confirmed-camera-terrain.js';
import {workerPresentationGround} from '../src/app/worker-presentation-ground.js';

// Capture the public HUD layer contract; no DOM overlay, WebGPU or fake
// simulation events are needed to inspect the presentation items.
function fixture(){
 const saved={document:globalThis.document,matchMedia:globalThis.matchMedia,Image:globalThis.Image};
 globalThis.document={hidden:false,documentElement:{lang:'en'}};
 globalThis.matchMedia=()=>({matches:false});
 globalThis.Image=class{async decode(){}};
 const layers=new Map(),hud={layer(id,draw){layers.set(id,draw);return ()=>layers.delete(id);},invalidate(){},rect(){return null;},pulse(){},saved(){},hasNotices(){return false;}};
 const stage={wildHud:hud};
 const camera=new PerspectiveCamera(45,4/3,.1,100);camera.position.set(0,4,10);camera.lookAt(0,0,0);camera.updateMatrixWorld(true);camera.updateProjectionMatrix();
 let field=null,now=0;const owner={camera,quality:'media',cameraField:()=>field},state=Game.newGame({seed:712});
 const view=new GameJuice(stage,state,owner,{now:()=>now,surface:(x,z)=>workerPresentationGround(owner,x,z)});
 return {state,owner,view,setField(value){field=value;},setNow(value){now=value;},items(){const items=[];layers.get('juice')?.({w:800,h:600,now,put:item=>items.push(item)});return items;},close(){view.dispose();assert.equal(layers.size,0);for(const [key,value] of Object.entries(saved))if(value===undefined)delete globalThis[key];else globalThis[key]=value;}};
}

test('HUD effects wait for confirmed terrain and do not mask unexpected failures',()=>{
 const f=fixture();try{
  const effect=f.view.add('ring','',{x:0,z:0});f.view.update(f.state);
  assert(!f.items().some(item=>item.id===effect.id));
  f.setField({surface:()=>0});assert(f.items().some(item=>item.id===effect.id));
  f.setField({surface:(x,z)=>{throw new CameraTerrainUnavailable(x,z);}});assert(!f.items().some(item=>item.id===effect.id));
  f.setField({surface:()=>{throw Error('unexpected terrain failure');}});assert.throws(()=>f.items(),/unexpected terrain failure/);
  assert.equal(f.owner.nav,undefined);assert.equal(f.owner.renderer,undefined);
 }finally{f.close();}
});

test('confirmed overlay waits while hidden, does not replay, and retains a stable texture variant',()=>{
 const f=fixture();try{
  Game.emit(f.state,'RaidSpawned');const event=f.state.events.at(-1),before=serialize(f.state);
  document.hidden=true;f.view.process(f.state,[event]);f.view.update(f.state);
  assert(!f.items().some(item=>item.id==='juice-overlay'));
  f.setNow(100);document.hidden=false;f.view.update(f.state);
  const first=f.items().find(item=>item.id==='juice-overlay');assert(first);assert.equal(first.opacity,0);
  f.setNow(500);f.view.update(f.state);
  const shown=f.items().find(item=>item.id==='juice-overlay');assert(shown);assert(shown.opacity>0&&shown.opacity<=1);assert.equal(shown.variant,first.variant);
  f.view.process(f.state,[event]);assert.equal(serialize(f.state),before);
  f.setNow(2700);f.view.update(f.state);assert(!f.items().some(item=>item.id==='juice-overlay'));
  f.setNow(3000);f.view.update(f.state);assert(!f.items().some(item=>item.id==='juice-overlay'));
 }finally{f.close();}
});
