import {projectConfirmedHud} from '../src/simulation/confirmed-hud-projection.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {awakeningHudState,awakeningHudPlacement} from '../src/ui/awakening-hud.js';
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
  return {dims:layoutHud({clientWidth:w,clientHeight:h,classList:{toggle(){}}})};
}
test('layout needs only the logical stage size during loading',()=>{
 const {dims}=layout(1280,720),meter=awakeningHudPlacement(dims,dims);
 assert.equal(meter.left,dims.statsRight+10);
 assert.equal(meter.top+27,dims.headerCenterY);
 assert.equal(meter.width,180);
 assert.equal(meter.height,54);
});
for(const [w,h] of [[1920,1080],[1280,720],[1024,768],[853,525],[844,390],[740,360],[640,360],[568,320],[480,270],[390,844],[360,640],[320,568],[768,1024]])
  test(`awakening layout fits ${w}×${h}, preserves the stats and leaves the tutorial reserve clear`,()=>{
    const {dims:d}=layout(w,h),{statsRight,menuLeft,headerCenterY}=d,p=awakeningHudPlacement(d,{statsRight,menuLeft});
    const left=p.left??w-p.right-p.width,right=left+p.width;
    const clock=d.boxes.clock;
    assert.ok(Math.abs(clock.y+clock.h*.77-headerCenterY)<1e-8);
    assert.ok(clock.y>=8-1e-8);
    for(const id of ['money','days','menu']){
      const box=d.boxes[id];
      assert.ok(Math.abs(box.y+box.h/2-headerCenterY)<1e-8);
      assert.ok(box.y+box.h<=d.header);
    }
    assert.ok(statsRight<menuLeft);
    assert.ok(d.actionBottom<=h,'the last action stays inside the viewport');
    assert.ok(left>=0&&right<=w);assert.ok(p.width>=44&&p.height>=44);
    assert.ok(p.top+p.height<=h-7,'the control stays within the viewport');
    if(d.portrait){
      assert.equal(p.width*1.25,p.height);
      assert.ok(p.top>=d.actionBottom+d.actionGap,'medallion must never cover an action');
      assert.ok(left>=w-d.aw-28,'medallion stays clear of the tutorial bubble');
      assert.equal(p.right+p.width/2,12+d.aw/2);
    }else if(!p.noticeOffset){
      assert.ok(left>statsRight);assert.ok(right<menuLeft);
      assert.equal(p.top+p.height/2,headerCenterY);
    }
    else assert.ok(p.top>=d.header,'compact landscape allocates a separate row before notices');
  });
for(const [w,h] of [[320,568],[360,640],[390,844]])
  test(`portrait awakening respects a 34px bottom safe area at ${w}×${h}`,()=>{
    const {dims:d}=layout(w,h),p=awakeningHudPlacement(d,{safeBottom:34});
    assert.ok(p.top+p.height<=h-34);assert.ok(p.width>=44&&p.height>=44);
    assert.equal(p.actions,undefined,'native action layout is untouched');
  });

test('landscape retains compact art and text at all resolutions with full action hit targets',()=>{
  const desktop=layout(1920,1080),compact=layout(853,525),short=layout(568,320);
  for(const viewport of [desktop,compact,short]){
    const meter=awakeningHudPlacement(viewport.dims,viewport.dims);
    assert.ok(meter.width<=180&&meter.height<=54);
    assert.ok(viewport.dims.aw<=128&&viewport.dims.aw/2.17>=44);
    assert.ok(viewport.dims.boxes.clock.w<=144);
  }
});

test('confirmed awakening describes the latest breakdown and fractional energy',()=>{
 const state=newGame({seed:712});
 const compact=projectConfirmedHud(state,1).rules;
 assert.equal(awakeningHudState(compact).title,awakeningHudState(compact).label);
 awakeningState(state).history=[{day:1,agriculture:1,economy:2,defense:3,events:4},{day:2,agriculture:5,economy:6,defense:7,events:8}];
 state.awakenings.progress=17.5;
 const projected=projectConfirmedHud(state,2).rules,view=awakeningHudState(projected);
 assert.equal(projected.awakenings.history.length,1);
 assert.notEqual(projected.awakenings.history[0],state.awakenings.history[1]);
 assert.match(view.title,/agricultura 5.0/);
 assert.equal(view.progress,17.5);
 assert.match(view.label,/17 de 100/);
 assert.match(awakeningHudState(projected,{selecting:true}).label,/Cancelar/);
});
