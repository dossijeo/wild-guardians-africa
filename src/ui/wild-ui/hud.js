import {ASSETS} from '../native-hud.js';
import {assetUrl} from '../../rendering/asset-url.js';
import {paintHud} from './hud-art.js';

// One set of logical rectangles drives rendering, tutorial anchors and input.
export function hudLayout(dims,placement,safe=0){
 const {w,short,actionTop,actionHeight,actionGap,aw,boxes}=dims;
 const rects={...boxes};
 const right=Math.max(safe+8,short&&w<=600?18:12);
 ['home','build','grow','magic'].forEach((id,i)=>{
  rects[id]={x:w-right-aw,y:actionTop+i*(actionHeight+actionGap),w:aw,h:actionHeight};
 });
 rects.energy={x:placement.left??(w-safe-placement.right-placement.width),y:placement.top,w:placement.width,h:placement.height};
 return rects;
}

export function mountHud({canvas,renderer,ui,dispose},{stage,awakening,dims}){
 const controller=new AbortController(),{signal}=controller;
 const images=new Map(),nodes=new Map(),style={reduced:true,glow:.55};
 const $=selector=>stage.querySelector(selector);
 const hud=$('#hud'),notices=$('#notices'),banner=$('#placementBanner');
 let geometry,items=[],frame=0,pointer=null,hover=null,pressed=null,pulse=null;
 canvas.id='wild-hud';canvas.removeAttribute('tabindex');
 canvas.setAttribute('role','group');canvas.setAttribute('aria-label','Wild Guardians');
 canvas.style.cssText='position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:16';
 // Native fallback content remains keyboard and screen-reader accessible.
 // On screen, only the WebGPU sprites are drawn.
 canvas.append(hud,notices,banner);
 stage.append(canvas);
 function invalidate(){
  if(!frame&&!signal.aborted)frame=requestAnimationFrame(draw);
 }
 function load(key){
  if(images.has(key))return;
  images.set(key,null);
  const image=new Image();
  image.onload=()=>{if(!signal.aborted){images.set(key,image);invalidate();}};
  image.src=assetUrl(ASSETS[key].src);
 }
 function layout(next){
  dims=next;
  geometry=hudLayout(dims,awakening.placement,parseFloat(getComputedStyle(stage).getPropertyValue('--safe-right'))||0);
  renderer.setSize(dims.w,dims.h,false);
  invalidate();
 }
 function put(id,kind,box,extra={},node=null){
  const item={id,kind,...box,...extra};
  if(kind!=='progress'&&kind!=='button')item.paint=paintHud;
  if(item.image)load(item.image);
  if(node){
   nodes.set(node,item);
   item.node=node;item.disabled=!!node.disabled;item.action=()=>node.click();
   item.primary=kind!=='button';
  }
  items.push(item);
 }
 function noticeTop(){return dims.header+(awakening.placement.noticeOffset||0)+10;}
 function messages(){
  const {w,h,aw}=dims;
  let y=noticeTop();
  if(!banner.hidden){
   const buttons=[...banner.querySelectorAll('button')],label=[...banner.querySelectorAll('b,.command-feedback')].map(e=>e.textContent).join(' · ');
   const bw=Math.min(490,w-aw-36),x=Math.max(9,(w-aw-bw)/2),bh=Math.max(46,Math.ceil(label.length*8/(bw-26))*18+22);
   put('banner','message',{x,y,w:bw,h:bh},{label});
   const step=Math.min(132,bw/buttons.length);
   buttons.forEach((b,i)=>put('banner-'+i,'button',{x:x+bw-step*(buttons.length-i),y:y+bh+3,w:step-3,h:44},{label:b.textContent},b));
   y+=bh+54;
  }
  const width=Math.min(278,w-aw-39);
  for(const card of notices.children){
   const button=card.querySelector('[data-notice]'),id='notice-'+button.dataset.notice;
   const label=card.querySelector('strong').textContent,detail=card.querySelector('small').textContent;
   const height=Math.max(63,39+Math.ceil(detail.length*6.9/(width-90))*15);
   if(y+height>h-8)break;
   const image=card.querySelector('img'),art=Object.keys(ASSETS).find(k=>ASSETS[k].src===image.getAttribute('src'))??'event11';
   put(id,'notice',{x:12,y,w:width,h:height},{label,detail,image:art,danger:card.classList.contains('urgent')},button);
   put(id+'-close','dismiss',{x:width-32,y:y+height/2-22,w:44,h:44},{},card.querySelector('[data-dismiss-notice]'));
   const value=Number.parseFloat(card.querySelector('.life').style.transform.slice(7));
   put(id+'-life','progress',{x:60,y:y+height-7,w:width-92,h:3},{value:Number.isFinite(value)?value:1});
   y+=height+6;
  }
 }
 function draw(now){
  frame=0;if(!geometry||signal.aborted||document.hidden)return;
  items=[];nodes.clear();
  const {w,h,portrait}=dims;
  for(const key of ['clock','money','days']){
   const box=geometry[key],clock=key==='clock',day=key==='days';
   put(key,'art',box,{image:key});
   const size=Math.min(clock?24:day?19:22,box.w*.17);
   put(key+'-label','ink',{x:box.x+box.w*(clock?.28:.407),y:box.y+box.h*(clock?.77:.51)-size/2,
    w:box.w*(clock?.46:day?.52:.49),h:size},{label:$('#'+(day?'day':key)+'Value').textContent});
  }
  put('menu','art',geometry.menu,{image:'menu'},$('#menuButton'));
  for(const button of hud.querySelectorAll('[data-menu]')){
   const id=button.dataset.menu,box=geometry[id];
   put(id,'art',box,{image:id+(portrait?'_portrait':'_landscape')},button);
   const size=portrait?Math.min(18,box.w*.214):Math.min(17,box.w*.136);
   put(id+'-label','ink',{x:box.x+box.w*(portrait?.07:.405),y:box.y+box.h*(portrait?.636:.55)-size/2,
    w:box.w*(portrait?.86:.483),h:size},{label:button.textContent.trim()});
  }
  const energy=awakening.presentation;
  if(energy){
   const value=Math.floor(energy.progress);
   put('energy','energy',geometry.energy,{keepBright:true,chosen:energy.available||energy.selecting,
    image:'magic_icon',label:awakening.element.querySelector('.awakening-caption').textContent,
    detail:value+' / 100',value:value/100,variant:portrait?'portrait':'wide'},awakening.button);
  }
  messages();
  const focus=nodes.get(document.activeElement);
  if(focus&&document.activeElement.matches(':focus-visible')){
   put('focus','focus',{x:focus.x-2,y:focus.y-2,w:focus.w+4,h:focus.h+4});
  }
  if(pulse&&now>=pulse.end)pulse=null;
  ui.layout(items,{width:w,height:h},images,renderer.getPixelRatio());
  ui.draw(renderer,{hover,pressed,focus:focus?.id,pulse:pulse?.id,strength:.065},now/1000,style,1,true);
 }
 function rect(node){
  const box=nodes.get(node)??geometry?.[node?.id==='awakeningHud'?'energy':node?.id];
  return box?new DOMRect(box.x,box.y,box.w,box.h):null;
 }
 function point(e){
  if(canvas.inert||stage.inert||stage.getAttribute('aria-busy')==='true')return;
  return items.findLast(b=>b.action&&e.clientX>=b.x&&e.clientX<b.x+b.w&&e.clientY>=b.y&&e.clientY<b.y+b.h);
 }
 function route(event){
  const type=event.type;
  if(pointer!==null&&pointer!==event.pointerId)return;
  if(pointer===null&&event.target.id!=='world')return;
  const item=point(event);
  if(type==='pointermove'&&pointer===null){
   if(event.buttons)return;
   const id=item?.disabled?null:item?.id;
   if(id!==hover){hover=id;event.target.style.cursor=hover?'pointer':'';invalidate();}
   return;
  }
  if(type==='pointerdown'){
   if(!item||event.button!==0||pointer!==null)return;
   pointer=event.pointerId;pressed=item.id;stage.setPointerCapture?.(pointer);
  }else if(pointer===null)return;
  event.preventDefault();event.stopPropagation();invalidate();
  if(type==='pointerup'||type==='pointercancel'||type==='lostpointercapture'){
   const activate=type==='pointerup'&&pressed===item?.id&&!item.disabled;
   pressed=pointer=null;hover=null;
   if(activate&&item.node.isConnected&&!item.node.disabled)item.action();
  }
 }
 for(const type of ['pointerdown','pointermove','pointerup','pointercancel','lostpointercapture'])
  stage.addEventListener(type,route,{signal,capture:true});
 for(const type of ['focusin','focusout'])canvas.addEventListener(type,invalidate,{signal});
 document.addEventListener('visibilitychange',invalidate,{signal});
 const changes=new MutationObserver(invalidate);
 changes.observe(canvas,{subtree:true,characterData:true,childList:true,attributes:true,attributeFilter:['hidden','disabled','aria-valuenow','aria-pressed']});
 layout(dims);
 return {layout,rect,noticeTop,invalidate,
  pulse(node,duration){
   const item=nodes.get(node);
   if(!item)return;
   pulse={id:item.id,end:performance.now()+duration*.5};invalidate();
   setTimeout(invalidate,duration*.5+1);
  },
  dispose(){
   changes.disconnect();controller.abort();cancelAnimationFrame(frame);
   images.clear();dispose();
  }};
}
