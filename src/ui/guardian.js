import * as THREE from 'three';
import {guardianCopy} from '../tutorial/guardian-copy.js';
import {Guardian3DWorkerClient} from './guardian-3d-worker-client.js';
import {GuardianLifecycle} from './guardian-lifecycle.js';
import {spiritVoice} from '../audio/spirit-voice.js';
import {guardianNarrationAudio} from './guardian-narration-clock.js';
import {paintHud} from './wild-ui/hud-art.js';

const MIN={greeting:5.8,speak:5.8,acknowledge:6.8,curious:6.8,warning:6.2,reveal:7.8,idle:7,farewell:6.8};
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
function paintMessage(ctx,item){paintHud(ctx,{...item,h:Math.max(1,item.h-Number(item.detail||0)),kind:'message'});}

// The body keeps the existing worker and WebGPU backend. Text and actions are
// owned by Wild HUD; no guardian markup or external stylesheet is installed.
export class NativeGuardian {
 constructor(stage,onError=()=>{},onPresentation=()=>{},voice=null){
  this.stage=stage;this.hud=null;this.unregister=null;
  this.onError=onError;this.onPresentation=onPresentation;this.voice=voice;this.disposed=false;this.key=null;this.time=0;this.age=0;this.lastStamp=null;
  this.reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;this.lifecycle=new GuardianLifecycle(this.reduced);
  this.canvas=document.createElement('canvas');this.canvas.setAttribute('aria-label','El Espíritu');this.canvas.setAttribute('role','img');
  Object.assign(this.canvas.style,{position:'absolute',left:'0px',top:'0px',width:'180px',height:'180px',zIndex:'15',pointerEvents:'none',visibility:'hidden'});stage.append(this.canvas);
  this.observer=new ResizeObserver(()=>this.resize());this.observer.observe(this.canvas);this.ready=this.load();
 }
 bindHud(){const hud=this.stage.wildHud;if(!hud?.layer)return false;if(this.hud===hud&&this.unregister)return true;this.unregister?.();this.hud=hud;this.unregister=hud.layer('guardian',view=>this.layout(view));hud.invalidate();return true}
 async load(){
  try{
   if(typeof this.canvas.transferControlToOffscreen!=='function')throw Error('El espíritu necesita OffscreenCanvas y WebGPU');
   const params=new URLSearchParams(globalThis.location?.search??'');
   this.mesh=new Guardian3DWorkerClient(this.canvas,{backend:'webgpu',diagnostics:params.has('qa-guardian-gpu-diagnostics'),onFailure:e=>{if(!this.disposed)this.onError(e)}});
   await this.mesh.ready;if(this.mesh.backend!=='webgpu')throw Error('El espíritu no pudo iniciar WebGPU');
   if(this.disposed)return;if(this.voiceRecord)this.mesh.setRecord(this.voiceRecord);this.resize();
  }catch(e){if(!this.disposed)this.onError(e)}
 }
 show({key,text,gesture='speak',advance=null,dismiss=null,closeAfter=false,blocking=false,skip=null,result=false,onVoiceEnded=null}){
  if(this.disposed)return;this.bindHud();const language=window.WildGuardiansLanguage?.getLanguage()??'en';if(this.key===key&&this.language===language)return;
  this.language=language;this.key=key;this.age=0;this.gesture=gesture;this.advance=advance;this.dismiss=dismiss;this.skip=skip;this.closeAfter=closeAfter;this.blocking=blocking;this.result=result;this.lastStamp=null;this.lifecycle.open();
  text=guardianCopy(text);this.message=window.WildGuardiansLanguage?.translate(text,language)??text;this.duration=Math.max(MIN[gesture]??5.8,text.trim().split(/\s+/).length*60/155+.45);
  this.voiceRecord=spiritVoice(this.message,language);this.mesh?.setRecord(this.voiceRecord);this.hud?.invalidate();
  this.voice?.play(this.voiceRecord,()=>{if(this.disposed||this.key!==key)return;onVoiceEnded?.();if(closeAfter&&this.key===key)this.hide()});
 }
 hide({immediate=false,interrupt=false,preserveVoice=false}={}){
  // Keep the message key so the original voice completion still acknowledges it.
  if(preserveVoice&&this.voice?.active){
   if(this.lifecycle.phase!=='closed'){
    this.lifecycle.close();this.lastStamp=null;this.present('hidden');this.hud?.invalidate();
   }
   return;
  }
  this.voice?.stop();const dismiss=interrupt&&this.key?this.dismiss:null;this.dismiss=null;dismiss?.();this.blocking=false;this.advance=null;this.skip=null;this.key=null;
  if(immediate){this.lifecycle.close();this.lastStamp=null;this.present('hidden')}else this.lifecycle.finish();this.hud?.invalidate();
 }
 setGuide(rect){this.guideRect=rect;if(!rect&&this.mesh)this.mesh.pointTarget=null;this.hud?.invalidate()}
 setWorldPresence(active,screenPosition=null){if(active&&screenPosition)this.guidePosition={x:screenPosition.x-90,y:screenPosition.y-90};this.worldPresence=active;}
 present(phase){try{this.onPresentation(phase)}catch{}}
 narrationAudio(){return guardianNarrationAudio(this.voice,this.voiceRecord,this.age)}
 resize(){if(this.mesh){this.mesh.resize();this.draw(0)}}
 layout({w,h,put}){
  const visible=this.lifecycle.phase!=='closed';
  // Keep the action rail and awakening control reachable throughout narration.
  const right=Math.min(w-8,(this.hud?.rect?.('grow')?.left??w)-8,h>w*1.08?(this.hud?.rect?.('energy')?.left??w)-8:w);
  const width=Math.max(1,Math.min(520,right-12));
  const actions=[];if(this.skip)actions.push({id:'guardian-skip',label:this.language==='es'?'Omitir tutorial':'Skip tutorial',run:()=>{this.voice?.stop();this.skip?.()}});
  if(this.dismiss)actions.push({id:'guardian-close',label:this.language==='es'?'Cerrar':'Close',run:()=>{this.voice?.stop();this.dismiss?.()}});
  if(this.advance)actions.push({id:'guardian-next',label:this.language==='es'?'Continuar':'Continue',run:()=>{this.voice?.stop();this.advance?.()}});
  const gap=6,bh=44,cols=Math.max(1,Math.min(actions.length||1,Math.floor((width-24+gap)/106))),rows=Math.ceil(actions.length/cols),actionSpace=rows?rows*bh+(rows-1)*gap+16:0;
  const height=Math.min(Math.max(1,h-24),Math.max(160,actionSpace+(width<350?150:100)));
  const x=Math.min((w-width)/2,right-width),y=Math.max(12,h-height-(h>w?12:25));this.bubble={x,y,w:width,h:height};if(!visible)return;
  put({id:'guardian-message',block:true,kind:'custom',x,y,w:width,h:height,label:this.message??'',detail:String(actionSpace),paint:paintMessage,variant:'guardian-message'});
  const bw=Math.min(145,(width-24-gap*(cols-1))/cols);actions.forEach((a,i)=>put({id:a.id,kind:'button',x:x+12+(i%cols)*(bw+gap),y:y+height-actionSpace+8+Math.floor(i/cols)*(bh+gap),w:bw,h:bh,label:a.label,action:a.run}));
 }
 moveGuide(dt){
  if(!this.mesh||!this.bubble)return;const stageRect=this.stage.getBoundingClientRect(),r=this.guideRect,b=this.bubble,portrait=stageRect.height>stageRect.width||b.x<110;
  const size=clamp(Math.min(stageRect.width,stageRect.height)*.25,110,210);this.canvas.style.width=size+'px';this.canvas.style.height=size+'px';
  const targetX=r?r.left-stageRect.left-size+16:portrait?b.x+(b.w-size)/2:b.x-size;
  const targetY=r?r.top-stageRect.top+r.height*.5-size*.48:portrait?b.y-size-8:b.y+b.h*.5-size*.5;
  const x=clamp(targetX,4,Math.max(4,stageRect.width-size-4)),y=clamp(targetY,4,Math.max(4,stageRect.height-size-4));this.guidePosition??={x,y};const p=this.guidePosition,t=this.reduced?1:1-Math.exp(-Math.max(dt,.001)*5);p.x+=(x-p.x)*t;p.y+=(y-p.y)*t;
  this.canvas.style.left=p.x+'px';this.canvas.style.top=p.y+'px';
  if(!r){this.mesh.pointTarget=null;return}const tx=((r.left-stageRect.left+r.width*.5-p.x)/size*2-1),ty=1-(r.top-stageRect.top+r.height*.5-p.y)/size*2;
  this.mesh.pointTarget??=new THREE.Vector3();this.mesh.pointTarget.set(tx,ty,0).unproject(this.mesh.camera);this.mesh.pointTarget.z=0;
 }
 update(){
  if(this.disposed||document.hidden||this.lifecycle.phase==='closed'&&!this.guideRect){this.lastStamp=null;this.canvas.style.visibility='hidden';return}
  const stamp=performance.now(),elapsed=this.lastStamp===null?0:Math.max(0,(stamp-this.lastStamp)/1000);this.lastStamp=stamp;this.time+=elapsed;this.age+=elapsed;if(this.voice?.duration)this.duration=this.voice.duration;
  if(this.closeAfter&&(!this.voice||this.voice.status==='fallback')&&this.age>=this.duration+.9)this.hide();const before=this.lifecycle.phase;this.lifecycle.advance(elapsed,this.duration);
  if(this.lifecycle.phase==='closed'&&before!=='closed'){this.present('closed');this.hud?.invalidate()}
  this.moveGuide(elapsed);this.canvas.style.visibility=!this.worldPresence&&(this.lifecycle.phase!=='closed'||this.guideRect)?'visible':'hidden';this.draw(Math.min(elapsed,.065));
 }
 draw(){if(!this.mesh)return;const sample=this.lifecycle.sample(this.gesture??'idle',this.duration??7);if(!this.worldPresence)this.mesh.draw({time:this.time,audio:this.narrationAudio(),gesture:this.gesture??sample.state,reduced:this.reduced});this.present(document.hidden?'hidden':this.lifecycle.phase)}
 dispose(){if(this.disposed)return;this.voice?.dispose();this.disposed=true;this.present('disposed');this.unregister?.();this.observer.disconnect();this.mesh?.dispose();this.canvas.remove();this.hud?.invalidate()}
}
