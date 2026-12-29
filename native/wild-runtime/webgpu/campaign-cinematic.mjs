// WGM1 is shared by the SDL player and the WebGPU campaign. No I/O at import time.
export function parseTimeline(bytes) {
  const view = ArrayBuffer.isView(bytes) ?
    new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength) : new DataView(bytes);
  const decoder = new TextDecoder('utf-8', {fatal:true});
  let pos = 0;
  function check(ok) { if (!ok) throw Error('Invalid WGM1 timeline at ' + pos); }
  function u32() { const n = view.getUint32(pos, true); pos += 4; return n; }
  function f32() {
    const n = view.getFloat32(pos, true);
    pos += 4;
    check(Number.isFinite(n));
    return n;
  }
  function str() {
    const n = u32();
    check(n <= 4096 && pos + n <= view.byteLength);
    const s = decoder.decode(new Uint8Array(view.buffer, view.byteOffset + pos, n));
    pos += n;
    return s;
  }
  check(view.byteLength <= 1024*1024 && u32() === 0x314d4757 && u32() === 50);
  const rows = [], ids = new Set();
  for (let i=0; i<50; i++) {
    const act = u32(), id = str(), text = [str(), str()];
    check(act === Math.floor(i/5)+1 && /^\d{2}$/.test(id) && !ids.has(id) && text.every(s => s.trim()));
    ids.add(id);
    const audio = ['es','en'].map(lang => {
      const file = str(), duration = f32();
      check(file === 'audio/'+id+'-'+lang+'.opus' && duration>0 && duration<=180);
      return {file,duration};
    });
    const count = u32();
    check(count>0 && count<=16);
    const layers = [];
    for (let j=0; j<count; j++) {
      const file = str(), x0=f32(), x1=f32(), y0=f32(), y1=f32(), s0=f32(), s1=f32();
      check(file === 'images/'+id+'-'+j+'.png' && s0>0 && s1>0);
      layers.push({file,x0,x1,y0,y1,s0,s1});
    }
    rows.push({act,id,text,audio,layers});
  }
  check(pos===view.byteLength);
  return rows;
}

const clamp = t => Math.max(0, Math.min(1, t));
export function layerRect(m,w,h,t,reduced) {
  const x = Math.max(w,h*16/9), y = x*9/16;
  const mix = (a,b) => a+(b-a)*t;
  const s = reduced ? 1 : mix(m.s0,m.s1);
  return [(w-x*s)/2+(reduced?0:x*mix(m.x0,m.x1)/100),
          (h-y*s)/2-(reduced?0:y*mix(m.y0,m.y1)/100), x*s,y*s];
}

// All distances here are CSS pixels. Device density is already accounted for.
export function captionLayout(w,h,mobile,text,measure) {
  const u = mobile ? Math.min(Math.max(1,Math.min(w/616,h/408)),w/292,h/240) : 1;
  const edge = mobile ? (w>2*h?36:12)*u : 10, bottom=h-(mobile?12*u:13);
  const bh = mobile ? 48*u : 42, sw=mobile?112*u:140, nw=mobile?126*u:145;
  const skip=[w-edge-sw,bottom-bh,sw,bh], next=[skip[0]-10*u-nw,skip[1],nw,bh];
  const width=w*(mobile ? .84 : .8), spacing=mobile?1.34:1.25, pad=mobile?8*u:10;
  let font=mobile?16*u:Math.max(14,Math.min(w/48,24)), lines;
  const size=s=>measure(s,font);
  for (;;) {
    lines=[];
    let line='';
    for(const word of text.trim().split(/\s+/)) {
      if(line && size(line+' '+word)>width) { lines.push(line); line=''; }
      line=line?line+' '+word:word;
    }
    lines.push(line);
    if(!mobile || lines.length*font*spacing<=h*.33 || font<=13*u)break;
    font=Math.max(13*u,font-u);
  }
  for(let i=lines.length-1;i>0;i--){
    while(!/[.!?]$/.test(lines[i-1])) {
      const k=lines[i-1].lastIndexOf(' ');
      if(k<0)break;
      const tail=lines[i-1].slice(k+1)+' '+lines[i];
      if(size(tail)>=size(lines[i-1]))break;
      lines[i-1]=lines[i-1].slice(0,k);
      lines[i]=tail;
    }
  }
  const height=font*spacing*lines.length+pad*2, pw=w*(mobile ? .9 : .86);
  return {next,skip,lines,font,lineHeight:font*spacing,unit:u,label:mobile?bh*.38:17,
    panel:[(w-pw)/2,next[1]-(mobile?8*u:13)-height,pw,height]};
}

