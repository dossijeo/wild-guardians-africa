import {projectConfirmedHud} from '../src/simulation/confirmed-hud-projection.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {AwakeningHud,awakeningHudState,awakeningHudPlacement} from '../src/ui/awakening-hud.js';
import {layoutHud,renderHudCounters} from '../src/ui/native-hud.js';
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
 const classes=new Map(),hidden={offsetLeft:0,offsetWidth:0,style:{}};
 const element={style:{setProperty(){}},classList:{toggle:(name,on)=>classes.set(name,on)},querySelector:()=>hidden},hud={element,stage:{querySelector:()=>hidden}};
 try{
  const {dims}=layout(1280,720);
  AwakeningHud.prototype.layout.call(hud,dims);
  assert.equal(parseFloat(element.style.left),dims.statsRight+10);
  assert.equal(parseFloat(element.style.top)+27,dims.headerCenterY);
  assert.equal(element.style.width,'180px');
  assert.equal(element.style.height,'54px');
  assert.equal(classes.get('is-header'),true);
  for(const [w,h] of [[480,270],[390,844]]){
   AwakeningHud.prototype.layout.call(hud,layout(w,h).dims);
   assert.equal(classes.get('is-header'),false);
  }
 }finally{if(previous===undefined)delete globalThis.getComputedStyle;else globalThis.getComputedStyle=previous;}
});
for(const [w,h] of [[1920,1080],[1280,720],[1024,768],[853,525],[844,390],[740,360],[640,360],[568,320],[480,270],[390,844],[360,640],[320,568],[768,1024]])
  test(`awakening layout fits ${w}×${h}, preserves the stats and leaves the tutorial reserve clear`,()=>{
    const {dims:d,elements}=layout(w,h),{statsRight,menuLeft,headerCenterY}=d,p=awakeningHudPlacement(d,{statsRight,menuLeft});
    const left=p.left??w-p.right-p.width,right=left+p.width;
    const clock=elements.get('#clock').style;
    const clockFace=parseFloat(elements.get('#clockValue').style.top)/100;
    assert.ok(Math.abs(parseFloat(clock.top)+parseFloat(clock.height)*clockFace-headerCenterY)<1e-8);
    assert.ok(parseFloat(clock.top)>=8-1e-8,'the sun stays inside the viewport');
    for(const id of ['#money','#days','#menuButton']){
      const {top,height}=elements.get(id).style;
      assert.ok(Math.abs(parseFloat(top)+parseFloat(height)/2-headerCenterY)<1e-8);
      assert.ok(parseFloat(top)+parseFloat(height)<=d.header,'the plate fits before the next row');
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
    assert.ok(parseFloat(viewport.props.get('--action-font'))<=11);
    assert.ok(parseFloat(viewport.elements.get('#clock').style.width)<=144);
    assert.ok(parseFloat(viewport.elements.get('#clockValue').style.fontSize)<=17);
    assert.ok(parseFloat(viewport.elements.get('#moneyValue').style.fontSize)<=16);
    assert.ok(parseFloat(viewport.elements.get('#dayValue').style.fontSize)<=15);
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

test('HUD counters preserve localized DOM on repeat and update a replacement HUD',()=>{
 const nodes=new Map();
 const document={getElementById:id=>nodes.get(id)};
 const fresh=()=>{for(const id of ['clockValue','moneyValue','dayValue','days'])nodes.set(id,{textContent:'',title:''});};
 fresh();
 const first={clock:'07:05',money:'163',day:15,completedNights:14};
 renderHudCounters(document,first);
 assert.equal(nodes.get('clockValue').textContent,'07:05');
 assert.equal(nodes.get('dayValue').textContent,'Día 15');
 nodes.get('dayValue').textContent='Day 15';
 nodes.get('days').title='14/100 nights survived';
 renderHudCounters(document,{...first,money:'162'});
 assert.equal(nodes.get('moneyValue').textContent,'162');
 assert.equal(nodes.get('dayValue').textContent,'Day 15');
 assert.equal(nodes.get('days').title,'14/100 nights survived');
 fresh();
 renderHudCounters(document,first);
 assert.equal(nodes.get('dayValue').textContent,'Día 15');
 renderHudCounters(document,{...first,clock:'07:06',day:16,completedNights:15});
 assert.equal(nodes.get('clockValue').textContent,'07:06');
 assert.equal(nodes.get('dayValue').textContent,'Día 16');
 assert.equal(nodes.get('days').title,'15/100 noches superadas');
});

test('awakening keeps localization and writes the meter only when the displayed charge changes',()=>{
 const attributes=new Map(),values=new Map(),classes=new Map(),visualWrites=[];
 const meter={setAttribute:(name,value)=>attributes.set('meter:'+name,value)};
 const value={set textContent(text){values.set('value',text);visualWrites.push(text);}};
 const hud={
  button:{setAttribute:(name,value)=>attributes.set(name,value)},
  element:{
   classList:{toggle:(name,on)=>classes.set(name,on)},
   style:{setProperty:(name,value)=>visualWrites.push([name,value])},
   querySelector(selector){
    if(selector==='[role="progressbar"]')return meter;
    assert.equal(selector,'.awakening-value');
    return value;
   }
  },
  stage:{classList:{toggle:(name,on)=>classes.set(name,on)}}
 };
 const state=newGame({seed:712});
 const render=(progress,options)=>{
  awakeningState(state).progress=progress;
  AwakeningHud.prototype.render.call(hud,state,options);
 };
 render(17);
 assert.equal(values.get('value'),'17 / 100');
 attributes.set('aria-label','Awakening energy: 17 of 100');
 const before=visualWrites.length;
 render(17);
 assert.equal(visualWrites.length,before);
 assert.equal(attributes.get('aria-label'),'Awakening energy: 17 of 100');
 render(17.5);
 assert.equal(visualWrites.length,before+2);
 assert.equal(attributes.get('meter:aria-valuenow'),'17');
 render(18,{selecting:true});
 assert.equal(attributes.get('meter:aria-valuenow'),'18');
 assert.equal(attributes.get('aria-pressed'),'true');
 assert.equal(classes.get('awakening-selecting'),true);
 assert.equal(values.get('value'),'18 / 100');
});
