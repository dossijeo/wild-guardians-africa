import {lines} from './hud-art.js';
import {installWebGpuTextureBindingInitialization} from '../../rendering/webgpu-texture-binding-initialization.js';
import {WebGPURenderer} from 'three/webgpu';
import {viewport,controls} from './controls.js';
import {openLaboratory} from './labs/index.js';
import {WildCinema} from './cinema.js';
import {createJourney} from './journey.js';
import {createTotem} from './totem.js';
import {loadingStrip} from './loading.js';
import {createMenu} from './menu.js';
import {createWildRenderer,disposeWildRenderer} from './renderer.js';
import {createSanctuary} from './sanctuary.js';

// The browser host owns the canvas, media and event sources. Menu actions
// stay in the application, including save validation and the loading handoff.
export async function mountWildUI({host,assetUrl,selector,settings,actions,signal}){
 const canvas=document.createElement('canvas');
 canvas.id='wild-ui';canvas.tabIndex=0;
 canvas.style.cssText='display:block;width:100vw;height:100dvh;touch-action:none;outline:none';
 canvas.setAttribute('role','application');
 const renderer=new WebGPURenderer({canvas,antialias:false,alpha:true});
 const ui=createWildRenderer(),images=new Map(),pending=new Set();
 const life=new AbortController(),listen=(target,name,fn)=>target.addEventListener(name,fn,{signal:life.signal});
 const language=window.WildGuardiansLanguage;
 const music=new Audio();music.loop=true;music.volume=.55;
 let storage;
 try{storage=window.localStorage;}catch{}
 let viewer,background,totem,menu,view,items=[],frame=0,last=0,entered=0,dirty=true,suspended=false,pointer=null,musicOn=true;
 const journey=createJourney();
 let markDispose,firstFrame,softwareQueue,pendingFrame,transitioning=false;
 let needsLayout=true,alert='';
 function dismiss(){alert='';refresh();}
 const input=controls({change:()=>{dirty=true;},back:()=>alert?dismiss():menu.back()});
 const stopped=()=>life.signal.aborted;
 function audio(){
  if(!musicOn||suspended||document.hidden||menu?.screen==='busy'||stopped())music.pause();
  else if(music.src&&music.paused)void music.play().catch(()=>{});
 }
 function releaseMenu(){
  if(stopped())return;
  life.abort();viewer?.dispose();viewer=null;cancelAnimationFrame(frame);menu?.dispose();music.pause();music.removeAttribute('src');music.load();
  background?.dispose();background=null;totem?.dispose();totem=null;
  for(const image of images.values())image?.close();
  images.clear();
 }
 let disposed=false;
 function dispose(){
  if(disposed)return;
  disposed=true;markDispose?.();releaseMenu();ui.dispose();disposeWildRenderer(renderer);canvas.remove();
 }
 function picture(src){
  if(images.has(src)||pending.has(src))return;
  pending.add(src);
  fetch(assetUrl(src),{signal:life.signal}).then(response=>{
   if(!response.ok)throw Error('Missing selector card '+src);
   return response.blob();
  }).then(blob=>createImageBitmap(blob,{resizeWidth:640,resizeQuality:'high'})).then(image=>{
   if(stopped()){image.close();return;}
   images.set(src,image);refresh();
  }).catch(error=>{if(!stopped()){images.set(src,null);console.warn(error);}}).finally(()=>pending.delete(src));
 }
 function refresh(focus,transition=false){
  if(stopped()||suspended||!view)return;
  const quality=Math.min(window.devicePixelRatio||1,Math.sqrt(8294400/Math.max(1,canvas.clientWidth*canvas.clientHeight)),{low:1,balanced:1.5,high:actions.route?4:2}[menu.style.quality]??1.5);
  if(renderer.getPixelRatio()!==quality)renderer.setPixelRatio(quality);
  items=menu.layout(view);
  if(alert){
   const w=Math.min(490,view.width-24),x=(view.width-w)/2,y=view.height/2-90;
   items=[
    {id:'veil',kind:'plate',x,y,w,h:180},
    {id:'error-message',kind:'custom',x:x+14,y:y+8,w:w-28,h:98,label:alert,
     paint(c,i){lines(c,i.label,4,0,i.w-8,i.h,18);}},
    {id:'dismiss-error',kind:'button',label:language.translate('Cerrar'),aria:alert,x:x+30,y:y+114,w:w-60,h:50,action:dismiss}
   ];
  }
  input.set(items,focus,transition);
  for(const item of items)if(item.image)picture(item.image);
  needsLayout=true;
  const now=performance.now();
  journey.go(menu.section,now,menu.style.reduced);
  if(transition){entered=now;audio();}
  dirty=true;
 }
 function resize(){
  if(suspended)return;
  const {clientWidth:w,clientHeight:h}=canvas;
  if(!w||!h)return;
  view=viewport(w,h);
  renderer.setSize(w,h,false);refresh();
 }
 function draw(now){
  if(stopped()||suspended||document.hidden||!view)return;
  const moving=!menu.style.reduced;
  // On a software adapter, skip cosmetic ticks while the previous frame is
  // draining. Input, layout and the final frame of a journey take priority.
  if(dirty||moving&&now-last>=1000/32&&(!pendingFrame||transitioning)){
   last=now;dirty=false;
   const trip=journey.sample(now);
   transitioning=trip.moving;
   // Keep the outgoing sprites just for their dissolve. Swap layouts while
   // the scenery is unobstructed, including after an early reversal.
   if(needsLayout&&!trip.departing){
    ui.layout(items,view,images,Math.min(2,Math.max(1,view.scale*renderer.getPixelRatio())));
    needsLayout=false;
   }
   const state=input.state(),seconds=now*.001;
   const current=items.find(item=>item.id===state.focus);
   const screen=trip.moving?'transition':menu.screen;
   if(canvas.dataset.screen!==screen)canvas.dataset.screen=screen;
   if(canvas.dataset.focus!==(state.focus??''))canvas.dataset.focus=state.focus??'';
   const name=[current?.aria??current?.label??'Wild Guardians',current?.detail,current?.adjust?Math.round(current.value*100)+' %':null].filter(Boolean).join(', ');
   if(canvas.getAttribute('aria-label')!==name)canvas.setAttribute('aria-label',name);
   background.update(menu.style.reduced?0:seconds,view.width,view.height,menu.style,trip);
   const probe=firstFrame?.('background');
   if(probe==='clear')renderer.clear();
   else if(probe!=='direct')renderer.render(background.scene,background.camera);
   const omitTotem=firstFrame?.('totem')===false;
   if(!omitTotem){
    totem.draw(renderer,view,menu.style.reduced?0:seconds,menu.style,trip,state.hover??state.focus);
    firstFrame?.('totemReturned');
   }
   if(probe!=='clear'&&probe!=='background'&&probe!=='direct'){
    renderer.autoClear=false;
    try{renderer.render(background.front,background.camera);}finally{renderer.autoClear=true;}
    if(trip.opacity>0)ui.draw(renderer,state,seconds,menu.style,trip.moving?1:(now-entered)*.001,false,trip.opacity);
   }
   if(softwareQueue){
    try{
     const work=pendingFrame=softwareQueue.onSubmittedWorkDone();
     const release=()=>{if(pendingFrame===work)pendingFrame=null;};
     work.then(release,release);
    }catch{
     // Pacing is optional. Leave error reporting to the renderer.
     softwareQueue=pendingFrame=null;
    }
   }
   firstFrame?.('submitted',pendingFrame);
   if(!omitTotem)firstFrame=null;
  }
  frame=requestAnimationFrame(draw);
 }
 function resume(){
  if(stopped())return;
  cancelAnimationFrame(frame);audio();
  if(!suspended&&!document.hidden){resize();frame=requestAnimationFrame(draw);}
 }
 function external(key,detail){
  if(suspended||stopped())return;
  suspended=true;cancelAnimationFrame(frame);audio();
  const close=(home=false)=>{
   viewer=null;
   if(stopped())return;
   suspended=false;if(home)menu.back();resume();canvas.focus({preventScroll:true});
  };
  if(key==='cinema'){
   if(actions.cinema){
    void actions.cinema(detail.act).catch(e=>{console.warn(e);detail.failed();}).finally(()=>close());
    return;
   }
   viewer=new WildCinema({renderer,reduced:menu.style.reduced,exitLabel:language.getLanguage()==='es'?'Volver a la galería':'Back to gallery',
    voiceVolume:()=>settings.sfx,onError(error){console.error('Wild UI playback',error.stack??error);detail.failed();},onClosed:close});
   void viewer.play(detail.act,{manifest:detail.manifest});
  }else viewer=openLaboratory({key,landscape:background.landscape,renderer,assetUrl,language,style:menu.style,onClose:close});
 }
 // A fresh tap can skip a flight, but must never activate an unseen target.
 function skipFlight(){
  const trip=journey.sample(performance.now());
  if(!trip.moving)return false;
  journey.finish();dirty=true;
  return trip.departing||trip.opacity<.45;
 }
 function pointerEvent(e){
  if(!e.isPrimary||suspended||!view||(pointer!==null&&pointer!==e.pointerId))return;
  if(e.type==='pointerdown'){
   if(e.button!==0||skipFlight())return;
   pointer=e.pointerId;canvas.setPointerCapture(pointer);canvas.focus({preventScroll:true});audio();
  }
  if(e.type==='pointerup'&&e.pointerId!==pointer)return;
  const box=canvas.getBoundingClientRect();
  const x=(e.clientX-box.left)*view.width/box.width,y=(e.clientY-box.top)*view.height/box.height;
  input.pointer(e.type.slice(7),x,y);
  if(e.type==='pointercancel'||e.type==='pointerup')pointer=null;
 }
 function key(e){
  if(suspended||e.metaKey||e.ctrlKey||e.altKey||e.isComposing)return;
  audio();
  if(e.key!=='Escape'&&!e.repeat&&['Enter',' ','ArrowDown','ArrowUp','ArrowLeft','ArrowRight','Tab','Home','End'].includes(e.key)){
   if(skipFlight()&&(e.key==='Enter'||e.key===' ')){e.preventDefault();return;}
  }
  if(e.key.toLowerCase()==='v'&&!e.repeat)menu.zoom();
  else if(e.key.toLowerCase()==='f'&&!e.repeat){
   const result=document.fullscreenElement?document.exitFullscreen?.():host.requestFullscreen?.();
   result?.catch(()=>{});
  }else if(!input.key(e.key,e.shiftKey,e.repeat))return;
  e.preventDefault();
 }
 try{
  signal.throwIfAborted();
  await renderer.init();
  if(!renderer.backend.isWebGPUBackend)throw Error('WebGPU unavailable');
  markDispose=window.__desktopSmokeWatchUI?.(renderer.backend.device,'menu');
  firstFrame=markDispose?.firstFrame;
  const device=renderer.backend.device;
  if(device.adapterInfo?.isFallbackAdapter===true&&device.queue?.onSubmittedWorkDone)softwareQueue=device.queue;
  installWebGpuTextureBindingInitialization(renderer);
  renderer.shadowMap.enabled=true;
  signal.throwIfAborted();
  listen(signal,'abort',dispose);
  menu=(actions.menu??createMenu)({selector,storage,settings,language,refresh,reduced:matchMedia('(prefers-reduced-motion: reduce)').matches,
   actions:{...actions,open:external,music(value){musicOn=value;audio();},
    license(id){window.open(new URL('./licenses/'+id+'.txt',location.href),'_blank','noopener');}}});
  const fonts=Promise.allSettled([document.fonts.load('30px "Ga Maamli"'),document.fonts.load('700 23px Banga')]);
  const data=await fetch(assetUrl('/content/menu.json'),{signal}).then(r=>r.json());
  firstFrame?.('assets');
  const tasks=[
   createSanctuary({renderer,assetUrl,signal}),
   createTotem(assetUrl(data.totem),signal),
   ...[data.logo,'/menu/art/sanctuary-ground-v1.webp'].map(url=>fetch(assetUrl(url),{signal}).then(r=>r.blob()).then(blob=>createImageBitmap(blob)))
  ];
  const [scene,model,logo,ground]=await Promise.allSettled(tasks);
  firstFrame?.('assetsReady');
  if(stopped()){
   scene.value?.dispose();model.value?.dispose();logo.value?.close();ground.value?.close();signal.throwIfAborted();
  }
  background=scene.value;totem=model.value;images.set('logo',logo.value);
  if(ground.value){if(totem)totem.addGround(ground.value);else ground.value.close();}
  for(const result of [scene,model,logo])if(result.status==='rejected')throw result.reason;
  await fonts;signal.throwIfAborted();
  host.replaceChildren(canvas);
  resize();entered=performance.now()-300;draw(performance.now());
  listen(window,'resize',resize);listen(window,'wild-guardians:language-change',()=>refresh());
  listen(document,'visibilitychange',resume);
  listen(canvas,'keydown',key);
  for(const type of ['pointermove','pointerdown','pointerup','pointercancel'])listen(canvas,type,pointerEvent);
  listen(canvas,'pointerleave',()=>{if(pointer===null)input.pointer('cancel');});
  canvas.focus({preventScroll:true});
  if(data.music){music.src=assetUrl(data.music);audio();}
  return {dispose,cinema:WildCinema,alert(message){alert=message;refresh('dismiss-error');},newGame(){menu.open('new');},loading(options){
   // WebView2 can install the smoke observer after renderer.init().
   markDispose??=window.__desktopSmokeWatchUI?.(renderer.backend.device,'menu');
   releaseMenu();
   return loadingStrip({canvas,renderer,ui,dispose},options);
  }};
 }catch(error){dispose();throw error;}
}

// Direct checkpoint recovery bypasses the menu, but still uses the same HUD.
export async function createLoadingView(){
 const canvas=document.createElement('canvas'),renderer=new WebGPURenderer({canvas,antialias:false,alpha:true});
 const ui=createWildRenderer();
 canvas.tabIndex=0;
 let markDispose;
 const dispose=()=>{markDispose?.();ui.dispose();disposeWildRenderer(renderer);canvas.remove();};
 try{
  await renderer.init();
  if(!renderer.backend.isWebGPUBackend)throw Error('WebGPU unavailable');
  markDispose=window.__desktopSmokeWatchUI?.(renderer.backend.device,'checkpoint');
  installWebGpuTextureBindingInitialization(renderer);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,1.5));
  return {dispose,cinema:WildCinema,loading:options=>loadingStrip({canvas,renderer,ui,dispose},options)};
 }catch(error){dispose();throw error;}
}