// The first layer's guide encodes pencil strength, stroke order and colour order.
// Keep a small paper mask over the full-resolution image, not a second renderer.
function paperMask(guide) {
  const mask=document.createElement('canvas');
  mask.width=512; mask.height=288;
  const ctx=mask.getContext('2d',{willReadFrequently:true});
  ctx.drawImage(guide,0,0,mask.width,mask.height);
  const pixels=ctx.getImageData(0,0,mask.width,mask.height), source=pixels.data.slice();
  let tick=-1;
  return progress=>{
    const step=Math.floor(progress*96);
    if(step===tick)return mask;
    tick=step;
    const out=pixels.data;
    for(let i=0;i<out.length;i+=4) {
      const ink=source[i]*.56*clamp((progress-.013-.405*source[i+1]/255)/.014);
      const reveal=clamp((progress-.46-.28*source[i+2]/255)/.24);
      out[i]=232-ink; out[i+1]=217-ink; out[i+2]=186-ink;
      out[i+3]=255*(1-reveal*reveal*(3-2*reveal));
    }
    ctx.putImageData(pixels,0,0);
    return mask;
  };
}

function createScreen(act,en,signal,advance,skip) {
  const root=document.createElement('dialog'), previous=document.activeElement;
  root.dataset.campaignCinematic=String(act);
  root.lang=en?'en':'es';
  root.setAttribute('aria-label',(en?'Act ':'Acto ')+act);
  root.style.cssText='position:fixed;inset:0;margin:0;padding:0;border:0;width:100%;height:100%;max-width:none;max-height:none;overflow:hidden;background:black;color:#ffedc5;touch-action:none;user-select:none';
  function add(tag,parent,style) {
    const node=document.createElement(tag);
    node.style.cssText='position:absolute;box-sizing:border-box;'+style;
    parent.append(node);
    return node;
  }
  const canvas=add('canvas',root,'inset:0;width:100%;height:100%');
  const ctx=canvas.getContext('2d',{alpha:false});
  if(!ctx)throw Error('Cinematic surface unavailable');
  const safe=add('div',root,'inset:env(safe-area-inset-top,0px) env(safe-area-inset-right,0px) env(safe-area-inset-bottom,0px) env(safe-area-inset-left,0px)');
  const family='system-ui,sans-serif';
  const skin='border:1px solid #d5a362;background:linear-gradient(#54301fee,#27140aee);color:#fff1cf;box-shadow:0 2px 6px #0007;';
  const caption=add('div',safe,skin+'border-radius:16px;display:grid;place-items:center;white-space:pre;text-align:center;');
  caption.setAttribute('aria-live','polite');
  const opts={signal};
  let unit=1,held=null,text='';
  function cancel(){
    if(held)held.node.style.filter='';
    held=null;
  }
  function button(action,label,activate) {
    const node=add('button',safe,skin+'border-radius:999px;cursor:pointer;padding:0;touch-action:none;');
    node.type='button';
    node.dataset.action=action;
    node.textContent=label;
    if(action==='next')node.style.background='linear-gradient(#a9501d,#6d2d11)';
    node.addEventListener('pointerdown',e=>{
      if(held || !e.isPrimary || e.button!==0)return;
      held={node,id:e.pointerId,x:e.clientX,y:e.clientY};
      node.setPointerCapture(e.pointerId);
      node.style.filter='brightness(.74)';
    },opts);
    function valid(e){
      return held?.node===node && held.id===e.pointerId &&
        Math.hypot(e.clientX-held.x,e.clientY-held.y)<=12*unit;
    }
    node.addEventListener('pointermove',e=>{
      if(held?.id===e.pointerId && !valid(e))cancel();
    },opts);
    node.addEventListener('pointerup',e=>{
      if(held?.id!==e.pointerId)return;
      const r=node.getBoundingClientRect();
      const ok=valid(e)&&e.clientX>=r.left&&e.clientX<r.right&&e.clientY>=r.top&&e.clientY<r.bottom;
      cancel();
      if(ok)activate();
    },opts);
    for(const type of ['pointercancel','lostpointercapture'])
      node.addEventListener(type,e=>{if(held?.id===e.pointerId)cancel()},opts);
    node.addEventListener('click',e=>{if(e.detail===0)activate()},opts);
    return node;
  }
  const next=button('next',en?'Next':'Avanzar',advance), last=button('skip',en?'Skip':'Saltar',skip);
  function place(element,[x,y,w,h]){
    Object.assign(element.style,{left:x+'px',top:y+'px',width:w+'px',height:h+'px'});
  }
  function resize(){
    cancel();
    const area=safe.getBoundingClientRect();
    const w=area.width,h=area.height;
    if(!w||!h)return;
    const dpr=Math.min(window.devicePixelRatio||1,4096/Math.max(root.clientWidth,root.clientHeight));
    const cw=Math.round(root.clientWidth*dpr),ch=Math.round(root.clientHeight*dpr);
    if(cw!==canvas.width||ch!==canvas.height){canvas.width=cw;canvas.height=ch}
    const layout=captionLayout(w,h,matchMedia('(pointer:coarse)').matches||w<616||h<408,text,(s,size)=>{
      ctx.font='600 '+size+'px '+family;
      return ctx.measureText(s).width;
    });
    unit=layout.unit;
    place(next,layout.next);place(last,layout.skip);place(caption,layout.panel);
    next.style.font=last.style.font='700 '+layout.label+'px '+family;
    caption.style.font='600 '+layout.font+'px/'+layout.lineHeight+'px '+family;
    caption.textContent=layout.lines.join('\n');
  }
  root.addEventListener('cancel',e=>{e.preventDefault();skip()},opts);
  root.addEventListener('keydown',e=>{
    e.stopPropagation();
    if(e.key==='Tab')return;
    e.preventDefault();
    if(e.repeat)return;
    if(e.key==='Escape')skip();
    else if(e.key==='ArrowRight')advance();
    else if(e.key==='Enter'||e.key===' ')(e.target===last?skip:advance)();
  },opts);
  root.addEventListener('keyup',e=>e.stopPropagation(),opts);
  window.addEventListener('blur',cancel,opts);
  document.addEventListener('visibilitychange',cancel,opts);
  window.addEventListener('resize',resize,opts);
  const observer=new ResizeObserver(resize);
  signal.addEventListener('abort',()=>{
    observer.disconnect();
    root.remove();
    if(previous?.isConnected)previous.focus({preventScroll:true});
  },{once:true});
  document.body.append(root);
  root.showModal();
  observer.observe(safe);
  return {
    show(scene,lang){
      root.dataset.scene=scene.id;
      text=scene.text[lang];
      resize();
      next.focus({preventScroll:true});
    },
    draw(frame,t,fade,reduced){
      const w=canvas.width,h=canvas.height;
      ctx.globalAlpha=1;
      ctx.fillStyle='black';
      ctx.fillRect(0,0,w,h);
      ctx.globalAlpha=fade;
      for(let i=0;i<frame.images.length;i++){
        const rect=layerRect(frame.scene.layers[i],w,h,t,reduced);
        ctx.drawImage(frame.images[i],...rect);
        if(!i && frame.mask && t<.5)ctx.drawImage(frame.mask(2*t),...rect);
      }
    }
  };
}

