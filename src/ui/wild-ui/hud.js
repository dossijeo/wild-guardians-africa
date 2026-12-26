import {ASSETS} from '../native-hud.js';
import {assetUrl} from '../../rendering/asset-url.js';
import {paintHud} from './hud-art.js';

import {nextFocus} from './controls.js';
import {translate} from './sheets.js';
import {awakeningHudPlacement} from '../awakening-hud.js';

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

const actions={home:'Volver',build:'Construir',grow:'Cultivar',magic:'Magia'};
const shortcuts={'1':'home','2':'build','3':'grow','4':'magic','5':'energy',h:'home',p:'menu'};
const inside=(b,x,y)=>x>=b.x&&x<b.x+b.w&&y>=b.y&&y<b.y+b.h;
const dim=(c,{w,h})=>{c.fillStyle='#160b07ad';c.fillRect(0,0,w,h);};

export function mountHud({canvas,renderer,ui,dispose,frameImages},{stage,dims,onAction,run,enabled}){
 const controller=new AbortController(),{signal}=controller;
 const images=new Map([['hud-frame',null]]),layers=new Map(),style={reduced:true,glow:.55};
 let geometry,placement,items=[],frame=0,pointer=null,hover=null,pressed=null,pulse=null;
 let screen='',paintSheet=null,modal=false,focus=null,previous=null,keyboard=false,start=0;
 let status={},feedback={},visible=[],bounds=new Map(),controls='';
 canvas.id='wild-hud';canvas.dataset.saved='0';canvas.tabIndex=0;
 canvas.setAttribute('role','application');
 canvas.style.cssText='position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:16;outline:none';
 stage.append(canvas);
 let queued=false;
 function invalidate(){
  if(signal.aborted)return;
  // A minimized desktop window gets no animation frames. Keep keyboard
  // navigation and confirmed save feedback live without submitting a frame.
  if(document.hidden){
   if(!queued)queueMicrotask(()=>{queued=false;if(document.hidden)draw(performance.now());});
   queued=true;
  }else if(!frame)frame=requestAnimationFrame(now=>{frame=0;draw(now);});
 }
 if(frameImages)Promise.resolve(frameImages).then(art=>{
  if(art&&!signal.aborted){images.set('hud-frame',art);invalidate();}
 });
 function load(key){
  if(images.has(key))return;
  images.set(key,null);
  const image=new Image();
  image.onload=()=>{if(!signal.aborted){images.set(key,image);invalidate();}};
  image.src=ASSETS[key]?.src??(key.startsWith('data:')?key:assetUrl(key));
 }
 function layout(next){
  dims=next;
  placement=awakeningHudPlacement(dims,dims);
  geometry=hudLayout(dims,placement);
  renderer.setSize(dims.w,dims.h,false);
  invalidate();
 }
 function put(item){
  if(item.w<=0||item.h<=0)return;
  if(['art','message','energy','notice','ink','dismiss','focus'].includes(item.kind))item.paint??=paintHud;
  if(item.image)load(item.image);
  if(item.action&&item.kind!=='button')item.primary??=true;
  items.push(item);bounds.set(item.id,item);
 }
 function noticeTop(){return dims.header+(placement.noticeOffset||0)+10;}
 function banner(){
  const {w,h,aw}=dims,{label,message,onCancel,onDismiss,confirmation}=feedback;
  if(!message&&!label)return;
  const over=!!screen,buttons=[];
  if(!over&&confirmation)buttons.push({id:'bless',...confirmation,action:confirmation.onConfirm});
  buttons.push({id:'dismiss-banner',label:translate(label&&!over?'Cancelar':'Cerrar'),action:label&&!over?onCancel:onDismiss});
  if(over&&!message)return;
  const copy=[!over&&label,message].filter(Boolean).map(translate).join(' · ');
  const width=Math.min(490,w-(over?16:aw+32)),x=over?(w-width)/2:10;
  const bh=Math.min(h*.45,Math.max(52,Math.ceil(copy.length*8/(width-22))*18+22)),y=over?8:noticeTop();
  put({id:'banner',kind:'message',x,y,w:width,h:bh,label:copy,block:true});
  const step=Math.min(132,width/buttons.length);
  buttons.forEach((b,i)=>put({...b,kind:'button',x:x+width-step*(buttons.length-i),y:y+bh+3,w:step-3,h:44}));
 }
 function basic(){
  const {portrait}=dims;
  for(const key of ['clock','money','days']){
   const box=geometry[key],clock=key==='clock',day=key==='days';
   put({id:key,kind:'art',...box,image:key});
   const size=Math.min(clock?24:day?19:22,box.w*.17);
   put({id:key+'-label',kind:'ink',x:box.x+box.w*(clock?.28:.407),y:box.y+box.h*(clock?.77:.51)-size/2,
    w:box.w*(clock?.46:day?.52:.49),h:size,label:day?translate('Día '+status.day):status[key]});
  }
  put({id:'menu',kind:'art',...geometry.menu,image:'menu',aria:translate('Menú'),action:()=>onAction('menu')});
  for(const [id,label] of Object.entries(actions)){
   const box=geometry[id];
   put({id,kind:'art',...box,image:id+(portrait?'_portrait':'_landscape'),aria:translate(label),disabled:id==='magic'&&status.noMagic,action:()=>onAction(id)});
   const size=portrait?Math.min(18,box.w*.214):Math.min(17,box.w*.136);
   put({id:id+'-label',kind:'ink',x:box.x+box.w*(portrait?.07:.405),y:box.y+box.h*(portrait?.636:.55)-size/2,
    w:box.w*(portrait?.86:.483),h:size,label:translate(label)});
  }
  const energy=status.energy;
  if(energy){
   const value=Math.floor(energy.progress);
   put({id:'energy',kind:'energy',...geometry.energy,keepBright:true,chosen:energy.available||energy.selecting,
    image:'magic_icon',label:translate('Despertar'),aria:translate(energy.title??energy.label),disabled:energy.disabled,action:()=>onAction('energy'),
    detail:value+' / 100',value:value/100,variant:portrait?'portrait':'wide'});
  }
  if(status.reopen)put({id:'reopen-dialog',kind:'button',x:10,y:noticeTop(),w:200,h:48,label:translate('Resultado · Abrir'),action:status.reopen});
  if(status.waiting)put({id:'waiting',kind:'message',x:dims.w/2-94,y:dims.h/2-28,w:188,h:56,label:translate('Cargando…')});
 }
 function draw(now){
  if(!geometry||signal.aborted)return;
  items=[];bounds=new Map();
  const {w,h}=dims,ctx={...dims,put,now};
  if(status.day)basic();
  for(const [id,drawLayer] of layers)if(!['guardian','hand'].includes(id))drawLayer(ctx);
  let first=0;
  if(!screen)layers.get('guardian')?.(ctx);
  if(screen){
   if(modal)first=items.length;
   if(modal)put({id:'dim',kind:'veil',x:0,y:0,w,h,paint:dim,block:true});
   const start=items.length;
   paintSheet(ctx);
   if(!focus)focus=items.slice(start).find(i=>i.action&&!i.disabled&&i.id!=='close')?.id;
  }
  if(!modal)layers.get('hand')?.(ctx);
  const saved=bounds.get('juice-saved');
  if(saved)items.push(...items.splice(items.indexOf(saved),1));
  banner();
  visible=items.slice(Math.max(first,0)).filter(i=>i.action&&!i.disabled);
  const focused=visible.find(i=>i.id===focus)??(screen||keyboard?visible[0]:null);
  focus=focused?.id;
  if(keyboard&&focused)put({id:'focus',kind:'focus',x:focused.x-2,y:focused.y-2,w:focused.w+4,h:focused.h+4});
  if(pulse&&now>=pulse.end)pulse=null;
  if(!document.hidden){
   ui.layout(items,{width:w,height:h},images,renderer.getPixelRatio());
   ui.draw(renderer,{hover,pressed,focus:keyboard?focus:null,pulse:pulse?.id,strength:.065},now/1000,style,1,true);
  }
  // Expose the projected control map, never a way to invoke a game command.
  const next=JSON.stringify(visible.map(i=>[i.id,Math.round(i.x+i.w/2),Math.round(i.y+i.h/2)]));
  if(controls!==next)canvas.dataset.controls=controls=next;
  if(canvas.dataset.screen!==(screen||'game'))canvas.dataset.screen=screen||'game';
  if(canvas.dataset.focus!==(focus??''))canvas.dataset.focus=focus??'';
  if(screen==='hiring'||screen==='additional'){
   const crew=JSON.stringify(items.filter(i=>i.id.startsWith('crew-count-')).map(i=>i.value));
   if(canvas.dataset.crew!==crew)canvas.dataset.crew=crew;
  }else if(canvas.dataset.crew)delete canvas.dataset.crew;
  const aria=[!screen&&status.clock,!screen&&status.money,!screen&&bounds.get('days-label')?.label,!screen&&bounds.get('energy')?.aria,bounds.get('guardian-message')?.label,bounds.get('hiring-header')?.title,bounds.get('sheet-title')?.label,bounds.get('sheet-body')?.label,focused?.aria??focused?.label,focused?.detail,bounds.get('banner')?.label].filter(Boolean).join('. ')||'Wild Guardians';
  if(canvas.getAttribute('aria-label')!==aria)canvas.setAttribute('aria-label',aria);
 }
 function rect(id){
  const box=bounds.get(id)??geometry?.[id]??(id==='crop'&&items.find(i=>i.id.startsWith('crop-')));
  return box?new DOMRect(box.x,box.y,box.w,box.h):null;
 }
 function point(e){
  return items.findLast(b=>(b.action||b.block)&&inside(b,e.clientX,e.clientY));
 }
 function active(){return !signal.aborted&&!stage.inert&&stage.getAttribute('aria-busy')!=='true'&&enabled();}
 function adjust(item,event){
  if(!item.adjust)return;
  const amount=Math.max(0,Math.min(1,((event.clientX-item.x)/item.w-.49)/.43));
  run(()=>item.adjust(amount));invalidate();
 }
 function route(event){
  const type=event.type;
  if(pointer!==null&&pointer!==event.pointerId)return;
  if(pointer===null&&(event.target.id!=='world'||!active()))return;
  const item=point(event);
  if(type==='pointermove'&&pointer===null){
   if(event.buttons)return;
   const id=visible.includes(item)?item.id:null;
   if(id!==hover){hover=id;event.target.style.cursor=hover?'pointer':'';invalidate();}
   return;
  }
  if(type==='pointerdown'){
   if(!(item||modal)||event.button!==0||pointer!==null)return;
   pointer=event.pointerId;pressed=item?.id;start=event.timeStamp;keyboard=false;
   stage.setPointerCapture?.(pointer);canvas.focus({preventScroll:true});
   if(visible.includes(item)){focus=item.id;adjust(item,event);}
  }else if(pointer===null)return;
  event.preventDefault();event.stopPropagation();invalidate();
  if(type==='pointermove'){
   const slider=visible.find(i=>i.id===pressed);
   if(slider)adjust(slider,event);
  }else if(type!=='pointerdown'){
   const activate=type==='pointerup'&&pressed===item?.id&&visible.includes(item)&&active()&&!item.adjust;
   pressed=pointer=null;hover=null;
   if(activate)run(()=>item.action(event.isTrusted?Math.max(0,event.timeStamp-start)/1000:null));
  }
 }
 function key(event){
  if(!active()||event.defaultPrevented||event.ctrlKey||event.metaKey||event.altKey||event.isComposing||event.target?.isContentEditable)return;
  const k=event.key,selected=visible.find(i=>i.id===focus);
  if(selected?.key?.(event)){invalidate();}
  else if(['Tab','Home','End','ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(k)){
   if(selected?.adjust&&['ArrowLeft','ArrowRight'].includes(k))run(()=>selected.adjust(Math.min(1,Math.max(0,selected.value+(k==='ArrowLeft'?-.05:.05)))));
   else focus=nextFocus(visible,focus,k,event.shiftKey)?.id;
  }else{
   const item=k==='Enter'||k===' '?selected:!modal&&visible.find(i=>i.id===shortcuts[k.toLowerCase()]&&i.action&&!i.disabled);
   if(!item||event.repeat)return;
   focus=item.id;run(()=>item.action(null));
  }
  keyboard=true;hover=null;event.preventDefault();event.stopPropagation();invalidate();
 }
 for(const type of ['pointerdown','pointermove','pointerup','pointercancel','lostpointercapture'])
  stage.addEventListener(type,route,{signal,capture:true});
 stage.addEventListener('wheel',e=>{if(active()&&(modal||point(e))){e.preventDefault();e.stopPropagation();}},{capture:true,passive:false,signal});
 window.addEventListener('keydown',key,{signal,capture:true});
 document.addEventListener('visibilitychange',invalidate,{signal});
 layout(dims);
 return {layout,rect,noticeTop,invalidate,
  get screen(){return screen;},
  get placement(){return placement;},
  layer(id,drawLayer){layers.set(id,drawLayer);invalidate();return ()=>{if(layers.get(id)===drawLayer)layers.delete(id);invalidate();};},
  show(id,drawLayer,blocking=false,initial){
   if(!screen)previous=focus;
   paintSheet=drawLayer;screen=id;modal=blocking;focus=initial;hover=null;visible=[];invalidate();
  },
  close(){if(!screen)return;paintSheet=null;screen='';modal=false;focus=previous;visible=[];invalidate();},
  hasNotices(){return status.hasNotices;},
  saved(){canvas.dataset.saved=String(Number(canvas.dataset.saved??0)+1);invalidate();},
  update(data){
   for(const name of ['clock','money','day'])if(status[name]!==data[name])canvas.dataset[name]=data[name];
   status=data;invalidate();
  },
  feedback(data){feedback=data;invalidate();},
  pulse(id,duration){
   pulse={id,end:performance.now()+duration*.5};invalidate();
   setTimeout(invalidate,duration*.5+1);
  },
  dispose(){
   controller.abort();cancelAnimationFrame(frame);
   layers.clear();images.clear();dispose();
  }};
}
