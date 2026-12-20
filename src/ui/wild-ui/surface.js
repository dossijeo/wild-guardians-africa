import {controls,viewport,hit} from './controls.js';
import {createWildRenderer} from './renderer.js';

// A temporary Wild UI screen shares the menu canvas and GPU device. In a
// campaign the owner supplies a separate canvas above the worker's world.
export function createSurface(renderer,{style,layout,back,draw,key,gesture}){
 const canvas=renderer.domElement,life=new AbortController(),ui=createWildRenderer();
 const options={signal:life.signal,capture:true};
 const input=controls({change:invalidate,back}),images=new Map();
 let view,items=[],pointer=null,drag=null,dirty=true;
 function invalidate(){dirty=true;}
 function refresh(focus,reset=false){
  if(life.signal.aborted)return;
  items=layout(view);
  input.set(items,focus,reset);
  ui.layout(items,view,images,Math.min(2,Math.max(1,view.scale*renderer.getPixelRatio())));
  invalidate();
 }
 function resize(){
  const {clientWidth:w,clientHeight:h}=canvas;
  if(!w||!h)return;
  renderer.setSize(w,h,false);view=viewport(w,h);refresh();
 }
 function render(seconds=0,force=false){
  if(!view||life.signal.aborted||(!force&&!dirty))return;
  dirty=false;
  const state=input.state(),active=items.find(i=>i.id===state.focus);
  const name=[active?.aria??active?.label,active?.detail,active?.adjust?Math.round(active.value*100)+' %':null].filter(Boolean).join(', ');
  if(canvas.getAttribute('aria-label')!==name)canvas.setAttribute('aria-label',name);
  draw(view);
  ui.draw(renderer,state,seconds,style,1);
 }
 function point(e){
  const box=canvas.getBoundingClientRect();
  return {x:(e.clientX-box.left)*view.width/box.width,y:(e.clientY-box.top)*view.height/box.height};
 }
 function route(e){
  if(!view)return;
  const {x,y}=point(e),type=e.type.slice(7);
  if(e.pointerId===drag){
   if(type==='up'||type==='cancel')drag=null;
   gesture(type,x,y,e);e.stopImmediatePropagation();return;
  }
  if(type==='down'&&pointer===null&&drag===null){
   canvas.focus({preventScroll:true});
   if(!hit(items,x,y)){
    if(gesture?.(type,x,y,e)){
     drag=e.pointerId;canvas.setPointerCapture(drag);e.stopImmediatePropagation();
    }
    return;
   }
   if(e.button!==0)return;
   pointer=e.pointerId;canvas.setPointerCapture(pointer);
  }
  if(pointer!==e.pointerId){
   if(pointer===null&&type==='move'&&!e.buttons)input.pointer(type,x,y);
   if(gesture&&type!=='down')gesture(type,x,y,e);
   return;
  }
  e.stopImmediatePropagation();
  if(type==='up'||type==='cancel')pointer=null;
  input.pointer(type,x,y);
 }
 for(const type of ['pointermove','pointerdown','pointercancel','pointerup'])canvas.addEventListener(type,route,options);
 canvas.addEventListener('keydown',e=>{
  if(e.isComposing)return;
  if(key?.(e)||(!e.ctrlKey&&!e.metaKey&&!e.altKey&&input.key(e.key,e.shiftKey,e.repeat))){
   e.preventDefault();e.stopImmediatePropagation();
  }
 },options);
 window.addEventListener('resize',resize,options);
 document.addEventListener('visibilitychange',invalidate,options);
 canvas.focus({preventScroll:true});
 resize();
 return {refresh,render,resize,get view(){return view;},dispose(){life.abort();ui.dispose();}};
}
