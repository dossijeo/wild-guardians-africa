import {prepareCinematicGuide} from './cinematic-pencil-guide.js';
import {loadCinematicImage} from './cinematic-image.js';

const base=()=>new URL('cinematics/',document.baseURI);

const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const imageUrl=path=>new URL(path,base()).href;
export const language=()=>window.WildGuardiansLanguage?.getLanguage?.()==='es'?'ES':'EN';

export async function loadCinematicManifest(signal){
  const response=await fetch(new URL('manifest.json',base()),{signal});
  if(!response.ok)throw new Error(`Cinematics manifest HTTP ${response.status}`);
  return response.json();
}

export class CinematicPlayer{
  constructor({host=document.body,onComplete,onClosed,onError,reduced=matchMedia('(prefers-reduced-motion: reduce)').matches,pencilBackend='webgl',exitLabel=null,voiceVolume=()=>1}={}){
    if(!['webgl','webgpu-worker','wild'].includes(pencilBackend))throw TypeError('Invalid cinematic pencil backend');this.pencilBackend=pencilBackend;
    this.reduced=reduced;this.delay=reduced?140:580;
    this.host=host;this.onComplete=onComplete;this.onClosed=onClosed;this.onError=onError;this.exitLabel=exitLabel;this.token=0;this.active=false;this.finishing=false;
    this.voiceVolume=voiceVolume;this.voice=new Audio();this.voice.preload='metadata';this.voice.playsInline=true;
  }
  async play(actNumber,{manifest=null}={}){
    if(this.active)return;
    this.active=true;const token=++this.token,controller=new AbortController();this.loadController=controller;
    try{
      const ready=this.mount(token);
      if(ready)await ready;
      if(token!==this.token)return;
      manifest??=await loadCinematicManifest(controller.signal);if(token!==this.token)return;
      const act=manifest.acts.find(item=>item.number===actNumber);
      if(!act||act.scenes.length!==5)throw new Error(`Cinematic act ${actNumber} unavailable`);
      if(!this.reduced)this.pencil=this.createPencil();
      const scenes=act.scenes;let next=this.prepare(scenes[0],controller.signal);
      await sleep(this.delay); // Fade gameplay to black while the first slide decodes.
      for(let i=0;i<scenes.length;i++){
        const prepared=await next;if(token!==this.token)return;
        if(prepared.error)throw prepared.error;
        next=i+1<scenes.length?this.prepare(scenes[i+1],controller.signal):null;
        await this.show(prepared,token);
        if(token!==this.token)return;
      }
      await this.finish(token);
    }catch(error){if(token===this.token){this.onError?.(error);await this.finish(token);}}
  }
  prepare(scene,signal){
    const loadImage=path=>loadCinematicImage(imageUrl(path),{signal});
    const guide=prepareCinematicGuide({pencil:this.pencil,backend:this.pencilBackend,sceneId:scene.id,loadImage,imageUrl});
    return Promise.all([Promise.all(scene.layers.map(layer=>loadImage(layer.image))),guide]).then(([images,guide])=>({scene,images,guide}),error=>({error}));
  }
  async show({scene,images,guide},token){
    const lang=language();const duration=Math.max(10,(scene.audio[lang]?.durationSeconds??10)+.8);
    await this.present({scene,images,guide,lang,duration},token);
    if(token!==this.token)return;
    this.voice.pause();this.voice.volume=this.voiceVolume();this.voice.src=imageUrl(scene.audio[lang].file);this.voice.load();
    let ended=false;this.voice.onended=()=>{ended=true;};
    try{await this.voice.play();}catch{ /* The slide still advances if playback is blocked. */ }
    let elapsed=0,last=performance.now();
    while(token===this.token){
      const now=performance.now();if(!document.hidden)elapsed+=Math.min(.25,(now-last)/1000);last=now;
      this.animate(elapsed,duration,guide);
      if(elapsed>=duration&&(ended||this.voice.error||this.voice.paused))break;
      if(elapsed>=Math.max(duration+8,(scene.audio[lang]?.durationSeconds??duration)+8))break;
      await new Promise(resolve=>requestAnimationFrame(resolve));
    }
  }
  async finish(token=this.token){
    if(token!==this.token||!this.active||this.finishing)return;
    this.finishing=true;++this.token;this.loadController?.abort();this.loadController=null;this.voice.pause();this.voice.removeAttribute('src');this.voice.load();
    this.cover();
    await sleep(this.delay);
    if(token+1!==this.token)return;
    this.pencil?.dispose();this.pencil=null;
    // Keep the cover in place until the authoritative transition settles.
    // A transient failure must remain retryable while simulation stays paused.
    let pending=false;
    const complete=async()=>{
      if(pending||token+1!==this.token)return;
      pending=true;
      try{await this.onComplete?.();}
      catch(error){
        if(token+1!==this.token)return;
        this.onError?.(error);
        pending=false;this.retry(()=>void complete());
        return;
      }
      if(token+1!==this.token)return;
      this.fade();
      await sleep(this.delay);
      if(token+1!==this.token)return;
      this.unmount();this.active=false;this.finishing=false;this.onClosed?.();
    };
    await complete();
  }
  dispose(){++this.token;this.active=false;this.finishing=false;this.loadController?.abort();this.loadController=null;this.voice.pause();this.voice.removeAttribute('src');this.voice.load();this.pencil?.dispose();this.pencil=null;this.unmount();}
}
