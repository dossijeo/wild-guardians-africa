import {loadingCopy} from '../loading-copy.js';
import {loadingWaitMessage} from '../../app/loading-recipe.js';
import {hit} from './controls.js';
import {mountHud} from './hud.js';

import {drawLoadingFrame} from '../loading-frame.js';
import {panel,gradient,text,ivory,gold,ink} from './skin.js';

// Borrow the original artwork. The frame and button are retained sprites,
// independent of the progress fill and the changing percentage.
function paintLoad(c,{kind,w,h,label},image){
 if(kind==='garden'){
  if(image)c.drawImage(image,0,0,w,h);
  else{
   c.translate(0,h*.36);
   panel(c,w,h*.36,0,gradient(c,0,h*.36,['#945427','#542d18']));
   c.translate(w*.15,h*.36);panel(c,w*.7,h*.24,0,'#ffdea2');
  }
 }else if(kind==='cancel'){
  panel(c,w,h,4,gradient(c,0,h,['#9b683c','#55321c']));
  if(image)drawLoadingFrame(c,w,h,image);
  c.shadowColor=ink;c.shadowBlur=3;c.shadowOffsetY=1;
  text(c,label,w/2,h*.51,h*.31,ivory,w*.66);
 }else{
  const help=kind==='hint',number=kind==='percentage';
  if(!help){c.shadowColor=ink;c.shadowBlur=2;c.shadowOffsetY=1;}
  text(c,label,number?w:help?w/2:0,h*.52,h*.72,help?ink:number?gold:ivory,w,number?'right':help?'center':'left');
 }
}

export function loadingLayout(width,copy,cancel,height=720){
 const portrait=height>=width,short=height<480;
 const w=Math.min(760,width-20,portrait?width:Math.max(374,width*.55),height*1.24);
 const h=w/3,x=(width-w)/2,y=height-h-(short?4:8);
 const track=Math.max(4,h*.027),heading=h*.15;
 return [
  {kind:'garden',paint:paintLoad,image:'garden',x,y,w,h},
  {kind:'heading',paint:paintLoad,label:copy.title,x:x+w*.111,y:y+h*.468,w:w*.62,h:heading},
  {kind:'percentage',paint:paintLoad,label:copy.percent+' %',x:x+w*.747,y:y+h*.468,w:w*.142,h:heading},
  {kind:'track',x:x+w*.111,y:y+h*.647-1,w:w*.778,h:track+2},
  {kind:'progress',value:copy.percent/100,x:x+w*.111+1,y:y+h*.647,w:w*.778-2,h:track},
  {kind:'hint',paint:paintLoad,label:copy.help,x:x+w*.197,y:y+h*.762,w:w*.606,h:h*.166},
  {id:'cancel',kind:'cancel',paint:paintLoad,image:'frame',label:copy.cancel,action:cancel,
   x:12,y:12,w:short||portrait?126:150,h:short||portrait?48:56}
 ];
}

// Reuse the menu device. Only the framed cancel button intercepts input.
export function loadingStrip({canvas,renderer,ui,dispose},{locale,pointer,onCancel,frameImages}){
 const controller=new AbortController(),signal=controller.signal;
 const images=new Map();
 let frame=0,pressed=null,items=[],copy,width,height;
 canvas.id='world-loading';delete canvas.dataset.screen;delete canvas.dataset.focus;
 canvas.style.cssText='position:fixed;inset:0;width:100%;height:100%;pointer-events:none;background:transparent;display:block;padding:0;outline:none;z-index:100';
 canvas.setAttribute('role','button');
 renderer.setClearColor(0,0);
 function paint(){
  frame=0;
  if(!copy||signal.aborted||!canvas.clientWidth)return;
  width=canvas.clientWidth;height=canvas.clientHeight;
  const ratio=renderer.getPixelRatio();
  if(canvas.width!==Math.floor(width*ratio)||canvas.height!==Math.floor(height*ratio))
   renderer.setSize(width,height,false);
  items=loadingLayout(width,copy,onCancel,height);
  ui.layout(items,{width,height},images,ratio);
  ui.draw(renderer,{focus:canvas.matches(':focus-visible')?'cancel':null,pressed:pressed===null?null:'cancel'},0,{reduced:true,glow:1},1,true);
  canvas.setAttribute('aria-label',copy.title+' '+copy.percent+' %. '+copy.cancel);
 }
 function schedule(){if(!frame&&!signal.aborted)frame=requestAnimationFrame(paint);}
 Promise.resolve(frameImages).then(art=>{
  if(!art||signal.aborted)return;
  images.set('garden',art.loading_ornament);images.set('frame',art);schedule();
 });
 function handle(event){
  if(!event.isPrimary||!items.length)return;
  const box=canvas.getBoundingClientRect();
  const button=hit(items,(event.clientX-box.left)*width/box.width,(event.clientY-box.top)*height/box.height);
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
  toHud(options){
   controller.abort();cancelAnimationFrame(frame);
   return mountHud({canvas,renderer,ui,dispose,frameImages},options);
  },
  dispose(){controller.abort();cancelAnimationFrame(frame);dispose();}
 };
}
