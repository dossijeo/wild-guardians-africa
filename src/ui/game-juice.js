import {Vector3} from 'three';
import {GameJuiceModel} from './game-juice-model.js';
import {OverlayPolicy} from './overlay-policy.js';
import {spellUnlocked} from '../simulation/rules.js';
import {assetUrl} from '../rendering/asset-url.js';

const COPY={es:{night:n=>`Noche ${n} superada`,saved:'Partida guardada'},en:{night:n=>`Night ${n} survived`,saved:'Game saved'}};
const MILESTONES=new Set([10,25,50,75,100]);
const clamp=x=>Math.max(0,Math.min(1,x));
const smooth=(a,b,x)=>{const t=clamp((x-a)/(b-a));return t*t*(3-2*t);};
const overlays=['raid','dawn','critical','growth','multiply','shield','nightfall','victory','defeat'];
const textures=new Map();let loading;
// Detached images only: no DOM overlay and no independent WebGPU device.
export function preloadWildJuice(){return loading??=Promise.all(overlays.map(async id=>{
 const image=new Image();image.src=assetUrl(`content/game-juice/${id}.webp`);
 try{await image.decode();textures.set(id,image);}catch{/* decorative asset */}
}));}
function paint(c,item){
 const {w,h,type,label,color,texture}=item;
 if(type==='overlay'){
  if(texture){c.drawImage(texture,0,0,w,h);c.globalAlpha=1;}
  else {const g=c.createRadialGradient(w/2,h/2,Math.min(w,h)*.15,w/2,h/2,Math.max(w,h)*.7);g.addColorStop(0,'transparent');g.addColorStop(1,color);c.globalAlpha=.35;c.fillStyle=g;c.fillRect(0,0,w,h);c.globalAlpha=1;}
  return;
 }
 if(type==='ring'){
  c.strokeStyle=color;c.lineWidth=2;c.beginPath();c.ellipse(w/2,h/2,w*.48,h*.48,0,0,Math.PI*2);c.stroke();return;
 }
 if(type==='dawn'||type==='saved'){c.fillStyle='#243c2eef';c.strokeStyle='#d5be8e';c.lineWidth=1;c.beginPath();c.roundRect(1,1,w-2,h-2,12);c.fill();c.stroke();}
 c.textAlign='center';c.textBaseline='middle';c.font=`700 ${type==='dawn'?21:type==='saved'?15:22}px Banga,sans-serif`;c.shadowColor='#342717';c.shadowBlur=4;c.fillStyle=color??'#f8df98';c.fillText(label,w/2,h/2,w-16);
}
export class GameJuice {
 constructor(stage,state,world,{now=()=>performance.now(),priority=()=>false,allowResult=()=>false,language=()=>globalThis.WildGuardiansLanguage?.getLanguage?.()??document.documentElement.lang,surface=(x,z)=>world.nav.field.surface(x,z)}={}){
  if(typeof surface!=='function')throw TypeError('Invalid presentation surface');
  if(!stage.wildHud?.layer)throw Error('Wild HUD juice layer is required');
  Object.assign(this,{stage,world,now,priority,allowResult,language,surface});this.model=new GameJuiceModel(state);this.policy=new OverlayPolicy();this.vector=new Vector3();this.effects=[];this.pending=new Map();this.flushAt=0;this.lastShake=-Infinity;this.shakeUntil=0;this.lastPaint=-Infinity;this.sequence=0;this.motion=globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')??{matches:false};
  this.unlayer=stage.wildHud.layer('juice',args=>this.layer(args));this.presentation=draw=>this.draw(draw);world.presentationDraw=this.presentation;
  preloadWildJuice().then(()=>{if(!this.disposed)this.stage.wildHud?.invalidate();});
 }
 copy(){return COPY[String(this.language()).startsWith('es')?'es':'en'];}
 pulse(id,duration=280){if(!this.motion.matches)this.stage.wildHud?.pulse?.(id,duration);}
 add(type,text='',point=null,duration=900,extra={}){while(this.effects.length>=4)this.effects.shift();const start=this.now(),effect={id:`juice-${++this.sequence}`,type,text,point,start,end:start+duration,...extra};this.effects.push(effect);return effect;}
 savedSuccessfully(){if(this.disposed)return;this.stage.wildHud.saved();this.savedUntil=this.now()+2200;this.stage.wildHud?.invalidate();}
 process(state,confirmedEvents=null,settlements=[]){this.model.acceptConfirmedSettlements(settlements);
  for(const event of this.model.consume(state,confirmedEvents)){
   if(event.kind==='overlay')this.policy.request(event.effect,this.now());
   else if(event.kind==='money'){const sign=event.value>0n?'income':'expense';this.pending.set(sign,(this.pending.get(sign)??0n)+event.value);if(!this.flushAt)this.flushAt=this.now()+120;}
   else if(event.kind==='dawn')this.pendingDawn={night:event.night,deadline:this.now()+12000};
   else if(event.kind==='placement'&&!this.priority())this.add('ring','',{x:event.x,z:event.z},380,{color:event.crop?'#ddeba6':'#eed28d'});
   else if(event.kind==='magic'){this.policy.request(event.spell,this.now());this.pulse('magic');if(!this.priority())this.add('ring','',{x:event.x,z:event.z},420,{color:'#d0bbf3'});}
   else if(event.kind==='ready'&&spellUnlocked(state,event.spell))this.pulse('magic');
   else if(event.kind==='critical')this.policy.request('critical',this.now());
   else if(event.kind==='collapse'&&!this.motion.matches&&this.now()-this.lastShake>300&&!this.world.raidCamera?.travel&&!this.world.raidCamera?.manual){this.lastShake=this.now();this.shakeUntil=this.now()+130;this.shakeAmount=(event.structureKind??state.structures.find(s=>s.id===event.targetId)?.kind)==='center'?.05:.025;}
  }
 }
 update(state){
  const now=this.now(),blocked=this.priority()||document.hidden,ending=['victory','defeat'].includes(this.policy.pending?.id??this.policy.active?.id);
  this.active=this.policy.update(now,{blocked:blocked&&!(ending&&!document.hidden&&this.allowResult()),reduced:this.motion.matches});
  if(this.flushAt&&now>=this.flushAt){for(const [sign,value] of this.pending){let e=this.effects.find(x=>x.type==='money'&&x.sign===sign&&x.end>now);if(!e)e=this.add('money','',null,sign==='income'?950:800,{sign,value:0n});e.value+=value;e.text=(e.value>0n?'+':'−')+(e.value>0n?e.value:-e.value).toLocaleString(String(this.language()).startsWith('es')?'es-ES':'en-US');this.pulse('money');}this.pending.clear();this.flushAt=0;}
  if(this.pendingDawn){if(now>this.pendingDawn.deadline)this.pendingDawn=null;else if(!blocked&&!this.stage.wildHud?.hasNotices?.()){const {night}=this.pendingDawn;this.policy.request('dawn',now);this.add('dawn',(MILESTONES.has(night)?'✦ ':'')+this.copy().night(night),null,1900);this.pendingDawn=null;}}
  this.effects=this.effects.filter(e=>now<e.end);this.hidden=blocked;
  // update() is called by the existing game loop; limit HUD refreshes for short effects to 10 Hz.
  const visible=this.active||(!blocked&&this.effects.length)||now<(this.savedUntil??0);
  if((visible||this.wasVisible)&&now-this.lastPaint>=100){this.lastPaint=now;this.stage.wildHud?.invalidate();this.wasVisible=!!visible;}else if(visible)this.wasVisible=true;
 }
 layer({w,h,put,now}){
  if(this.disposed)return;
  const active=this.active;
  if(active){const p=clamp((now-active.start)/(active.end-active.start));put({id:'juice-overlay',kind:'custom',x:0,y:0,w,h,paint,variant:`${active.id}:${this.motion.matches}:${textures.has(active.id)}`,type:'overlay',opacity:clamp(2*smooth(0,.15,p)*(1-smooth(.6,1,p))),texture:textures.get(active.id),color:['raid','critical','defeat'].includes(active.id)?'#a32622':'#b29b41',reduced:this.motion.matches});}
  if(now<(this.savedUntil??0))put({id:'juice-saved',kind:'custom',x:12,y:(this.stage.wildHud.rect('clock')?.bottom??80)+12,w:210,h:38,paint,variant:this.copy().saved,type:'saved',label:'✓ '+this.copy().saved});
  if(this.hidden)return;
  for(const e of this.effects){const p=clamp((now-e.start)/(e.end-e.start));let x=12,y=90,ew=180,eh=42;
   if(e.type==='ring'){const ground=this.surface(e.point.x,e.point.z);if(!Number.isFinite(ground))continue;this.vector.set(e.point.x,ground+.12,e.point.z).project(this.world.camera);if(this.vector.z<-1||this.vector.z>1||Math.abs(this.vector.x)>1||Math.abs(this.vector.y)>1)continue;ew=72;eh=36;x=(this.vector.x*.5+.5)*w-ew/2;y=(-this.vector.y*.5+.5)*h-eh/2;}
   else if(e.type==='money'){const rect=this.stage.wildHud.rect('money');if(!rect)continue;x=rect.left;y=rect.bottom+(e.sign==='expense'?30:0)-30*p;}
   else if(e.type==='dawn'){ew=Math.min(380,w-24);x=(w-ew)/2;y=(this.stage.wildHud.rect('clock')?.bottom??80)+12;}
   // Only the transform and opacity change as a ring expands or a label rises.
   const color=e.color??(e.sign==='expense'?'#edaa8c':'#f8df98');
   const scale=e.type==='ring'?(1+2*p)/3:1;
   const opacity=e.type==='ring'?1-p:e.type==='money'?Math.min(1,p*7,(1-p)*5):1;
   put({id:e.id,kind:'custom',x,y,w:ew,h:eh,paint,variant:color,type:e.type,label:e.text,color,scale,opacity});
  }
 }
 draw(draw){const now=this.now();if(this.disposed||this.motion.matches||now>=this.shakeUntil||this.priority()||this.world.raidCamera?.travel||this.world.raidCamera?.manual)return draw();const camera=this.world.camera,x=camera.position.x,y=camera.position.y,amount=(this.shakeAmount??.025)*Math.sin((this.shakeUntil-now)*.11)*(this.shakeUntil-now)/130;try{camera.position.x+=amount;camera.position.y+=amount*.4;camera.updateMatrixWorld();return draw();}finally{camera.position.x=x;camera.position.y=y;camera.updateMatrixWorld();}}
 dispose(){if(this.disposed)return;this.disposed=true;this.unlayer?.();this.policy.dispose();this.model.dispose();this.effects.length=0;this.pending.clear();if(this.world.presentationDraw===this.presentation)this.world.presentationDraw=null;}
}