export async function playCinematic({act,language='es',signal,baseURL=new URL('./media/',import.meta.url),
                                     onReady=async()=>{},sound=false}) {
  if(!Number.isInteger(act)||act<1||act>10)throw RangeError('Invalid cinematic act');
  signal?.throwIfAborted();
  const lang=/^en(?:-|$)/i.test(language)?1:0;
  const base=new URL(baseURL,import.meta.url);
  if(!base.pathname.endsWith('/'))base.pathname+='/';
  const controller=new AbortController(), life=controller.signal;
  const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
  const fade=reduced ? .077 : .319;
  const bitmaps=new Set();
  let speech,objectURL,raf,advance,skipped=false;
  const stop=()=>controller.abort(signal?.reason);
  signal?.addEventListener('abort',stop,{once:true});
  function skip(){skipped=true;controller.abort()}
  function silence(){
    if(speech){speech.pause();speech.removeAttribute('src');speech.load();speech=null}
    if(objectURL){URL.revokeObjectURL(objectURL);objectURL=null}
  }
  async function resource(file,optional=false){
    const req=AbortSignal.any([life,AbortSignal.timeout(20000)]);
    const response=await fetch(new URL(file,base),{signal:req});
    if(optional && response.status===404)return null;
    if(!response.ok)throw Error('Cinematic '+file+' HTTP '+response.status);
    return response.blob();
  }
  async function prepare(scene){
    const raw=await Promise.all([
      ...scene.layers.map(l=>resource(l.file)),
      reduced?null:resource('guides/'+scene.id+'.png',true),
      sound?resource(scene.audio[lang].file):null
    ]);
    const voice=raw.pop();
    life.throwIfAborted();
    const images=await Promise.all(raw.map(async blob=>{
      if(!blob)return null;
      const image=await createImageBitmap(blob);
      if(life.aborted){image.close();life.throwIfAborted()}
      bitmaps.add(image);
      return image;
    }));
    const guide=images.pop();
    let mask=null;
    if(guide){
      if(guide.width===images[0].width&&guide.height===images[0].height)mask=paperMask(guide);
      guide.close();bitmaps.delete(guide);
    }
    return {scene,images,mask,voice};
  }
  function display(frame,screen){
    const duration=Math.max(10,frame.scene.audio[lang].duration+.8);
    let elapsed=0, outgoing=-1, last=performance.now(), started=false;
    screen.show(frame.scene,lang);
    if(frame.voice){
      speech=new Audio();
      objectURL=URL.createObjectURL(frame.voice);
      speech.src=objectURL;
    }
    return new Promise((resolve,reject)=>{
      const voice=speech;
      const startVoice=()=>{
        if(!voice || voice.ended || outgoing>=0 || life.aborted)return;
        voice.play().catch(error=>{
          if(speech===voice && outgoing<0 && !document.hidden && !life.aborted)reject(error);
        });
      };
      if(voice)voice.onerror=()=>reject(Error('Cinematic narration '+frame.scene.id));
      advance=()=>{
        if(outgoing<0){
          outgoing=0;
          voice?.pause();
        }
      };
      function visibility(){
        last=performance.now();
        if(document.hidden)voice?.pause();
        else if(started)startVoice();
      }
      document.addEventListener('visibilitychange',visibility,{signal:life});
      function tick(now){
        try {
          if(life.aborted)return;
          const dt=document.hidden?0:Math.min(.25,Math.max(0,(now-last)/1000));
          last=now;
          if(outgoing>=0)outgoing+=dt;
          else elapsed+=dt;
          const story=Math.max(0,elapsed-fade);
          if(!started&&outgoing<0&&elapsed>=fade&&!document.hidden){
            started=true;
            startVoice();
          }
          if(story>=duration&&(!voice||voice.ended||story>=duration+8))advance();
          screen.draw(frame,clamp(story/duration),clamp(elapsed/fade)*(1-clamp(outgoing/fade)),reduced);
          if(outgoing>=fade){
            advance=null;
            document.removeEventListener('visibilitychange',visibility);
            if(voice)voice.onerror=null;
            resolve();
          }else raf=requestAnimationFrame(tick);
        }catch(error){reject(error)}
      }
      raf=requestAnimationFrame(tick);
    });
  }
  // Release the UI even if the host is still awaiting a campaign acknowledgement.
  const interrupted=new Promise((_,reject)=>{
    life.addEventListener('abort',()=>reject(life.reason),{once:true});
  });
  const guarded=p=>Promise.race([p,interrupted]);
  try {
    const bytes=await guarded(resource('timeline.wgm').then(blob=>blob.arrayBuffer()));
    const rows=parseTimeline(bytes).filter(row=>row.act===act);
    let frame=await guarded(prepare(rows[0]));
    life.throwIfAborted();
    await guarded(onReady());
    life.throwIfAborted();
    const screen=createScreen(act,lang===1,life,()=>advance?.(),skip);
    for(let i=0;i<rows.length;i++){
      // Preload only the next scene. Defer reporting a failed prefetch until needed.
      const following=i+1<rows.length ? prepare(rows[i+1]).catch(error=>({error})) : null;
      await guarded(display(frame,screen));
      silence();
      for(const image of frame.images){image.close();bitmaps.delete(image)}
      if(following){
        frame=await guarded(following);
        if(frame.error)throw frame.error;
      }
    }
    return 'ended';
  }catch(error){
    if(skipped)return 'skipped';
    throw error;
  }finally{
    signal?.removeEventListener('abort',stop);
    controller.abort();
    if(raf!==undefined)cancelAnimationFrame(raf);
    silence();
    for(const image of bitmaps)image.close();
  }
}
