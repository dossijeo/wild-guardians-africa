import {loadingCopy} from '../loading-copy.js';
import {loadingWaitMessage} from '../../app/loading-recipe.js';
import {hit} from './controls.js';

export function loadingLayout(width,copy,cancel){
 const narrow=width<570;
 const w=Math.min(width-20,690),x=(width-w)/2;
 const button=narrow?102:142,bar=w-button-34;
 return [
  {kind:'plate',x,y:5,w,h:104},
  {kind:'caption',label:copy.title,x:x+12,y:12,w:bar-54,h:32},
  {kind:'caption',label:copy.percent+' %',x:x+bar-40,y:12,w:54,h:32},
  {kind:'track',x:x+12,y:49,w:bar,h:17},
  {kind:'progress',value:copy.percent/100,x:x+15,y:52,w:bar-6,h:11},
  {kind:'caption',label:copy.help,x:x+12,y:72,w:w-24,h:28},
  {id:'cancel',label:copy.cancel,action:cancel,x:x+w-button-10,y:16,w:button,h:51}
 ];
}

// Reuse the menu device for a small strip. The diorama owns pointer input
// everywhere except the cancel button. Progress comes from the game's ledger.
export function loadingStrip({canvas,renderer,ui,dispose},{locale,pointer,onCancel}){
 const controller=new AbortController(),signal=controller.signal;
 const images=new Map();
 let frame=0,pressed=null,items=[],copy,width,scale;
 canvas.id='world-loading';
 canvas.style.cssText='position:fixed;inset:auto 0 0;width:100%;height:118px;pointer-events:none;background:transparent;display:block;padding:0;z-index:100';
 canvas.setAttribute('role','button');
 renderer.setClearColor(0,0);
 function paint(){
  frame=0;
  if(!copy||signal.aborted||!canvas.clientWidth)return;
  scale=Math.min(1.25,canvas.clientWidth/360,window.innerHeight/450);
  width=canvas.clientWidth/scale;
  const h=Math.round(118*scale);
  if(canvas.clientHeight!==h)canvas.style.height=h+'px';
  if(canvas.width!==Math.floor(canvas.clientWidth*renderer.getPixelRatio())||canvas.height!==Math.floor(h*renderer.getPixelRatio()))
   renderer.setSize(canvas.clientWidth,h,false);
  items=loadingLayout(width,copy,onCancel);
  ui.layout(items,{width,height:118},images,Math.max(1,scale*renderer.getPixelRatio()));
  ui.draw(renderer,{pressed:pressed===null?null:'cancel'},0,{reduced:true,glow:1},1,true);
  canvas.setAttribute('aria-label',copy.title+' '+copy.percent+' %. '+copy.cancel);
 }
 function schedule(){if(!frame&&!signal.aborted)frame=requestAnimationFrame(paint);}
 function handle(event){
  if(!event.isPrimary||!items.length)return;
  const box=canvas.getBoundingClientRect();
  const button=hit(items,(event.clientX-box.left)*width/box.width,(event.clientY-box.top)*118/box.height);
  if(event.type==='pointerdown'){
   if(!button||event.button!==0)return;
   pressed=event.pointerId;
  }else if(pressed!==event.pointerId)return;
  else pressed=null;
  event.preventDefault();event.stopImmediatePropagation();schedule();
  if(event.type==='pointerup'&&button)onCancel();
 }
 for(const type of ['pointerdown','pointerup','pointercancel'])window.addEventListener(type,handle,{capture:true,signal});
 window.addEventListener('resize',schedule,{signal});
 canvas.addEventListener('keydown',e=>{
  if(!e.repeat&&(e.key==='Enter'||e.key===' ')){e.preventDefault();onCancel();}
 },{signal});
 return {
  element:canvas,pointer,paintFrames(){canvas.focus({preventScroll:true});schedule();},
  render(snapshot,progress,{accepting=true,plantingBlocked=false,pointer=this.pointer}={}){
   if(signal.aborted)return;
   this.pointer=pointer;
   const next=loadingCopy(snapshot,{locale,pointer,progress,plantingBlocked});
   if(!accepting)next.help='';
   if(snapshot.unchangedFor>15000&&!snapshot.ready)next.title=loadingWaitMessage(snapshot,locale).replace(/ · \d+ %$/,'');
   if(copy&&next.percent===copy.percent&&next.title===copy.title&&next.help===copy.help)return;
   copy=next;schedule();
  },
  dispose(){controller.abort();cancelAnimationFrame(frame);dispose();}
 };
}
