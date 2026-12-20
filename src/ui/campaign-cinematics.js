import './campaign-cinematics.css';
import {PencilBackground} from './cinematic-pencil.js';
import {WebGpuPencilBackground} from './cinematic-pencil-webgpu.js';
import {CinematicPlayer,language} from './cinematic-player.js';
export {loadCinematicManifest} from './cinematic-player.js';

export class CampaignCinematics extends CinematicPlayer{
  mount(token){
    this.element=document.createElement('section');this.element.className='campaign-cinema';this.element.setAttribute('role','dialog');this.element.setAttribute('aria-modal','true');
    this.element.innerHTML='<div class="campaign-cinema__veil"></div><div class="campaign-cinema__status" role="status">Cargando cinemática…</div><button type="button" class="campaign-cinema__skip"></button>';
    this.element.setAttribute('aria-label',language()==='ES'?'Cinemática de campaña':'Campaign cinematic');
    this.element.querySelector('.campaign-cinema__status').textContent=language()==='ES'?'Cargando cinemática…':'Loading cinematic…';
    const exit=this.element.querySelector('button');
    exit.textContent=this.exitLabel??(language()==='ES'?'Saltar cinemática':'Skip cinematic');
    exit.onclick=()=>this.finish(token);
    this.host.append(this.element);
    if(this.exitLabel)exit.focus({preventScroll:true});
    const root=this.element;
    requestAnimationFrame(()=>{if(token===this.token&&this.element===root)root.classList.add('is-open');});
  }
  createPencil(){
    return this.pencilBackend==='webgpu-worker'?new WebGpuPencilBackground():new PencilBackground();
  }
  async present({scene,images,guide,lang,duration}){
    const token=this.token;
    const stack=document.createElement('div');stack.className='campaign-cinema__scene';
    for(let i=0;i<images.length;i++){
      const img=images[i],motion=scene.layers[i].motion;
      img.alt='';let layer=img;
      if(i===0){layer=document.createElement('div');layer.className='campaign-cinema__layer campaign-cinema__background';img.className='campaign-cinema__background-image';layer.append(img);}
      else img.className='campaign-cinema__layer';
      for(const [key,value] of Object.entries({'--sx':`${motion.startXPercent}%`,'--ex':`${motion.endXPercent}%`,'--sy':`${motion.startYPercent}%`,'--ey':`${motion.endYPercent}%`,'--ss':motion.startScale,'--es':motion.endScale,'--scene-duration':`${duration}s`}))layer.style.setProperty(key,value);
      stack.append(layer);
    }
    const shade=document.createElement('div');shade.className='campaign-cinema__shade';stack.append(shade);
    const caption=document.createElement('p');caption.className='campaign-cinema__caption';caption.textContent=lang==='ES'?scene.narrationRaw:scene.narrationRawEN;stack.append(caption);
    this.element.querySelector('.campaign-cinema__status')?.remove();
    const previous=this.element.querySelector('.campaign-cinema__scene');
    this.element.insertBefore(stack,this.element.querySelector('.campaign-cinema__veil'));
    if(guide){this.pencil?.attach(stack.querySelector('.campaign-cinema__background'),images[0],guide,Number(scene.id)*.173);this.pencil?.draw(0,true);}
    requestAnimationFrame(()=>{if(token!==this.token||!stack.isConnected)return;stack.classList.add('is-visible');this.element?.querySelector('.campaign-cinema__veil')?.classList.add('is-clear');});
    if(previous){await new Promise(resolve=>setTimeout(resolve,this.delay));previous.remove();}
  }
  animate(elapsed,duration,guide){
    if(guide)this.pencil?.draw(Math.min(1,elapsed/(duration*.5)),true);
  }
  cover(){this.element?.querySelector('.campaign-cinema__veil')?.classList.remove('is-clear');}
  retry(complete){
    const root=this.element;
    let status=root?.querySelector('.campaign-cinema__status');
    if(!status&&root){status=document.createElement('div');status.className='campaign-cinema__status';status.setAttribute('role','status');root.append(status);}
    if(status)status.textContent=language()==='ES'?'No se pudo continuar. Inténtalo de nuevo.':'Could not continue. Please try again.';
    const button=root?.querySelector('button');if(button){button.style.zIndex='5';button.textContent=language()==='ES'?'Reintentar':'Retry';button.onclick=()=>void complete();}
  }
  fade(){this.element?.classList.remove('is-open');}
  unmount(){this.element?.remove();this.element=null;}
}
