import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const source=readFileSync(new URL('../src/app/main.js',import.meta.url),'utf8').replaceAll('\r\n','\n');
const closeSurfaceSource=source.slice(source.indexOf('function menuResumeFenced()'),source.indexOf('let cropSelectionGeneration=0;'));
const registerEscape=source.split('\n').find(line=>line.startsWith("document.addEventListener('keydown',e=>{if(leaving)return;"));

function menuFixture({active='modal'}={}){
 const effects=[],wildHud={screen:'pause',closes:0,close(){this.screen=null;this.closes++;}};
 const status={visualDispatchBlocked:true},world={workerRuntime:{status:()=>status}};
 const surfaces={active,close(){const kind=this.active;this.active=null;return kind;}};
 let escape;
 const document={
  addEventListener(type,handler){assert.equal(type,'keydown');escape=handler;},
 };
 const close=new Function('world','surfaces','document','effects','wildHud',`
  let cropSelectionGeneration=0,selection=null;
  const pendingVillage=null,leaving=false,campaignCinema=null,state={},screen='game',starting=false,tutorial=null,tool=null;
  const confirmedUiState=()=>({pauses:['menu']});
  const uiAudio={close:()=>effects.push('audio close')},dialogVoice={stop(){}};
  const changeSimulationPause=(paused,reason)=>effects.push({paused,reason});
  const updateUI=()=>{};
  ${closeSurfaceSource}
  ${registerEscape}
  return closeSurface;
 `)(world,surfaces,document,effects,wildHud);
 return {close,escape:()=>escape({key:'Escape'}),effects,wildHud,status,surfaces};
}

test('click and Escape keep a paused menu open until visual dispatch resumes',()=>{
 const fixture=menuFixture();
 fixture.close();
 fixture.escape();
 assert.equal(fixture.surfaces.active,'modal');
 assert.equal(fixture.wildHud.screen,'pause');
 assert.equal(fixture.wildHud.closes,0);
 assert.deepEqual(fixture.effects,[]);
 fixture.status.visualDispatchBlocked=false;
 fixture.close();
 assert.equal(fixture.surfaces.active,null);
 assert.equal(fixture.wildHud.screen,null);
 assert.equal(fixture.wildHud.closes,1);
 assert.deepEqual(fixture.effects.filter(effect=>typeof effect==='object'),[{paused:false,reason:'menu'}]);
});

test('Escape with a confirmed menu pause and no registered surface also respects the fence',()=>{
 const fixture=menuFixture({active:null});
 fixture.escape();
 assert.equal(fixture.wildHud.screen,'pause');
 assert.equal(fixture.wildHud.closes,0);
 assert.deepEqual(fixture.effects,[]);
 fixture.status.visualDispatchBlocked=false;
 fixture.escape();
 assert.equal(fixture.wildHud.screen,null);
 assert.equal(fixture.wildHud.closes,1);
 assert.deepEqual(fixture.effects,[{paused:false,reason:'menu'}]);
});
