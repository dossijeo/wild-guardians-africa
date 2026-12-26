import test from 'node:test';
import assert from 'node:assert/strict';
import {layoutHud} from '../src/ui/native-hud.js';
import {hudLayout} from '../src/ui/wild-ui/hud.js';
import {awakeningHudPlacement} from '../src/ui/awakening-hud.js';

import {createWildRenderer} from '../src/ui/wild-ui/renderer.js';
import {loadingLayout} from '../src/ui/wild-ui/loading.js';

test('Progress and instructions render without a focused control or HUD pulse',()=>{
 const ui=createWildRenderer({surface:()=>({getContext:()=>({scale(){}})})});
 const items=loadingLayout(640,{title:'Preparing',percent:42,help:'Plant',cancel:'Cancel'},()=>{});
 // Exercise actual sprite transforms independently of the rasterizer.
 for(const item of items)item.paint=()=>{};
 ui.layout(items,{width:640,height:118},new Map(),1);
 ui.draw({render(scene){
  assert.equal(scene.children.length,items.length);
  for(const [index,mesh] of scene.children.entries()){
   assert.ok(mesh.visible&&mesh.scale.x>0&&mesh.scale.y>0,items[index].kind);
   assert.ok(mesh.position.toArray().every(Number.isFinite));
   if(items[index].kind==='progress')assert.equal(mesh.scale.x,items[index].w*.42);
  }
 }},{pressed:null},0,{reduced:true,glow:1},1,true);
 ui.dispose();
});

for(const [w,h] of [[1280,800],[1024,768],[393,851],[320,568],[740,360],[640,320],[851,393]]){
 test('Wild HUD keeps player controls visible and separate at '+w+'x'+h,()=>{
  const stage={clientWidth:w,clientHeight:h,classList:{toggle(){}},style:{setProperty(){}},
   querySelector:()=>({style:{},children:Array(4)})};
  const dims=layoutHud(stage),boxes=hudLayout(dims,awakeningHudPlacement(dims,dims));
  const rects=Object.entries(boxes);
  for(const [id,b] of rects){
   assert.ok(b.x>=0&&b.y>=0&&b.x+b.w<=w+.01&&b.y+b.h<=h+.01,id+' '+JSON.stringify(b));
   for(const [other,p] of rects)if(other!==id)
    assert.ok(b.x+b.w<=p.x+.01||b.y+b.h<=p.y+.01||p.x+p.w<=b.x+.01||p.y+p.h<=b.y+.01,id+' overlaps '+other);
  }
 });
}

test('The garden uses the original sunflower board and leaves the soil free for planting',()=>{
 const art={},copy={title:'Preparando',percent:34,help:'Planta',cancel:'Cancelar'};
 for(const [w,h] of [[320,568],[393,851],[740,360],[1280,800]]){
  const items=loadingLayout(w,copy,()=>{},h);
  const panel=items.find(item=>item.image==='garden');
  assert.equal(panel.w/panel.h,3);
  assert.ok(panel.y>h/2&&panel.y+panel.h<=h);
  const cancel=items.find(item=>item.id==='cancel');
  assert.ok(cancel.y+cancel.h<panel.y&&cancel.h>=44);
  assert.equal(cancel.image,'frame');
  const images=[];
  panel.paint({drawImage(...args){images.push(args);}},panel,art);
  assert.deepEqual(images,[[art,0,0,panel.w,panel.h]]);
  for(const item of items.filter(i=>i!==cancel)){
   assert.ok(item.x>=panel.x&&item.x+item.w<=panel.x+panel.w);
   assert.ok(item.y>=panel.y&&item.y+item.h<=panel.y+panel.h);
  }
 }
});
