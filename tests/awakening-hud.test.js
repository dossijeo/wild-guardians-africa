import {projectConfirmedHud} from '../src/simulation/confirmed-hud-projection.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {AwakeningHud,awakeningHudState,awakeningHudPlacement} from '../src/ui/awakening-hud.js';
import {layoutHud} from '../src/ui/native-hud.js';
import {newGame} from '../src/simulation/game.js';
import {awakeningState} from '../src/simulation/awakenings.js';

test('the HUD reads legacy progress without mutating the save and only enables an available charge',()=>{
  const s=newGame({seed:712}),before=JSON.stringify(s);
  assert.equal(awakeningHudState(s).progress,0);assert.equal(awakeningHudState(s).disabled,true);assert.equal(JSON.stringify(s),before);
  s.structures.push({id:'center',kind:'center',status:'intact'});awakeningState(s).progress=99.9;
  assert.equal(awakeningHudState(s).disabled,true);assert.match(awakeningHudState(s).label,/99 de 100/);
  s.awakenings.progress=100;assert.equal(awakeningHudState(s).available,true);
  s.pauses=['hiring'];assert.equal(awakeningHudState(s).disabled,true);
  s.pauses=[];assert.equal(awakeningHudState(s,{blocked:true}).disabled,true);
  s.time=420;s.raid={animals:[]};assert.equal(awakeningHudState(s).available,true,'banked awakenings can defend during an active night');
  assert.equal(awakeningHudState(s,{selecting:true}).disabled,false,'the same control remains available to cancel selection');
  s.awakenings.enabled=false;assert.equal(awakeningHudState(s).available,false);
});
function layout(w,h){
  const elements=new Map(),props=new Map();
  const stage={clientWidth:w,clientHeight:h,classList:{toggle(){}},style:{setProperty:(name,value)=>props.set(name,value)},
    querySelector(selector){
      if(!elements.has(selector))elements.set(selector,{style:{},children:selector==='#actions'?Array(4):[]});
      return elements.get(selector);
    }};
  return {dims:layoutHud(stage),elements,props};
}
test('loading layout uses known HUD bounds while hidden DOM offsets are zero',()=>{
 const previous=globalThis.getComputedStyle;globalThis.getComputedStyle=()=>({paddingBottom:'0'});
 const hidden={offsetLeft:0,offsetWidth:0,style:{}},element={style:{setProperty(){}},classList:{toggle(){}},querySelector:()=>hidden},hud={element,stage:{querySelector:()=>hidden}};
 try{AwakeningHud.prototype.layout.call(hud,layout(1280,720).dims);assert.equal(element.style.left,'584px');assert.equal(element.style.top,'8px');assert.equal(element.style.width,'520px');assert.equal(element.style.height,'92px');}finally{if(previous===undefined)delete globalThis.getComputedStyle;else globalThis.getComputedStyle=previous;}
});
for(const [w,h] of [[1280,720],[1024,768],[853,525],[844,390],[740,360],[640,360],[568,320],[480,270],[390,844],[360,640],[320,568],[768,1024]])
  test(`awakening layout fits ${w}×${h}, preserves the stats and leaves the tutorial reserve clear`,()=>{
    const {dims:d}=layout(w,h),{statsRight,menuLeft}=d,p=awakeningHudPlacement(d,{statsRight,menuLeft});
    const left=p.left??w-p.right-p.width,right=left+p.width;
    assert.ok(left>=0&&right<=w);assert.ok(p.width>=44&&p.height>=44);
    assert.ok(p.top+p.height<=h-7,'the control stays within the viewport');
    if(d.portrait){
      assert.equal(p.width*1.25,p.height);
      assert.ok(p.top>=d.actionBottom+d.actionGap,'medallion must never cover an action');
      assert.ok(left>=w-d.aw-28,'medallion stays clear of the tutorial bubble');
    }else if(!p.noticeOffset){assert.ok(left>statsRight);assert.ok(right<menuLeft);}
    else assert.ok(p.top>=d.header,'compact landscape allocates a separate row before notices');
  });
for(const [w,h] of [[320,568],[360,640],[390,844]])
  test(`portrait awakening respects a 34px bottom safe area at ${w}×${h}`,()=>{
    const {dims:d}=layout(w,h),p=awakeningHudPlacement(d,{safeBottom:34});
    assert.ok(p.top+p.height<=h-34);assert.ok(p.width>=44&&p.height>=44);
    assert.equal(p.actions,undefined,'native action layout is untouched');
  });

test('compact landscape reduces both the art and text while preserving action hit targets',()=>{
  const desktop=layout(1280,720),compact=layout(853,525),short=layout(568,320);
  for(const viewport of [compact,short]){
    assert.equal(viewport.dims.compact,true);
    const meter=awakeningHudPlacement(viewport.dims,viewport.dims);
    assert.equal(meter.compact,true);
    assert.ok(meter.width<=180&&meter.height<=54);
    assert.ok(viewport.dims.aw<desktop.dims.aw);
    assert.ok(viewport.dims.aw/2.17>=44);
    assert.ok(parseFloat(viewport.props.get('--action-font'))<parseFloat(desktop.props.get('--action-font')));
    assert.ok(parseFloat(viewport.elements.get('#clock').style.width)<parseFloat(desktop.elements.get('#clock').style.width));
    assert.ok(parseFloat(viewport.elements.get('#clockValue').style.fontSize)<22);
    assert.ok(parseFloat(viewport.elements.get('#moneyValue').style.fontSize)<20);
    assert.ok(parseFloat(viewport.elements.get('#dayValue').style.fontSize)<18);
  }
});

test('the actual HUD renders compact Worker awakening state and retains the last confirmed breakdown',()=>{
 const state=newGame({seed:712}),toggle=()=>{},style={setProperty(){}},node={setAttribute(){},textContent:''},hud={button:{setAttribute(){}},element:{classList:{toggle},style,querySelector:()=>node},stage:{classList:{toggle}}};
 const render=view=>AwakeningHud.prototype.render.call(hud,view);
 const compact=projectConfirmedHud(state,1).rules;render(compact);assert.ok(hud.button.title);
 render({...compact,awakenings:{progress:0,enabled:true}});
 awakeningState(state).history=[{day:1,agriculture:1,economy:2,defense:3,events:4},{day:2,agriculture:5,economy:6,defense:7,events:8}];
 const projected=projectConfirmedHud(state,2).rules;assert.equal(projected.awakenings.history.length,1);assert.notEqual(projected.awakenings.history[0],state.awakenings.history[1]);render(projected);assert.match(hud.button.title,/agricultura 5.0/);
});
