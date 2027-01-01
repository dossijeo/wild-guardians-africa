import {gardenPass} from './garden-pass.mjs';

// Canvas draws the atlas commands emitted by LoadingGarden::draw. All positions,
// copy, input hit tests, animation and timing come from the C++ component.
export function garden({module,device,english,sound,cancel,viewport,clock,progress=()=>0}) {
  const box=document.createElement('section'), scene=document.createElement('canvas');
  const panel=document.createElement('canvas'), ctx=panel.getContext('2d');
  box.id='loading-garden';
  box.style.cssText='position:fixed;inset:0;background:#101b32;overflow:hidden';
  panel.style.cssText='position:absolute;inset:0';
  panel.tabIndex=0;
  panel.setAttribute('aria-label',english?'Loading garden. Escape to cancel':'Jardín de carga. Escape para cancelar');
  box.append(scene,panel);
  document.body.append(box);
  panel.focus({preventScroll:true});
  const controller=new AbortController(), {signal}=controller;
  const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
  const touch=matchMedia('(pointer:coarse)').matches;
  const images={}, ambience=new Audio(), effect=new Audio();
  let resolve, ready=false, frame, last, pointer, previous, time, visible=false;
  const done=new Promise(r=>resolve=r);
  function close(){
    if(signal.aborted)return;
    controller.abort();cancelAnimationFrame(frame);
    for(const audio of [ambience,effect]){
      audio.pause();audio.removeAttribute('src');audio.load();
    }
    box.remove();
    resolve();
  }
  function abort(){
    if(!signal.aborted){ close();cancel(); }
  }
  function key(e){
    if(e.repeat)return;
    if(e.key==='Escape'){ e.preventDefault();abort(); }
    else if(visible && (e.key==='Enter'||e.key===' ')){
      e.preventDefault();module._wildGardenInput(4,0,0,0);
    }
  }
  panel.addEventListener('keydown',key,{signal});
  const reset=()=>{
    pointer=undefined;
    module._wildGardenInput(0,0,0,0);
  };
  window.addEventListener('blur',reset,{signal});
  panel.addEventListener('pointercancel',reset,{signal});
  function input(e){
    const down=e.type==='pointerdown';
    if(e.button!==0||!e.isPrimary||(!down&&pointer!==e.pointerId))return;
    if(down){pointer=e.pointerId;panel.setPointerCapture(pointer);}
    else pointer=undefined;
    const box=panel.getBoundingClientRect();
    const result=module._wildGardenInput(down?1:2,(e.clientX-box.left)/box.width,(e.clientY-box.top)/box.height,+(e.pointerType==='touch'));
    if(result<0)abort();
    if(result>0&&sound){effect.currentTime=0;void effect.play().catch(()=>{});}
  }
  for(const name of ['pointerdown','pointerup'])panel.addEventListener(name,input,{signal});
  function overlay(transition){
    panel.style.opacity=String(Math.max(0,1-transition/.35));
    const commands=module.UTF8ToString(module._wildGardenOverlay());
    if(commands===previous)return;
    previous=commands;
    const [w,h,rows]=JSON.parse(commands);
    ctx.setTransform(panel.width/w,0,0,panel.height/h,0,0);
    ctx.clearRect(0,0,w,h);
    ctx.textAlign='center';ctx.textBaseline='middle';
    for(const [id,x,y,width,height,color,label,bold] of rows){
      ctx.fillStyle='#'+color.toString(16).padStart(8,'0');
      if(id==='text'){
        ctx.font=bold?height*1.1+'px "Ga Maamli", sans-serif':height+'px Banga, sans-serif';
        ctx.fillText(label,x,y,width);
      }else if(id==='white')ctx.fillRect(x,y,width,height);
      else if(images[id]?.naturalWidth)ctx.drawImage(images[id],x,y,width,height);
    }
  }
  function resize(){
    const [w,h]=viewport();
    if(w===scene.width&&h===scene.height)return;
    scene.width=panel.width=w;
    scene.height=panel.height=h;
    previous=null;
  }
  const heights=module._wildGardenOpen(+english,+reduced,+touch);
  function pending(){
    if(signal.aborted||visible)return;
    resize();
    module._wildGardenFrame(scene.width,scene.height,0,progress());
    previous=null;
    overlay(0);
  }
  pending();
  window.addEventListener('resize',pending,{signal});
  async function prepare(){
    const [draw]=await Promise.all([
      gardenPass(device,scene,module,signal,heights),
      ...['loading-garden','loading-frame'].map(async name=>{
        const img=images[name]=new Image();
        img.src='./'+name+'.webp';await img.decode();pending();
      }),
      document.fonts.load('18px Banga'),document.fonts.load('22px "Ga Maamli"')
    ]);
    if(signal.aborted)return;
    previous=null;
    if(sound)effect.src='./farm_crop_interact.opus';
    function tick(now){
      if(signal.aborted)return;
      try{
        resize();
        const state=clock();
        if(state!==time){
          time=state;
          module._wildGardenTime(state.day,state.time);
          if(sound){
            ambience.loop=true;ambience.volume=.45;
            ambience.src=state.time>=300?'./amb_night.opus':'./amb_birds.opus';
            void ambience.play().catch(()=>{});
          }
        }
        const dt=last===undefined||document.hidden?0:Math.min(.1,(now-last)/1000);
        last=now;
        const transition=draw(dt,ready?1:progress());
        overlay(transition);
        visible=true;
        if(transition>=1)close();
        else frame=requestAnimationFrame(tick);
      }catch(e){fail(e);}
    }
    frame=requestAnimationFrame(tick);
  }
  function fail(e){
    if(!signal.aborted)console.warn('Garden unavailable',e);
    close();
  }
  prepare().catch(fail);
  return {close,finish(){ready=true;return done;}};
}
